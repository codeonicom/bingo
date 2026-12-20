import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BoardHow, BoardLogEntry } from '../shared/game';
import { patternBoard } from '../shared/patterns';
import { batchesOf, type BoardBatch, type DealtIn } from './board-batch';
import { writeBoardBatch, writeDeadBatch } from './boards-db';

const db = env.DB!;
const D = 86_400_000;
const TABLES = ['boards', 'deals', 'board_counts', 'board_firsts', 'board_flushes', 'board_dead'];

beforeEach(async () => {
  await db.batch([
    ...TABLES.map((table) => db.prepare('DELETE FROM ' + table)),
    db.prepare("UPDATE meta SET value = 1 WHERE key = 'epoch'"),
  ]);
});

const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);
const entry = (
  board: number[],
  how: BoardHow = 'dealt',
  at = 1000,
  played = false,
  pattern: string | null = null
): BoardLogEntry => ({ seat: 0, round: 1, board, how, pattern, at, played });
const batchOf = (entries: BoardLogEntry[], dealtIn: DealtIn = 'server', n = 5): BoardBatch => ({
  ...batchesOf(entries, n, 1)[0]!,
  dealtIn,
});

const total = async (name: string, place: DealtIn = 'server', n = 5) =>
  (await db
    .prepare('SELECT value FROM board_counts WHERE n = ? AND dealt_in = ? AND name = ?')
    .bind(n, place, name)
    .first<number>('value')) ?? 0;
const rows = async (table: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>('n'))!;
/** Every table the batch writes to, to compare before and after. */
const snapshot = async () =>
  JSON.stringify(
    await Promise.all(
      TABLES.map((table) =>
        db
          .prepare(`SELECT * FROM ${table} ORDER BY 1, 2`)
          .all()
          .then((all) => all.results)
      )
    )
  );

