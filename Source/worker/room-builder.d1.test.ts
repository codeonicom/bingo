// A Build room in the real Room class: a round from two players building their boards to the result, the setup
// clock running out, the refusals a player is shown, the limits, and a room saved before the builder.
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { JUMBLES_PER_ROUND, SETUP_GRACE_MS } from '../shared/builder';
import { join, newGame, type Seat } from '../shared/game';
import type { RoomState } from '../shared/messages';
import { patternBoard } from '../shared/patterns';
import type { Room } from './room';
import {
  count,
  db,
  fakeSocket,
  newRoom,
  secret,
  storageOf,
  useCleanTables,
} from './room-test-harness';
import type { Saved } from './saved';

useCleanTables();

type Heard = { type: string; message?: string; state?: RoomState };

/** Two players' sockets, and what each of them is told. */
function players(address?: string) {
  const heard: [Heard[], Heard[]] = [[], []];
  const sockets: [WebSocket, WebSocket] = [
    fakeSocket({ seat: null, address }, heard[0]),
    fakeSocket({ seat: null, address }, heard[1]),
  ];
  return { heard, sockets };
}

/** Makes the room's sockets these ones, so what the room tells everyone reaches `heard`. */
function listen(room: Room, ...sockets: WebSocket[]): void {
  const held = room as unknown as { ctx: DurableObjectState; real?: DurableObjectState };
  held.real ??= held.ctx;
  const real = held.real;
  held.ctx = new Proxy(real, {
    get: (target, name) => {
      if (name === 'getWebSockets') return () => sockets;
      const value = Reflect.get(target, name) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

const tell = (room: Room, socket: WebSocket, message: unknown) =>
  room.webSocketMessage(socket, JSON.stringify(message));
const savedOf = async (room: Room) => (await storageOf(room).get('room')) as Saved;
const lastState = (heard: Heard[]) => heard.filter((each) => each.type === 'state').at(-1)!.state!;
const lastError = (heard: Heard[]) => heard.filter((each) => each.type === 'error').at(-1)?.message;

async function seat(room: Room, sockets: [WebSocket, WebSocket]) {
  listen(room, ...sockets);
  await tell(room, sockets[0], { type: 'join', secret: secret('ann'), name: 'Ann' });
  await tell(room, sockets[1], { type: 'join', secret: secret('bob'), name: 'Bob' });
}

const swap = (board: number[], a: number, b: number) => {
  const copy = [...board];
  [copy[a], copy[b]] = [copy[b], copy[a]];
  return copy;
};

async function playOut(room: Room, sockets: [WebSocket, WebSocket]) {
  for (let number = 1; number <= 25; number++) {
    const saved = await savedOf(room);
    if (saved.game.phase !== 'playing') return;
    await tell(room, sockets[saved.game.turn as Seat], { type: 'call', number });
  }
}

describe('a Build room', () => {
  it('goes from two players building to a result, and logs each board once with the right label', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      expect(lastState(heard[0])).toMatchObject({ phase: 'placing', board: null, jumblesLeft: 20 });
      expect(lastState(heard[0]).draft).toMatchObject({ how: 'dealt', pattern: null });
      expect(lastState(heard[0]).deadline).toBeGreaterThan(Date.now() + 50_000);

      // Ann: a pattern, then two swaps' worth of change, then uses it. Bob: jumbles twice and uses the board as it is.
      await tell(room, sockets[0], { type: 'pattern', id: 'whirlpool' });
      expect(lastState(heard[0]).draft).toMatchObject({ how: 'pattern', pattern: 'whirlpool' });
      await tell(room, sockets[1], { type: 'jumble' });
      await tell(room, sockets[1], { type: 'jumble' });
      expect(lastState(heard[1]).jumblesLeft).toBe(JUMBLES_PER_ROUND - 2);
      const annsBoard = swap(patternBoard('whirlpool', 5)!, 0, 12);
      await tell(room, sockets[0], { type: 'place', board: annsBoard });
      expect(lastState(heard[0]).board).toEqual(annsBoard);
      expect(lastState(heard[0]).draft).toBeNull();
      expect(lastState(heard[1]).players[0]).toMatchObject({ placed: true });
      expect(lastState(heard[1]).phase).toBe('placing');
      const bobsBoard = lastState(heard[1]).draft!.board;
      await tell(room, sockets[1], { type: 'place', board: bobsBoard });
      expect((await savedOf(room)).game.phase).toBe('playing');

      // Nothing the other player was told held the first player's draft or board.
      const toBob = JSON.stringify(heard[1]);
      expect(toBob).not.toContain(JSON.stringify(annsBoard));
      expect(toBob).not.toContain(JSON.stringify(patternBoard('whirlpool', 5)));

      await playOut(room, sockets);
      expect((await savedOf(room)).game.phase).toBe('finished');
      await room.alarm();
    });
    const rows = (await db.prepare('SELECT how, pattern, played FROM deals').all()).results
      .map((row) => JSON.stringify([row.how, row.pattern, row.played]))
      .sort();
    expect(rows).toEqual(
      [
        ['dealt', null, 0], // Ann's first board
        ['dealt', null, 0], // Bob's first board
        ['edited', null, 1], // Ann's board: the pattern with two cells swapped, which she played; it is no longer a pattern
        ['jumbled', null, 0],
        ['jumbled', null, 1], // Bob's second jumble, which he played as it was
        ['pattern', 'whirlpool', 0],
      ]
        .map((row) => JSON.stringify(row))
        .sort()
    );
    expect(await count('SELECT COUNT(*) AS n FROM board_flushes')).toBe(1);
    // only the board that IS Whirlpool counts under it, not the edit that started from it
    expect(
      await count("SELECT value AS n FROM board_counts WHERE name = 'pattern:whirlpool'")
    ).toBe(1);
  });

  it("shows the draft again when a player comes back, and never the other player's", async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      await tell(room, sockets[0], { type: 'jumble' });
      const draft = lastState(heard[0]).draft;
      const back = players();
      listen(room, ...sockets, ...back.sockets);
      await tell(room, back.sockets[0], { type: 'join', secret: secret('ann'), name: 'Ann' });
      expect(lastState(back.heard[0]).draft).toEqual(draft);
      expect(lastState(back.heard[0]).jumblesLeft).toBe(19);
    });
  });

  it('shows the player a short message for each refusal, and changes nothing', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      const before = JSON.stringify((await savedOf(room)).game.drafts);
      const refusals: Record<string, unknown> = {
        'That pattern is not offered for this board size.': { type: 'pattern', id: 'nonsense' },
        'A board needs every number from 1 to 25, each once.': { type: 'place', board: [1, 2, 3] },
      };
      const told: string[] = [];
      for (const message of Object.values(refusals)) {
        await tell(room, sockets[0], message);
        told.push(lastError(heard[0])!);
      }
      expect(told).toEqual(Object.keys(refusals));
      expect(
        (await savedOf(room)).game.drafts && JSON.stringify((await savedOf(room)).game.drafts)
      ).toBe(before);
      await tell(room, sockets[0], { type: 'rematch' });
      expect(lastError(heard[0])).toBe('The game is not over yet.');
    });
  });

  it('refuses the 21st jumble with its message and leaves the 20 that were logged', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      for (let each = 0; each < JUMBLES_PER_ROUND; each++)
        await tell(room, sockets[0], { type: 'jumble' });
      const draft = lastState(heard[0]).draft;
      await tell(room, sockets[0], { type: 'jumble' });
      expect(lastError(heard[0])).toBe('No jumbles left. Swap cells or pick a pattern.');
      expect(lastState(heard[0]).draft).toEqual(draft);
      const mine = (await savedOf(room)).game.boardLog!.filter((entry) => entry.seat === 0);
      expect(mine).toHaveLength(1 + JUMBLES_PER_ROUND);
    });
  });

  it('refuses a jumble, a pattern and a board once the game is being played', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      for (const seatNumber of [0, 1] as const)
        await tell(room, sockets[seatNumber], {
          type: 'place',
          board: lastState(heard[seatNumber]).draft!.board,
        });
      const log = (await savedOf(room)).game.boardsLogged;
      const told: (string | undefined)[] = [];
      for (const message of [
        { type: 'jumble' },
        { type: 'pattern', id: 'snake' },
        { type: 'place', board: patternBoard('snake', 5) },
      ]) {
        await tell(room, sockets[0], message);
        told.push(lastError(heard[0]));
      }
      expect(told).toEqual(new Array(3).fill('The game has already started.'));
      expect((await savedOf(room)).game.boardsLogged).toBe(log);
    });
  });

  it('is refused in a Quick room, where the server deals', async () => {
    const stub = await newRoom(1, 'random');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      await tell(room, sockets[0], { type: 'jumble' });
      expect(lastError(heard[0])).toBe('This game deals the boards for you.');
      expect(lastState(heard[0]).draft).toBeNull();
    });
  });

  it('asks the per-address limit before a jumble or a pattern, but not for one that is refused anyway', async () => {
    const stub = await newRoom(1, 'manual');
    const asked: string[] = [];
    await runInDurableObject(stub, async (room: Room) => {
      let allow = true;
      const limiter = {
        limit: async ({ key }: { key: string }) => (asked.push(key), { success: allow }),
      };
      (room as unknown as { env: unknown }).env = { ...env, ACTION_LIMITER: limiter };
      const { heard, sockets } = players('203.0.113.7');
      await seat(room, sockets);
      await tell(room, sockets[0], { type: 'pattern', id: 'nonsense' });
      expect(asked).toEqual([]);
      await tell(room, sockets[0], { type: 'jumble' });
      await tell(room, sockets[0], { type: 'pattern', id: 'snake' });
      expect(asked).toEqual(['203.0.113.7', '203.0.113.7']);
      allow = false;
      const draft = lastState(heard[0]).draft;
      await tell(room, sockets[0], { type: 'jumble' });
      expect(lastError(heard[0])).toBe('Too many requests. Try again in a moment.');
      await tell(room, sockets[0], { type: 'pattern', id: 'gallop' });
      expect(lastState(heard[0]).draft).toEqual(draft);
      expect(lastState(heard[0]).jumblesLeft).toBe(JUMBLES_PER_ROUND - 1);
    });
  });
});

