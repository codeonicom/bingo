import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BoardHow, BoardLogEntry } from '../shared/board-log';
import { type BoardsReply, LINE_PARTS } from '../shared/boards-reply';
import { patternBoard } from '../shared/patterns';
import { boardAt, boardCount, rankKey } from '../shared/rank';
import { batchesOf, type BoardBatch, type DealtIn, LINE_BUCKETS } from './board-batch';
import { writeBoardBatch } from './boards-db';
import { forgetSummaries } from './boards-route';
import worker, { type Env } from './index';

const db = env.DB!;
const DAY = 86_400_000;
const FIRST = Date.UTC(2026, 11, 21);
const TABLES = ['boards', 'deals', 'board_counts', 'board_firsts', 'board_flushes', 'board_dead'];
const LAST = (boardCount(5) - 1n).toString();

beforeEach(async () => {
  await db.batch(TABLES.map((table) => db.prepare('DELETE FROM ' + table)));
  await forgetSummaries();
});

const entry = (
  board: number[],
  how: BoardHow = 'dealt',
  at = FIRST,
  pattern: string | null = null
): BoardLogEntry => ({ seat: 0, round: 1, board, how, pattern, at, played: false });
const seed = (entries: BoardLogEntry[], dealtIn: DealtIn = 'server', n = 5) =>
  writeBoardBatch(db, { ...batchesOf(entries, n, 1)[0]!, dealtIn } as BoardBatch, 1);
const typewriter = patternBoard('typewriter', 5)!;
const countdown = patternBoard('countdown', 5)!;
const snake = patternBoard('snake', 5)!;

const get = (path: string, e: Env = env as unknown as Env, headers: Record<string, string> = {}) =>
  worker.fetch(new Request('http://127.0.0.1:8788' + path, { headers }), e);
const reply = async (path: string, e?: Env): Promise<BoardsReply> =>
  (await get(path, e)).json() as Promise<BoardsReply>;

/** A database that counts the statements it is given, and passes them on. */
function counting() {
  const seen = { prepared: 0, batches: 0 };
  const wrapped = new Proxy(db, {
    get(target, key) {
      if (key === 'prepare')
        return (sql: string) => {
          seen.prepared++;
          return target.prepare(sql);
        };
      if (key === 'batch')
        return (statements: D1PreparedStatement[]) => {
          seen.batches++;
          return target.batch(statements);
        };
      return Reflect.get(target, key).bind(target);
    },
  });
  return { seen, env: { ...env, DB: wrapped } as unknown as Env };
}
/** A database that must never be asked anything. */
const untouchable = {
  ...env,
  DB: new Proxy(
    {},
    {
      get: () => () => {
        throw new Error('the database was asked');
      },
    }
  ),
} as unknown as Env;