describe('writing a batch of boards', () => {
  it('counts a batch written twice once', async () => {
    const batch = batchOf([
      entry(inOrder(5)),
      entry(patternBoard('snake', 5)!, 'pattern', 1001, true, 'snake'),
    ]);
    await writeBoardBatch(db, batch, 1);
    const once = await snapshot();
    await writeBoardBatch(db, batch, 1);
    expect(await snapshot()).toBe(once);
    expect(await total('seen')).toBe(2);
    expect(await total('played')).toBe(1);
    expect(await total('how:dealt')).toBe(1);
    expect(await total('how:pattern')).toBe(1);
    expect(await total('pattern:snake')).toBe(1);
    expect(await rows('deals')).toBe(2);
    expect(await rows('board_flushes')).toBe(1);
  });
  it('counts a board seen twice as two sightings and one different board', async () => {
    await writeBoardBatch(db, batchOf([entry(inOrder(5)), entry(inOrder(5), 'jumbled')]), 1);
    await writeBoardBatch(db, batchOf([entry(inOrder(5))]), 1);
    expect(await total('seen')).toBe(3);
    expect(await total('distinct')).toBe(1);
    expect(await total('shapes')).toBe(1);
    expect(await db.prepare('SELECT server_times, browser_times FROM boards').first()).toEqual({
      server_times: 3,
      browser_times: 0,
    });
  });
  it('counts boards of one shape once as a shape, and Typewriter, Countdown and Rainfall are one shape', async () => {
    const [typewriter, countdown, rainfall] = ['typewriter', 'countdown', 'rainfall'].map((id) =>
      patternBoard(id, 5)!
    );
    await writeBoardBatch(
      db,
      batchOf([
        entry(typewriter!),
        entry(countdown!),
        entry(rainfall!),
        entry(patternBoard('snake', 5)!),
      ]),
      1
    );
    expect(await total('distinct')).toBe(4);
    expect(await total('shapes')).toBe(2);
  });
  it('keeps the totals of the server and of browsers apart', async () => {
    await writeBoardBatch(db, batchOf([entry(inOrder(5))]), 1);
    await writeBoardBatch(
      db,
      batchOf([entry(inOrder(5)), entry(patternBoard('snake', 5)!)], 'browser'),
      1
    );
    expect([await total('seen'), await total('distinct'), await total('shapes')]).toEqual([
      1, 1, 1,
    ]);
    expect([
      await total('seen', 'browser'),
      await total('distinct', 'browser'),
      await total('shapes', 'browser'),
    ]).toEqual([2, 2, 2]);
    expect(
      await db
        .prepare('SELECT server_times, browser_times FROM boards WHERE rank = ?')
        .bind('0'.repeat(26))
        .first()
    ).toEqual({
      server_times: 1,
      browser_times: 1,
    });
    expect(await rows('board_firsts')).toBe(2);
  });
  it('keeps the first board of a size and place, and when it was first seen, whatever order batches arrive in', async () => {
    await writeBoardBatch(db, batchOf([entry(inOrder(5), 'dealt', 5 * D + 5000)]), 1);
    await writeBoardBatch(
      db,
      batchOf([
        entry(patternBoard('snake', 5)!, 'dealt', 7 * D + 1),
        entry(inOrder(5), 'dealt', 4 * D + 999),
      ]),
      1
    );
    expect(
      await db.prepare("SELECT rank, at FROM board_firsts WHERE dealt_in = 'server'").first()
    ).toEqual({
      rank: '0'.repeat(26),
      at: 5 * D,
    });
    expect(
      await db
        .prepare('SELECT first_at FROM boards WHERE rank = ?')
        .bind('0'.repeat(26))
        .first<number>('first_at')
    ).toBe(4 * D);
  });
  it('stores only the day in every time of the index, so no game can be found by when it ended', async () => {
    const batch = batchOf([entry(inOrder(5), 'dealt', 9 * D + 123_456)]);
    batch.at = 9 * D + 654_321;
    await writeBoardBatch(db, batch, 1);
    const times = await db
      .prepare(
        'SELECT (SELECT at FROM deals) d, (SELECT first_at FROM boards) b, (SELECT at FROM board_firsts) f, (SELECT at FROM board_flushes) l'
      )
      .first();
    expect(times).toEqual({ d: 9 * D, b: 9 * D, f: 9 * D, l: 9 * D });
  });
  it('counts the number line only for boards made by chance', async () => {
    await writeBoardBatch(
      db,
      batchOf([entry(inOrder(5)), entry(inOrder(5), 'pattern'), entry(inOrder(5), 'placed')]),
      1
    );
    expect(await total('line:0')).toBe(1);
  });
  it('leaves nothing behind when a batch fails part way', async () => {
    const batch = batchOf([entry(inOrder(5)), entry(patternBoard('snake', 5)!)]);
    batch.deals[1]!.rank = '123'; // refused by the boards table once the first board and its totals are in
    const before = await snapshot();
    await expect(writeBoardBatch(db, batch, 1)).rejects.toThrow();
    expect(await snapshot()).toBe(before);
    expect(await rows('boards')).toBe(0);
  });
  it('changes nothing and does not fail under an epoch the database has left behind', async () => {
    await db.prepare("UPDATE meta SET value = 2 WHERE key = 'epoch'").run();
    await writeBoardBatch(db, batchOf([entry(inOrder(5))]), 1);
    for (const table of TABLES) expect(await rows(table)).toBe(0);
    await writeBoardBatch(db, batchOf([entry(inOrder(5))]), 2);
    expect(await total('seen')).toBe(1);
  });
  it('writes a full batch of ten in time', async () => {
    const boards = Array.from({ length: 10 }, (_, i) =>
      entry([...inOrder(5)].reverse().map((v) => ((v + i) % 25) + 1))
    );
    await writeBoardBatch(db, batchOf(boards), 1);
    expect(await total('seen')).toBe(10);
  });
});

describe('setting a batch aside', () => {
  it('writes it once as one row with its body, and not under a past epoch', async () => {
    const batch = batchOf([entry(inOrder(5))]);
    await writeDeadBatch(db, batch, 1, 12, 'not written after 12 tries', 3 * D + 77);
    await writeDeadBatch(db, batch, 1, 12, 'again', 78);
    expect(await db.prepare('SELECT id, at, tries, error FROM board_dead').first()).toEqual({
      id: batch.id,
      at: 3 * D,
      tries: 12,
      error: 'not written after 12 tries',
    });
    expect(
      JSON.parse((await db.prepare('SELECT body FROM board_dead').first<string>('body'))!).deals
    ).toHaveLength(1);
    await db.prepare('DELETE FROM board_dead').run();
    await writeDeadBatch(db, batch, 0, 12, 'x', 1);
    expect(await rows('board_dead')).toBe(0);
  });
});