describe('the setup clock in a real room', () => {
  it('plays each board as it stands when it runs out, tells each player so, and starts the game', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      await tell(room, sockets[1], { type: 'pattern', id: 'gallop' });
      const saved = await savedOf(room);
      const drafts = saved.game.drafts!.map((draft) => draft!.board);
      (await (room as unknown as { load(): Promise<Saved> }).load()).game.deadline =
        Date.now() - SETUP_GRACE_MS - 1;
      await room.alarm();
      const after = await savedOf(room);
      expect(after.game.phase).toBe('playing');
      expect(after.game.players.map((player) => player!.board)).toEqual(drafts);
      expect(lastState(heard[0])).toMatchObject({ phase: 'playing', boardByClock: true });
      expect(lastState(heard[1]).board).toEqual(patternBoard('gallop', 5));
      expect(after.game.boardLog).toHaveLength(3); // the two deals and the pattern: nothing more
      await playOut(room, sockets);
      await room.alarm();
    });
    expect(await count('SELECT COUNT(*) AS n FROM deals')).toBe(3);
    expect(await count('SELECT COUNT(*) AS n FROM deals WHERE played = 1')).toBe(2);
    expect(
      await count("SELECT COUNT(*) AS n FROM deals WHERE how = 'pattern' AND played = 1")
    ).toBe(1);
  });

  it('lets the other player go on building until it runs out, after one has used their board', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      await tell(room, sockets[0], { type: 'place', board: lastState(heard[0]).draft!.board });
      const deadline = (await savedOf(room)).game.deadline;
      await tell(room, sockets[1], { type: 'jumble' });
      expect((await savedOf(room)).game.deadline).toBe(deadline);
      (await (room as unknown as { load(): Promise<Saved> }).load()).game.deadline =
        Date.now() - SETUP_GRACE_MS - 1;
      await room.alarm();
      expect(lastState(heard[0])).toMatchObject({ phase: 'playing', boardByClock: false });
      expect(lastState(heard[1])).toMatchObject({ phase: 'playing', boardByClock: true });
    });
  });
});

