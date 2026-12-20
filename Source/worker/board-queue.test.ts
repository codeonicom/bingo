import { describe, expect, it } from 'vitest';
import { logBoard } from '../shared/board-log';
import { join, newGame } from '../shared/game';
import { randomBoard } from '../shared/rules';
import { type BoardBatch, BATCH_SIZE, batchesOf } from './board-batch';
import { BATCHES_PER_FLUSH, writeWaitingBoards } from './board-flush';
import {
  BOARD_DROP_AFTER_MS,
  BOARD_ENTRIES_BEHIND,
  batchDone,
  batchFailed,
  batchIsDead,
  batchIsLost,
  databaseBehind,
  MAX_BOARD_TRIES,
  queueBatches,
  RECORDS_BEHIND,
  settleBoards,
} from './board-queue';
import type { GameRecord } from './record';
import {
  DAY,
  mayDelete,
  newSaved,
  nextAlarmAt,
  queueRecord,
  RETRY_FIRST_MS,
  type Saved,
} from './saved';

const saved = (): Saved =>
  newSaved(
    newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'random', turnSeconds: 30 }),
    'x',
    0
  );
const batch = (id: string, deals = 1, at = 0): BoardBatch => ({
  id,
  at,
  n: 5,
  dealtIn: 'server',
  deals: Array.from({ length: deals }, () => ({
    rank: '0'.repeat(26),
    shape: '0'.repeat(26),
    line: 0,
    at: 1,
    how: 'dealt' as const,
    pattern: null,
    played: false,
  })),
});
/** A database that fails every call, and counts them. */
const broken = () => {
  const calls = { n: 0 };
  const fail = () => {
    calls.n++;
    throw new Error('down');
  };
  return { calls, db: { prepare: fail, batch: fail } as unknown as D1Database };
};

describe('settling a round into the room', () => {
  it('queues the round boards as batches in the room, and empties the log', () => {
    const s = saved();
    join(s.game, 'a', 'Ann', 1);
    join(s.game, 'b', 'Bob', 2);
    settleBoards(s, 10, true);
    expect(s.boardBatches).toHaveLength(1);
    expect(s.boardBatches![0]!.deals).toHaveLength(2);
    expect(s.game.boardLog).toEqual([]);
    settleBoards(s, 11, true);
    expect(s.boardBatches).toHaveLength(1); // once however often it is called
  });
  it('queues nothing without a database, but still settles the log', () => {
    const s = saved();
    join(s.game, 'a', 'Ann', 1);
    settleBoards(s, 10, false);
    expect(s.boardBatches).toBeUndefined();
    expect(s.game.boardLog).toEqual([]);
    expect(mayDelete(s, DAY)).toBe(true);
  });
  it('queues the boards of a room with no account in either seat', () => {
    const s = saved();
    join(s.game, 'a', 'Ann', 1);
    join(s.game, 'b', 'Bob', 2);
    expect(s.game.players.some((player) => player?.account)).toBe(false);
    settleBoards(s, 10, true);
    expect(s.boardBatches![0]!.deals.map((deal) => deal.how)).toEqual(['dealt', 'dealt']);
  });
});