describe('the totals', () => {
  it('shows the number line in as many parts as the recording counts', () => {
    expect(LINE_PARTS).toBe(LINE_BUCKETS);
  });

  it('answers an empty index with zeros, the exact number of boards, and a minute of cache', async () => {
    const response = await get('/api/boards?n=5');
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
    const body = (await response.json()) as BoardsReply;
    expect(body.n).toBe(5);
    expect(body.possible).toBe('15511210043330985984000000');
    for (const place of [body.server, body.browser]) {
      expect(place).toMatchObject({ seen: 0, distinct: 0, shapes: 0, played: 0, first: null });
      expect(place.line).toHaveLength(100);
      expect(place.line.every((count) => count === 0)).toBe(true);
      expect(place.patterns).toEqual({});
    }
    expect(body.lookup).toBeUndefined();
  });

  it('shows what was dealt, with the server and the computer kept apart', async () => {
    await seed([
      entry(typewriter, 'pattern', FIRST, 'typewriter'),
      entry(countdown, 'pattern', FIRST + DAY, 'countdown'),
      entry(snake, 'pattern', FIRST + DAY, 'snake'),
      entry(boardAt(1234567890123456789n, 5)!, 'dealt'),
      entry(boardAt(7n * 10n ** 24n, 5)!, 'jumbled'),
    ]);
    await seed([entry(snake, 'dealt'), entry(boardAt(5n, 5)!, 'dealt')], 'browser');
    const body = await reply('/api/boards?n=5');
    expect(body.server).toMatchObject({ seen: 5, distinct: 5, shapes: 4 });
    expect(body.server.how).toEqual({ dealt: 1, jumbled: 1, pattern: 3, edited: 0, placed: 0 });
    expect(body.server.patterns).toEqual({ typewriter: 1, countdown: 1, snake: 1 });
    expect(body.server.line.reduce((sum, count) => sum + count, 0)).toBe(2);
    expect(body.server.line[0]).toBe(1);
    expect(body.server.line[45]).toBe(1);
    expect(body.server.first).toEqual({ rank: rankKey(0n, 5), at: FIRST });
    // The computer's boards are their own figures, and add nothing to the server's.
    expect(body.browser).toMatchObject({ seen: 2, distinct: 2, shapes: 2 });
    expect(body.browser.how.dealt).toBe(2);
    expect(body.browser.line.reduce((sum, count) => sum + count, 0)).toBe(2);
  });

  it('keeps the totals for a minute, then reads them again', async () => {
    await seed([entry(typewriter)]);
    const first = await reply('/api/boards?n=5');
    await seed([entry(snake)]);
    expect((await reply('/api/boards?n=5')).server.seen).toBe(first.server.seen);
    await forgetSummaries();
    expect((await reply('/api/boards?n=5')).server.seen).toBe(2);
  });

  it('answers each size from its own totals, and 5 when no size is given', async () => {
    await seed([entry(typewriter)]);
    await seed([entry(patternBoard('typewriter', 4)!)], 'server', 4);
    expect((await reply('/api/boards')).server.seen).toBe(1);
    const four = await reply('/api/boards?n=4');
    expect(four.possible).toBe('20922789888000');
    expect(four.server.seen).toBe(1);
    expect((await reply('/api/boards?n=6')).server.seen).toBe(0);
  });

  it('reads a fixed, small number of statements, however much is in the index', async () => {
    await seed(Array.from({ length: 10 }, (_, i) => entry(boardAt(BigInt(i) * 10n ** 20n, 5)!)));
    const { seen, env: counted } = counting();
    await reply('/api/boards?n=5', counted);
    expect(seen).toEqual({ prepared: 2, batches: 1 });
    // Within the minute it costs nothing.
    await reply('/api/boards?n=5', counted);
    expect(seen).toEqual({ prepared: 2, batches: 1 });
  });

  it('refuses a size that is not 4 to 8, with no cache', async () => {
    for (const bad of ['3', '9', '10', 'x', '', '5.5', '-5', '05']) {
      const response = await get('/api/boards?n=' + bad, untouchable);
      expect(response.status, bad).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
  });
});

describe('a lookup', () => {
  it('says how many times a board was dealt, the day it was first seen, and how many of its shape were', async () => {
    await seed([
      entry(typewriter, 'pattern', FIRST + 3 * DAY),
      entry(countdown, 'pattern', FIRST + 5 * DAY),
    ]);
    await seed([entry(typewriter, 'dealt', FIRST + DAY)]);
    await seed([entry(typewriter)], 'browser');
    const response = await get('/api/boards?n=5&rank=0');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = (await response.json()) as BoardsReply;
    expect(body.lookup).toEqual({
      rank: '00000000000000000000000000',
      serverTimes: 2,
      browserTimes: 1,
      firstDay: '2026-12-21',
      shapeSeen: 2,
    });
    expect(body.server.seen).toBe(3);
    expect(body.browser.seen).toBe(1);
  });

  it('takes the number with or without leading zeros', async () => {
    await seed([entry(snake)]);
    const rank = (await reply('/api/boards?n=5&rank=506519820400175280')).lookup;
    expect(rank).toMatchObject({
      serverTimes: 1,
      rank: '00000000' + '506519820400175280',
    });
    for (const written of ['00000000000000000506519820400175280', '0000506519820400175280']) {
      expect((await reply('/api/boards?n=5&rank=' + written)).lookup).toEqual(rank);
    }
  });

  it('says a board that was never dealt was not, even when its shape was', async () => {
    await seed([entry(typewriter)]);
    const countdownRank = LAST;
    const body = await reply('/api/boards?n=5&rank=' + countdownRank);
    expect(body.lookup).toEqual({
      rank: LAST,
      serverTimes: 0,
      browserTimes: 0,
      firstDay: null,
      shapeSeen: 1,
    });
    const unseen = (await reply('/api/boards?n=5&rank=123456789')).lookup;
    expect(unseen).toMatchObject({ serverTimes: 0, firstDay: null, shapeSeen: 0 });
  });

  it('answers any of the boards there could be, stored or not', async () => {
    for (const rank of ['0', LAST, '1', '4242424242424242424242424']) {
      const response = await get('/api/boards?n=5&rank=' + rank);
      expect(response.status, rank).toBe(200);
    }
    const four = (await reply('/api/boards?n=4&rank=20922789887999')).lookup;
    expect(four?.rank).toBe('20922789887999');
  });

  it('refuses a number that is not a board, and never asks the database', async () => {
    const bad = [
      '',
      'abc',
      '-1',
      '1.5',
      '1,000',
      ' 5',
      '0x10',
      boardCount(5).toString(),
      '9'.repeat(27),
      '9'.repeat(5000),
      '0'.repeat(200) + '1',
      '%00',
    ];
    for (const rank of bad) {
      const response = await get('/api/boards?n=5&rank=' + encodeURIComponent(rank), untouchable);
      expect(response.status, JSON.stringify(rank.slice(0, 20))).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(((await response.json()) as { error: string }).error).toContain(
        'whole number from 0 to'
      );
    }
    // Past the end for 4 by 4, though a board on 5 by 5.
    expect((await get('/api/boards?n=4&rank=20922789888000', untouchable)).status).toBe(400);
  });

  it('reads one board and the rows of its shape in one trip, besides the totals', async () => {
    await seed([entry(typewriter)]);
    await forgetSummaries();
    const { seen, env: counted } = counting();
    await reply('/api/boards?n=5&rank=0', counted);
    expect(seen).toEqual({ prepared: 4, batches: 2 });
    await reply('/api/boards?n=5&rank=7', counted);
    expect(seen).toEqual({ prepared: 6, batches: 3 });
  });
});

describe('what it never says', () => {
  it('holds only the figures, with no account, name, room, game or time of day', async () => {
    await seed([entry(typewriter, 'pattern', FIRST + 12345, 'typewriter')]);
    const body = await reply('/api/boards?n=5&rank=0');
    expect(Object.keys(body).sort()).toEqual(['browser', 'lookup', 'n', 'possible', 'server']);
    expect(Object.keys(body.server).sort()).toEqual(
      ['first', 'how', 'line', 'patterns', 'played', 'seen', 'distinct', 'shapes'].sort()
    );
    expect(Object.keys(body.lookup!).sort()).toEqual(
      ['browserTimes', 'firstDay', 'rank', 'serverTimes', 'shapeSeen'].sort()
    );
    expect(body.server.first!.at % DAY).toBe(0);
    expect(body.lookup!.firstDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(body)).not.toMatch(/account|player|name|room|game|seat|flush|secret/i);
  });
});

describe('when there is no database, or it fails', () => {
  const without = { ...env, DB: undefined } as unknown as Env;
  it('shows an empty index on a copy with no database, as it would any other', async () => {
    const response = await get('/api/boards?n=5', without);
    expect(response.status).toBe(200);
    const body = (await response.json()) as BoardsReply;
    expect(body.server.seen).toBe(0);
    expect(body.possible).toBe(boardCount(5).toString());
  });
  it('still looks a board up, which is worked out and not stored, and still refuses a bad one', async () => {
    const body = (await (await get('/api/boards?n=5&rank=0', without)).json()) as BoardsReply;
    expect(body.lookup).toEqual({
      rank: '00000000000000000000000000',
      serverTimes: 0,
      browserTimes: 0,
      firstDay: null,
      shapeSeen: 0,
    });
    expect((await get('/api/boards?n=5&rank=zzz', without)).status).toBe(400);
  });
  it('answers 503 with a plain message when the database fails', async () => {
    const failing = {
      ...env,
      DB: {
        prepare: (sql: string) => db.prepare(sql),
        batch: () => Promise.reject(new Error('secret detail')),
      },
    } as unknown as Env;
    const response = await get('/api/boards?n=5', failing);
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const text = await response.text();
    expect(text).toContain('not available right now');
    expect(text).not.toContain('secret detail');
  });
});

describe('the route', () => {
  it("only answers GET at its own address, and only to the game's own origin", async () => {
    const post = await worker.fetch(
      new Request('http://127.0.0.1:8788/api/boards?n=5', { method: 'POST' }),
      env as unknown as Env
    );
    expect(post.status).toBe(404);
    const other = await get('/api/boards?n=5', env as unknown as Env, {
      Origin: 'https://example.com',
    });
    expect(other.status).toBe(403);
    const own = await get('/api/boards?n=5', env as unknown as Env, {
      Origin: 'http://127.0.0.1:8788',
    });
    expect(own.status).toBe(200);
  });
});
