// A game called off, in the real Room class: who is charged, what is written, and what a failing database does to it.
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { join, newGame, type PlayerAccount, type Seat } from '../shared/game';
import type { Room } from './room';
import { count, db, fakeSocket, newRoom, storageOf, useCleanTables } from './room-test-harness';
import { DAY, type Saved } from './saved';

useCleanTables();

let counter = 0;

describe('a game called off', () => {
  const ann: PlayerAccount = { id: 'room-ann', kind: 'full', handle: 'room_ann' };
  const gus: PlayerAccount = { id: 'room-gus', kind: 'guest', handle: null };
  const abandons = (id: string) =>
    count(`SELECT COUNT(*) AS n FROM abandons WHERE account_id = '${id}'`);
  const noGames = async () => {
    expect(await count('SELECT COUNT(*) AS n FROM games')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM game_players')).toBe(0);
  };

  /** Two accounts seated in a room that exists, play begun (seat 0, Ann, to move), and the room told to read it from storage. */
  async function seated(
    room: Room,
    o: {
      accounts?: [PlayerAccount | null, PlayerAccount | null];
      turnSeconds?: 0 | 30;
      fill?: 'random' | 'manual';
      epoch?: number | null;
    } = {}
  ): Promise<Saved> {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: o.fill ?? 'random',
      starts: 'creator',
      turnSeconds: o.turnSeconds ?? 30,
    });
    const [first, second] = o.accounts ?? [ann, gus];
    join(game, 'key-a', 'Ann', Date.now(), undefined, first);
    join(game, 'key-b', 'Bob', Date.now(), undefined, second);
    const saved: Saved = {
      game,
      origin: 'http://x',
      lastActive: Date.now(),
      uid: 'room-uid-' + ++counter,
      epoch: o.epoch === undefined ? 1 : o.epoch,
    };
    await storageOf(room).put('room', saved);
    (room as unknown as { saved: unknown }).saved = undefined;
    return saved;
  }
  const stored = async (room: Room) => (await storageOf(room).get('room')) as Saved;
  const change = async (room: Room, edit: (saved: Saved) => void) => {
    const saved = await stored(room);
    edit(saved);
    await storageOf(room).put('room', saved);
    (room as unknown as { saved: unknown }).saved = undefined;
  };

  const present = (room: Room, seats: [boolean, boolean]) =>
    ((room as unknown as { connectedSeats: () => [boolean, boolean] }).connectedSeats = () =>
      seats);
  const callOff = (room: Room, seat: Seat) =>
    room.webSocketMessage(fakeSocket({ seat }), JSON.stringify({ type: 'give-up', callOff: true }));

  it('charges only the player whose first move ran out, when they began the round, and leaves the boards in the index', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room); // Bob joined last, so began the round
      await room.webSocketMessage(
        fakeSocket({ seat: 0 }),
        JSON.stringify({ type: 'call', number: 1 })
      );
      await change(room, (saved) => (saved.game.deadline = Date.now() - 1));
      await room.alarm();
      const saved = await stored(room);
      expect(saved.game).toMatchObject({
        phase: 'finished',
        result: { winner: null, reason: 'abandoned', by: 1 },
      });
      expect(saved.abandons).toEqual([]); // written, so gone from the room
    });
    expect(await abandons('room-gus')).toBe(1);
    expect(await abandons('room-ann')).toBe(0);
    await noGames();
    expect(await count('SELECT COUNT(*) AS n FROM deals WHERE played = 0')).toBe(2); // the boards stay, as not played
    expect(await count('SELECT COUNT(*) AS n FROM deals WHERE played = 1')).toBe(0);
  });

  it('charges nobody when the first move that ran out was the player who had been waiting', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room); // Ann was waiting, and is to make the first move
      await change(room, (saved) => (saved.game.deadline = Date.now() - 1));
      await room.alarm();
      expect((await stored(room)).game.result).toEqual({
        winner: null,
        reason: 'abandoned',
        by: null,
      });
    });
    expect(await count('SELECT COUNT(*) AS n FROM abandons')).toBe(0);
  });

  it('charges nobody for an instant call-off on the other player first move, and the other player once they have had the first-move time', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room);
      present(room, [true, true]);
      await callOff(room, 1); // Bob calls it off a moment into Ann's first move
      expect((await stored(room)).game.result).toMatchObject({ by: null });
      await seated(room);
      present(room, [true, true]);
      await change(room, (saved) => (saved.game.turnRunFrom = Date.now() - 16_000));
      await callOff(room, 1);
      expect((await stored(room)).game.result).toMatchObject({ by: 0 });
    });
    expect(await abandons('room-ann')).toBe(1);
    expect(await abandons('room-gus')).toBe(0);
    await noGames();
  });

  it('charges nobody for a call-off while the other seat is not connected', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room);
      present(room, [false, true]); // Ann has left
      await change(room, (saved) => (saved.game.turnRunFrom = Date.now() - 60_000));
      await callOff(room, 1);
      expect((await stored(room)).game.result).toMatchObject({ by: null });
    });
    expect(await count('SELECT COUNT(*) AS n FROM abandons')).toBe(0);
  });

  it('charges the caller who is the one to move, even when the other is there', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room);
      present(room, [true, true]);
      await callOff(room, 0);
    });
    expect(await abandons('room-ann')).toBe(1);
    expect(await abandons('room-gus')).toBe(0);
  });

  it('charges nobody when nobody ever came, and nobody for a room with one player: not a game', async () => {
    const empty = await newRoom();
    await runInDurableObject(empty, async (room: Room) => {
      await change(room, (saved) => (saved.lastActive = Date.now() - DAY - 1));
      await room.alarm();
      expect(await storageOf(room).get('room')).toBeUndefined(); // cleared, nothing kept
    });
    const alone = await newRoom();
    await runInDurableObject(alone, async (room: Room) => {
      const game = newGame('abc234', {
        word: 'BINGO',
        fill: 'random',
        starts: 'creator',
        turnSeconds: 30,
      });
      join(game, 'key-a', 'Ann', 1, undefined, ann);
      await storageOf(room).put('room', {
        game,
        origin: 'http://x',
        lastActive: Date.now() - DAY - 1,
        uid: 'alone',
        epoch: 1,
      });
      (room as unknown as { saved: unknown }).saved = undefined;
      await room.alarm();
      expect(await storageOf(room).get('room')).toBeUndefined();
    });
    expect(await abandons('room-ann')).toBe(0);
    await noGames();
    expect(await count('SELECT COUNT(*) AS n FROM deals')).toBe(1); // the one board dealt, never played
  });

  it('charges only the player who never placed when the room is cleared with one board in, and nobody with none', async () => {
    const one = await newRoom(1, 'manual');
    await runInDurableObject(one, async (room: Room) => {
      await seated(room, { fill: 'manual' });
      await room.webSocketMessage(
        fakeSocket({ seat: 0 }),
        JSON.stringify({ type: 'place', board: Array.from({ length: 25 }, (_, i) => i + 1) })
      );
      await change(room, (saved) => (saved.lastActive = Date.now() - DAY - 1));
      await room.alarm();
    });
    expect(await abandons('room-ann')).toBe(0); // she placed
    expect(await abandons('room-gus')).toBe(1);
    const none = await newRoom(1, 'manual');
    await runInDurableObject(none, async (room: Room) => {
      await seated(room, { fill: 'manual' });
      await change(room, (saved) => (saved.lastActive = Date.now() - DAY - 1));
      await room.alarm();
    });
    expect(await abandons('room-gus')).toBe(1); // still the one
    await noGames();
  });

  it('charges the player whose turn it was when a game with no limit is left for a day', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room, { turnSeconds: 0 });
      await room.webSocketMessage(
        fakeSocket({ seat: 0 }),
        JSON.stringify({ type: 'call', number: 1 })
      );
      await change(room, (saved) => (saved.lastActive = Date.now() - DAY - 1));
      await room.alarm();
    });
    expect(await abandons('room-gus')).toBe(1); // Ann called; it was Gus's turn
    expect(await abandons('room-ann')).toBe(0);
    await noGames();
  });

  it('charges nobody and writes nothing for a player with no account', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room, { accounts: [ann, null] });
      await room.webSocketMessage(
        fakeSocket({ seat: 0 }),
        JSON.stringify({ type: 'call', number: 1 })
      );
      await change(room, (saved) => (saved.game.deadline = Date.now() - 1));
      await room.alarm();
      expect((await stored(room)).abandons ?? []).toEqual([]);
    });
    expect(await count('SELECT COUNT(*) AS n FROM abandons')).toBe(0);
  });

  it('does not let a failed write block the room, retries it, and charges one row however often it is written', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room);
      await room.webSocketMessage(
        fakeSocket({ seat: 0 }),
        JSON.stringify({ type: 'call', number: 1 })
      );
      await change(room, (saved) => (saved.game.deadline = Date.now() - 1));
      await storageOf(room).put('fail-next-record', 'before');
      await room.alarm();
      let saved = await stored(room);
      expect(saved.game.phase).toBe('finished'); // the game went on
      expect(saved.abandons).toHaveLength(1); // and the abandon waits
      expect(saved.retries).toBe(1);
      expect(await abandons('room-gus')).toBe(0);
      // The reply was lost the second time: the row is there, but the room thinks it failed, and tries once more.
      await storageOf(room).put('fail-next-record', 'after');
      await change(room, (changed) => (changed.retryAt = 0));
      await room.alarm();
      saved = await stored(room);
      expect(saved.abandons).toHaveLength(1);
      expect(await abandons('room-gus')).toBe(1);
      await change(room, (changed) => (changed.retryAt = 0));
      await room.alarm();
      expect((await stored(room)).abandons).toEqual([]);
    });
    expect(await abandons('room-gus')).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM abandons')).toBe(1);
  });

  it('ends a round cleared with records waiting, so players who come back cannot finish the same game and keep an abandon charged', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      await seated(room, { turnSeconds: 0 });
      await room.webSocketMessage(
        fakeSocket({ seat: 0 }),
        JSON.stringify({ type: 'call', number: 1 })
      );
      await change(room, (saved) => (saved.lastActive = Date.now() - DAY - 1));
      await storageOf(room).put('fail-next-record', 'before'); // the database is down when the room is cleared
      await room.alarm();
      const cleared = await stored(room);
      expect(cleared.game).toMatchObject({
        phase: 'finished',
        result: { reason: 'abandoned', by: 1 },
      });
      expect(cleared.abandons).toHaveLength(1);
      expect(cleared.pending ?? []).toEqual([]); // no record is waiting: it is not a game
      expect(cleared.game.boardLog).toEqual([]); // the boards were settled, once

      // The players come back and carry on: there is no game left to finish.
      const sent: { type: string; message?: string }[] = [];
      const returning = fakeSocket({ seat: 1 }, sent);
      await room.webSocketMessage(returning, JSON.stringify({ type: 'call', number: 2 }));
      expect(sent.map((m) => m.message)).toEqual(['The game is not being played right now.']);
      await room.webSocketMessage(returning, JSON.stringify({ type: 'give-up' }));
      const back = await stored(room);
      expect(back.game.result).toEqual(cleared.game.result);
      expect(back.abandons).toEqual(cleared.abandons); // still the one note, for the one game
      expect(back.pending ?? []).toEqual([]);

      await change(room, (saved) => (saved.retryAt = 0));
      await room.alarm();
      expect(await storageOf(room).get('room')).toBeUndefined(); // written, so the room goes
    });
    expect(await abandons('room-gus')).toBe(1);
    expect(await abandons('room-ann')).toBe(0);
    await noGames();
  });

  it('lets go a game record that an earlier version of the room queued as abandoned, and writes nothing for it', async () => {
    const stub = await newRoom();
    await runInDurableObject(stub, async (room: Room) => {
      const saved = await seated(room);
      saved.game.phase = 'finished';
      saved.game.result = { winner: null, reason: 'abandoned' }; // as the old code left it, with no `by`
      saved.pending = [
        {
          id: saved.uid + ':1',
          startedAt: null,
          finishedAt: 1,
          mode: 'link',
          word: 'BINGO',
          fill: 'random',
          reason: 'abandoned',
          winnerSeat: null,
          called: [],
          seats: [
            { account: ann, name: 'Ann', outcome: 'abandoned', board: null },
            { account: gus, name: 'Bob', outcome: 'abandoned', board: null },
          ],
        },
      ];
      saved.lastActive = Date.now() - DAY - 1;
      await storageOf(room).put('room', saved);
      (room as unknown as { saved: unknown }).saved = undefined;
      await room.alarm();
      expect(await storageOf(room).get('room')).toBeUndefined();
    });
    await noGames();
    expect(await count('SELECT COUNT(*) AS n FROM abandons')).toBe(0);
  });

  it('writes nothing under an older epoch, without failing or retrying, and queues nothing on a preview with no database', async () => {
    await db.prepare("UPDATE meta SET value = 2 WHERE key = 'epoch'").run();
    const old = await newRoom(1);
    await runInDurableObject(old, async (room: Room) => {
      await seated(room, { epoch: 1 });
      await room.webSocketMessage(
        fakeSocket({ seat: 0 }),
        JSON.stringify({ type: 'call', number: 1 })
      );
      await change(room, (saved) => (saved.game.deadline = Date.now() - 1));
      await room.alarm();
      const saved = await stored(room);
      expect(saved.abandons).toEqual([]); // not retried
      expect(saved.retries ?? 0).toBe(0);
    });
    expect(await count('SELECT COUNT(*) AS n FROM abandons')).toBe(0);
    const preview = await newRoom(null);
    await runInDurableObject(preview, async (room: Room) => {
      await seated(room, { epoch: null });
      (room as unknown as { env: unknown }).env = { ...env, DB: undefined };
      await change(room, (saved) => (saved.game.deadline = Date.now() - 1));
      await room.alarm();
      expect((await stored(room)).abandons ?? []).toEqual([]);
    });
  });
});