describe('the retry state of board batches', () => {
  it('waits for the round to end while a game is being played, and wakes at the idle day, not at the retry', () => {
    const s = saved();
    queueBatches(s, [batch('a')]);
    s.game.phase = 'playing';
    s.game.deadline = 500;
    expect(nextAlarmAt(s)).toBe(500); // the turn comes first
    s.game.deadline = null;
    expect(nextAlarmAt(s)).toBe(DAY); // not the retry, which would wake the room again and again
    s.game.phase = 'finished';
    expect(nextAlarmAt(s)).toBe(RETRY_FIRST_MS);
  });
  it('is separate from the one of the records', () => {
    const s = saved();
    queueRecord(s, { id: 'r' } as GameRecord);
    queueBatches(s, [batch('b')]);
    batchFailed(s, 1000);
    expect(s).toMatchObject({ boardRetries: 1, boardRetryAt: 1000 + RETRY_FIRST_MS });
    expect(s.retries).toBe(0);
    expect(s.retryAt).toBeNull();
  });
  it('backs off like records, and wakes the room for it', () => {
    const s = saved();
    queueBatches(s, [batch('b')]);
    expect(nextAlarmAt(s)).toBe(RETRY_FIRST_MS);
    batchFailed(s, 5000);
    batchFailed(s, 5000);
    expect(s.boardRetryAt).toBe(5000 + 2 * RETRY_FIRST_MS);
    expect(nextAlarmAt(s)).toBe(5000 + 2 * RETRY_FIRST_MS);
  });
  it('turns dead after 12 failures, and lost after a week of failing even that', () => {
    const s = saved();
    queueBatches(s, [batch('b', 1, 100)]);
    const failures = Array.from(
      { length: MAX_BOARD_TRIES },
      () => (batchFailed(s, 0), batchIsDead(s))
    );
    expect(failures.indexOf(true)).toBe(MAX_BOARD_TRIES - 1);
    expect(batchIsLost(s, 100 + BOARD_DROP_AFTER_MS - 1)).toBe(false);
    expect(batchIsLost(s, 100 + BOARD_DROP_AFTER_MS)).toBe(true);
  });
  it('keeps the room alive while a batch waits, and starts afresh when the queue empties', () => {
    const s = saved();
    queueBatches(s, [batch('a'), batch('b')]);
    batchFailed(s, 0);
    expect(mayDelete(s, 30 * DAY)).toBe(false);
    batchDone(s);
    expect(s.boardBatches!.map((each) => each.id)).toEqual(['b']);
    expect(s).toMatchObject({ boardRetries: 0, boardRetryAt: null });
    batchDone(s);
    expect(mayDelete(s, DAY)).toBe(true);
  });
  it('reads a room saved before batches existed as waiting for none', () => {
    const old = { game: saved().game, origin: 'x', lastActive: 0, uid: 'u' } as Saved;
    expect(mayDelete(old, DAY)).toBe(true);
    expect(nextAlarmAt(old)).toBe(DAY);
    queueBatches(old, [batch('a')]);
    expect(old.boardBatches).toHaveLength(1);
  });
});

describe('writing board batches that fail', () => {
  it('never touches a waiting record, and tries a failed batch again later with a delay', async () => {
    const s = saved();
    queueRecord(s, { id: 'r' } as GameRecord);
    queueBatches(s, [batch('a'), batch('b')]);
    const { db, calls } = broken();
    await writeWaitingBoards(db, s, 1000);
    expect(calls.n).toBe(1); // stops at the first failure
    expect(s.pending!.map((record) => record.id)).toEqual(['r']);
    expect(s.retries).toBe(0);
    expect(s.boardBatches).toHaveLength(2);
    expect(s.boardRetryAt).toBe(1000 + RETRY_FIRST_MS);
  });
  it('sets a batch that failed 12 times aside, and drops it once that is stored', async () => {
    const s = saved();
    queueBatches(s, [batch('a', 2), batch('b')]);
    s.boardRetries = MAX_BOARD_TRIES;
    const bound: unknown[][] = [];
    const db = {
      prepare: () => ({
        bind: (...args: unknown[]) => ({ run: async () => void bound.push(args) }),
      }),
      batch: async () => {
        throw new Error('not here');
      },
    } as unknown as D1Database;
    await writeWaitingBoards(db, s, 50);
    expect(bound[0]!.slice(0, 5)).toEqual([
      'a',
      1,
      0,
      MAX_BOARD_TRIES,
      'not written after 12 tries',
    ]);
    expect(JSON.parse(bound[0]![5] as string).deals).toHaveLength(2);
    // The next batch is tried as usual, and here fails on its own.
    expect(s.boardBatches!.map((each) => each.id)).toEqual(['b']);
    expect(s.boardRetries).toBe(1);
  });
  it('writes at most ten batches in one flush, oldest first, and leaves the rest for the next', async () => {
    const s = saved();
    queueBatches(
      s,
      Array.from({ length: BATCHES_PER_FLUSH + 5 }, (_, i) => batch('b' + i))
    );
    const written: string[] = [];
    const db = {
      prepare: () => ({ bind: () => ({}) }),
      batch: async () => void written.push('x'),
    } as unknown as D1Database;
    // The database takes every batch; the batch id is the first thing each statement binds, so count calls instead.
    await writeWaitingBoards(db, s, 1);
    expect(written).toHaveLength(BATCHES_PER_FLUSH);
    expect(s.boardBatches!.map((each) => each.id)).toEqual(['b10', 'b11', 'b12', 'b13', 'b14']);
    await writeWaitingBoards(db, s, 2);
    expect(s.boardBatches).toEqual([]);
  });
  it('drops a batch a week old whose dead write keeps failing, with one line in the logs', async () => {
    const s = saved();
    queueBatches(s, [batch('a', 3, 0)]);
    s.boardRetries = MAX_BOARD_TRIES;
    const logged: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void logged.push(args);
    try {
      await writeWaitingBoards(broken().db, s, BOARD_DROP_AFTER_MS);
    } finally {
      console.error = original;
    }
    expect(s.boardBatches).toEqual([]);
    expect(logged).toEqual([['board batch dropped:', 'a', 3, 'boards']]);
  });
});