describe('the setup clock, its grace window and late boards', () => {
  const expire = async (room: Room, by: number) => {
    (await (room as unknown as { load(): Promise<Saved> }).load()).game.deadline = Date.now() - by;
    await room.alarm();
  };

  it('does not act inside the grace window, and still takes a board sent then, from a client that sends no `from`', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      await expire(room, 1000); // past the deadline the players see, inside the grace window
      expect((await savedOf(room)).game.phase).toBe('placing');
      const board = lastState(heard[0]).draft!.board;
      await tell(room, sockets[0], { type: 'place', board: swap(board, 0, 1) });
      expect(lastState(heard[0]).board).toEqual(swap(board, 0, 1));
      expect((await savedOf(room)).game.boardLog!.at(-1)).toMatchObject({ how: 'edited' });
    });
  });

  it('refuses a board that arrives after the clock has acted, and changes nothing', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      const draft = lastState(heard[0]).draft!.board;
      await expire(room, SETUP_GRACE_MS + 1);
      expect((await savedOf(room)).game.phase).toBe('playing');
      await tell(room, sockets[0], { type: 'place', board: swap(draft, 0, 1) });
      expect(lastError(heard[0])).toBe('The game has already started.');
      expect((await savedOf(room)).game.players[0]!.board).toEqual(draft);
    });
  });

  it('charges nobody when the first move runs out after the clock started the game, even for the player who placed at once', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      await tell(room, sockets[0], { type: 'place', board: lastState(heard[0]).draft!.board });
      await expire(room, SETUP_GRACE_MS + 1); // seat 1 never placed: the clock plays its draft
      const started = (await savedOf(room)).game;
      expect([started.phase, started.turn, started.startedBy]).toEqual(['playing', 0, undefined]);
      await expire(room, 1); // seat 0 is to move first, and has left
      const ended = (await savedOf(room)).game;
      expect(ended.result).toEqual({ winner: null, reason: 'abandoned', by: null });
    });
    expect(await count('SELECT COUNT(*) AS n FROM abandons')).toBe(0);
  });

  it('tells the other player nothing when a player jumbles or picks a pattern', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const { heard, sockets } = players();
      await seat(room, sockets);
      const [mine, theirs] = [heard[0].length, heard[1].length];
      await tell(room, sockets[0], { type: 'jumble' });
      await tell(room, sockets[0], { type: 'pattern', id: 'snake' });
      expect(heard[0].length).toBe(mine + 2); // the sender is answered each time
      expect(heard[1].length).toBe(theirs); // the other player hears nothing
      await tell(room, sockets[0], { type: 'place', board: lastState(heard[0]).draft!.board });
      expect(lastState(heard[1]).players[0]).toMatchObject({ placed: true }); // but does learn when a board is used
    });
  });

  it('cannot be pushed past the jumble cap by requests that overlap while the limit is being asked', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const slow = {
        limit: async () => (await new Promise((done) => setTimeout(done, 5)), { success: true }),
      };
      (room as unknown as { env: unknown }).env = { ...env, ACTION_LIMITER: slow };
      const { heard, sockets } = players('203.0.113.8');
      await seat(room, sockets);
      await Promise.all(
        Array.from({ length: JUMBLES_PER_ROUND + 6 }, () =>
          tell(room, sockets[0], { type: 'jumble' })
        )
      );
      const game = (await savedOf(room)).game;
      expect(game.jumbles![0]).toBe(JUMBLES_PER_ROUND);
      expect(game.boardLog!.filter((entry) => entry.seat === 0)).toHaveLength(
        1 + JUMBLES_PER_ROUND
      );
      expect(heard[0].filter((each) => each.type === 'error')).toHaveLength(6);
    });
  });
});

