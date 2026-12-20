// Drives the real Room class: its message and alarm paths, on a stored room, against the local database.
import { env, runInDurableObject } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Game, join, newGame, type Seat } from '../shared/game';
import type { Saved } from './saved';
import type { Room } from './room';
import { type BoardBatch, batchesOf } from './board-batch';

const db = env.DB!;
const TABLES = ['boards', 'deals', 'board_counts', 'board_firsts', 'board_flushes', 'board_dead'];
const secret = (name: string) => name.padEnd(16, '-');

beforeEach(async () => {
  await db.batch([
    ...TABLES.map((table) => db.prepare('DELETE FROM ' + table)),
    db.prepare("UPDATE meta SET value = 1 WHERE key = 'epoch'"),
  ]);
});

/** A socket as the room sees one: it keeps its note, and what is sent to it goes nowhere. */
function fakeSocket(note: unknown = null) {
  let kept = note;
  return {
    send: () => {},
    close: () => {},
    readyState: 1,
    serializeAttachment: (value: unknown) => (kept = value),
    deserializeAttachment: () => kept,
  } as unknown as WebSocket;
}

let counter = 0;
/** A room that exists, made the way the Worker makes one. */
async function newRoom(epoch: number | null = 1, fill: 'random' | 'manual' = 'random') {
  const stub = env.ROOMS.get(env.ROOMS.idFromName('test-room-' + ++counter));
  await stub.create(
    'abc234',
    { word: 'BINGO', fill, starts: 'creator', turnSeconds: 30 },
    'http://x',
    epoch
  );
  return stub;
}

/** Two players join and call numbers in turn until the game ends. */
async function playRound(room: Room, sockets: [WebSocket, WebSocket]): Promise<void> {
  const send = (socket: WebSocket, message: unknown) =>
    room.webSocketMessage(socket, JSON.stringify(message));
  await send(sockets[0], { type: 'join', secret: secret('ann'), name: 'Ann' });
  await send(sockets[1], { type: 'join', secret: secret('bob'), name: 'Bob' });
  for (let number = 1; number <= 25; number++) {
    const saved = (await storageOf(room).get('room')) as Saved;
    if (saved.game.phase !== 'playing') break;
    await send(sockets[saved.game.turn], { type: 'call', number });
  }
}

/** The room's storage, which the class keeps to itself. */
const storageOf = (room: Room) => (room as unknown as { ctx: DurableObjectState }).ctx.storage;

const count = async (sql: string) => (await db.prepare(sql).first<number>('n'))!;