describe('a database that is behind', () => {
  it('is behind at 5 waiting records, or at 200 waiting board entries', () => {
    const s = saved();
    expect(databaseBehind(s)).toBe(false);
    for (let i = 0; i < RECORDS_BEHIND - 1; i++) queueRecord(s, { id: 'r' + i } as GameRecord);
    expect(databaseBehind(s)).toBe(false);
    queueRecord(s, { id: 'last' } as GameRecord);
    expect(databaseBehind(s)).toBe(true);
    const boards = saved();
    boards.boardBatches = Array.from({ length: BOARD_ENTRIES_BEHIND / BATCH_SIZE - 1 }, (_, i) =>
      batch('b' + i, BATCH_SIZE)
    );
    expect(databaseBehind(boards)).toBe(false);
    boards.boardBatches.push(batch('more', BATCH_SIZE));
    expect(databaseBehind(boards)).toBe(true);
  });
});

describe('the largest room storage', () => {
  it('stays under 100 KB with every cap reached and the database down', () => {
    const s = saved();
    const { game } = s;
    join(game, 'a', 'Ann', 1);
    join(game, 'b', 'Bob', 2);
    // A round at the seat cap in the log, unsettled.
    for (let i = 0; i < 60; i++)
      logBoard(game, (i % 2) as 0 | 1, randomBoard(5), 'jumbled', null, 3);
    // 300 board entries waiting, as ten-entry batches of full-length ranks.
    const entries = Array.from({ length: 300 }, () => ({
      seat: 0 as const,
      round: 1,
      board: randomBoard(5),
      how: 'dealt' as const,
      pattern: null,
      at: 1,
      played: true,
    }));
    queueBatches(s, batchesOf(entries, 5, 1));
    // Six records, each with moves and two board paths of 31 steps.
    const step = ['0'.repeat(26), 'jumbled', null];
    for (let i = 0; i < 6; i++)
      queueRecord(s, {
        id: s.uid + ':' + i,
        called: Array.from({ length: 25 }, (_, n) => n + 1),
        moves: Array.from({ length: 25 }, () => [0, 12345, 0]),
        seats: [0, 1].map(() => ({
          name: 'N'.repeat(200),
          account: { id: 'f'.repeat(40), kind: 'full', handle: 'h'.repeat(20) },
          board: randomBoard(5),
          boardPath: Array.from({ length: 31 }, () => step),
        })),
      } as unknown as GameRecord);
    expect(JSON.stringify(s).length).toBeLessThan(100_000);
  });
});