describe('a room saved before the builder', () => {
  it('shows a seat with no draft an empty start, has no clock, and takes a board it was handed', async () => {
    const stub = await newRoom(1, 'manual');
    await runInDurableObject(stub, async (room: Room) => {
      const game = newGame('abc234', {
        word: 'BINGO',
        fill: 'manual',
        starts: 'creator',
        turnSeconds: 30,
      });
      join(game, 'a', 'Ann', 1);
      join(game, 'b', 'Bob', 2);
      for (const field of [
        'drafts',
        'jumbles',
        'edits',
        'byClock',
        'boardLog',
        'boardsLogged',
      ] as const)
        delete game[field];
      game.deadline = null;
      await storageOf(room).put('room', {
        game,
        origin: 'http://x',
        lastActive: Date.now(),
        uid: 'old',
      });
      (room as unknown as { saved: unknown }).saved = undefined;
      const { heard, sockets } = players();
      listen(room, ...sockets);
      // The seats' keys are fingerprints of secrets nobody here has, so the sockets are seated directly.
      sockets[0].serializeAttachment({ seat: 0 });
      sockets[1].serializeAttachment({ seat: 1 });
      await room.alarm();
      expect((await savedOf(room)).game.phase).toBe('placing'); // no clock to run out
      const order = Array.from({ length: 25 }, (_, index) => index + 1);
      await tell(room, sockets[0], { type: 'place', board: order, from: 'empty' });
      await tell(room, sockets[1], { type: 'place', board: [...order].reverse() });
      const saved = await savedOf(room);
      expect(saved.game.phase).toBe('playing');
      expect(saved.game.boardLog!.map((entry) => entry.how)).toEqual(['placed', 'placed']);
      expect(lastState(heard[0])).toMatchObject({ phase: 'playing', draft: null });
    });
  });
});