describe('the real room', () => {
  it('plays one round and writes exactly one batch, with both seats boards, marked as played', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await playRound(room, [fakeSocket(), fakeSocket()]);
      const saved = (await storageOf(room).get('room')) as Saved;
      expect(saved.game.phase).toBe('finished');
      expect(saved.boardBatches ?? []).toEqual([]); // written, so gone from the room
      expect(saved.game.boardLog).toEqual([]);
    });
    expect(await count('SELECT COUNT(*) AS n FROM board_flushes')).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM deals')).toBe(2);
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM deals WHERE played = 1 AND how = 'dealt' AND dealt_in = 'server'"
      )
    ).toBe(2);
    expect(await count("SELECT value AS n FROM board_counts WHERE name = 'played'")).toBe(2);
    expect(await count('SELECT COUNT(*) AS n FROM games')).toBe(0); // no account in either seat: no record
  });

  it('writes its boards after a reset when it was made while the epoch was unknown, and writes nothing when made under an older one', async () => {
    await db.prepare("UPDATE meta SET value = 2 WHERE key = 'epoch'").run();
    const unknown = await newRoom(null);
    await runInDurableObject(unknown, (room: Room) =>
      playRound(room, [fakeSocket(), fakeSocket()])
    );
    expect(await count('SELECT COUNT(*) AS n FROM deals')).toBe(2);
    const old = await newRoom(1);
    await runInDurableObject(old, async (room: Room) => {
      await playRound(room, [fakeSocket(), fakeSocket()]);
      expect(((await storageOf(room).get('room')) as Saved).boardBatches).toEqual([]); // not retried
    });
    expect(await count('SELECT COUNT(*) AS n FROM deals')).toBe(2); // still the first room's
  });

  it('keeps a room saved in the old shape playing through a move and a finished round', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      const game = newGame('abc234', {
        word: 'BINGO',
        fill: 'random',
        starts: 'creator',
        turnSeconds: 30,
      });
      join(game, 'a', 'Ann', 1);
      join(game, 'b', 'Bob', 2);
      for (const field of [
        'boardLog',
        'boardsLogged',
        'moves',
        'turnRunFrom',
        'turnRanMs',
        'turnPaused',
      ] as const)
        delete game[field as keyof Game];
      const old: Partial<Saved> = {
        game,
        origin: 'http://x',
        lastActive: Date.now(),
        uid: 'old-room',
      };
      await storageOf(room).put('room', old);
      (room as unknown as { saved: unknown }).saved = undefined; // read from storage again
      const sockets = [fakeSocket({ seat: 0 }), fakeSocket({ seat: 1 })] as [WebSocket, WebSocket];
      for (let number = 1; number <= 25; number++) {
        const saved = (await storageOf(room).get('room')) as Saved;
        if (saved.game.phase !== 'playing') break;
        await room.webSocketMessage(
          sockets[saved.game.turn as Seat],
          JSON.stringify({ type: 'call', number })
        );
      }
      const saved = (await storageOf(room).get('room')) as Saved;
      expect(saved.game.phase).toBe('finished');
      expect(saved.game.moves!.length).toBeGreaterThan(0);
      await room.alarm();
    });
  });

  it('leaves board batches alone in the alarm while a game is being played, so a turn is never delayed by them', async () => {
    const stub = await newRoom();
    const reached: string[] = [];
    await runInDurableObject(stub, async (room: Room) => {
      const sockets: [WebSocket, WebSocket] = [fakeSocket(), fakeSocket()];
      const send = (socket: WebSocket, message: unknown) =>
        room.webSocketMessage(socket, JSON.stringify(message));
      await send(sockets[0], { type: 'join', secret: secret('ann'), name: 'Ann' });
      await send(sockets[1], { type: 'join', secret: secret('bob'), name: 'Bob' });
      await send(sockets[0], { type: 'call', number: 1 });
      await send(sockets[1], { type: 'call', number: 2 });
      const saved = await (room as unknown as { load(): Promise<Saved> }).load(); // the room's own copy
      // Batches waiting from an earlier round, and a database that would never answer them.
      const waiting: BoardBatch[] = batchesOf(
        [
          {
            seat: 0,
            round: 1,
            board: Array.from({ length: 25 }, (_, i) => i + 1),
            how: 'dealt',
            pattern: null,
            at: 1,
            played: false,
          },
        ],
        5,
        1
      );
      saved.boardBatches = waiting;
      saved.game.deadline = Date.now() - 1; // the turn has run out
      const hanging = {
        prepare: () => (reached.push('prepare'), {}),
        batch: () => (reached.push('batch'), new Promise(() => {})),
      };
      (room as unknown as { env: unknown }).env = { ...env, DB: hanging };
      const started = Date.now();
      await room.alarm();
      expect(Date.now() - started).toBeLessThan(2000);
      const after = saved;
      expect(after.game.called.length).toBe(3); // the clock called a number
      expect(after.boardBatches).toHaveLength(1); // and the batch is still waiting
    });
    expect(reached).toEqual([]);
  });

  it('does not use up the limit on a rematch that would be refused anyway', async () => {
    const stub = await newRoom();
    const asked: string[] = [];
    await runInDurableObject(stub, async (room: Room) => {
      const limiter = {
        limit: async ({ key }: { key: string }) => (asked.push(key), { success: true }),
      };
      (room as unknown as { env: unknown }).env = { ...env, ACTION_LIMITER: limiter };
      const sockets: [WebSocket, WebSocket] = [
        fakeSocket({ seat: null, address: '203.0.113.9' }),
        fakeSocket(),
      ];
      await room.webSocketMessage(
        sockets[0],
        JSON.stringify({ type: 'join', secret: secret('ann'), name: 'Ann' })
      );
      await room.webSocketMessage(sockets[0], JSON.stringify({ type: 'rematch' })); // the game is not over
      expect(asked).toEqual([]);
      await playRound(room, [sockets[0], sockets[1]]);
      await room.webSocketMessage(sockets[0], JSON.stringify({ type: 'rematch' }));
      expect(asked).toEqual(['203.0.113.9']);
    });
  });
});
