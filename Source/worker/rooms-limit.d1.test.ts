import { beforeEach, describe, expect, it } from 'vitest';
import { currentEpoch, EPOCH_CACHE_MS, EPOCH_READ_TIMEOUT_MS, epochOf, forgetEpoch } from './epoch';
import worker, { type Env } from './index';

const BODY = JSON.stringify({ word: 'BINGO' });
/** A rate limit that lets `allowed` calls through, and remembers the keys it was asked about. */
const limiter = (allowed: number) => {
  const keys: string[] = [];
  return {
    keys,
    binding: {
      limit: async ({ key }: { key: string }) => (
        keys.push(key),
        { success: keys.length <= allowed }
      ),
    },
  };
};
/** The rooms a test can make: it stores nothing and takes every code. */
const rooms = (made: unknown[][]) =>
  ({
    idFromName: (name: string) => name,
    get: () => ({ create: async (...args: unknown[]) => (made.push(args), true) }),
  }) as unknown as Env['ROOMS'];
const make = (env: Partial<Env>, address: string | null = '203.0.113.7') =>
  worker.fetch(
    new Request('http://127.0.0.1:8788/api/rooms', {
      method: 'POST',
      body: BODY,
      headers: address ? { 'CF-Connecting-IP': address } : {},
    }),
    env as Env
  );

describe('making rooms', () => {
  it('refuses a room with a 429 once the address has used its limit, and says when to try again', async () => {
    const made: unknown[][] = [];
    const { binding, keys } = limiter(2);
    const env = { ROOMS: rooms(made), ROOM_LIMITER: binding } as unknown as Partial<Env>;
    const statuses = [await make(env), await make(env), await make(env)].map((r) => r.status);
    expect(statuses).toEqual([200, 200, 429]);
    expect(keys).toEqual(['203.0.113.7', '203.0.113.7', '203.0.113.7']);
    expect(made).toHaveLength(2);
    const refused = await make(env);
    expect(refused.headers.get('Retry-After')).toBe('60');
    expect(await refused.json()).toEqual({ error: expect.stringContaining('too fast') });
  });
  it('asks about each address on its own', async () => {
    const { binding, keys } = limiter(100);
    const env = { ROOMS: rooms([]), ROOM_LIMITER: binding } as unknown as Partial<Env>;
    await make(env, '198.51.100.1');
    await make(env, '198.51.100.2');
    expect(keys).toEqual(['198.51.100.1', '198.51.100.2']);
  });
  it('sets no limit on a copy without the binding (a preview) or on a request with no address', async () => {
    expect((await make({ ROOMS: rooms([]) } as Partial<Env>)).status).toBe(200);
    const { binding, keys } = limiter(0);
    expect(
      (await make({ ROOMS: rooms([]), ROOM_LIMITER: binding } as unknown as Partial<Env>, null))
        .status
    ).toBe(200);
    expect(keys).toEqual([]);
  });
  it('lets a room be made when the limit itself fails', async () => {
    const broken = { limit: async () => Promise.reject(new Error('down')) };
    expect(
      (await make({ ROOMS: rooms([]), ROOM_LIMITER: broken } as unknown as Partial<Env>)).status
    ).toBe(200);
  });
  it('makes the room under the epoch the database is at, and under none when there is no database', async () => {
    const made: unknown[][] = [];
    const env = (await import('cloudflare:workers')).env as unknown as Env;
    await env.DB!.prepare("UPDATE meta SET value = 3 WHERE key = 'epoch'").run();
    try {
      await make({ ROOMS: rooms(made), DB: env.DB });
      await make({ ROOMS: rooms(made) });
    } finally {
      await env.DB!.prepare("UPDATE meta SET value = 1 WHERE key = 'epoch'").run();
    }
    expect(made.map((args) => args[3])).toEqual([3, null]);
  });
  it('does not use up the limit on a request with settings that are refused', async () => {
    const { binding, keys } = limiter(100);
    const env = { ROOMS: rooms([]), ROOM_LIMITER: binding } as unknown as Partial<Env>;
    const bad = await worker.fetch(
      new Request('http://127.0.0.1:8788/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ turnSeconds: 45 }),
        headers: { 'CF-Connecting-IP': '203.0.113.7' },
      }),
      env as Env
    );
    expect(bad.status).toBe(400);
    expect(keys).toEqual([]);
  });
});

describe('the epoch a room is made under', () => {
  beforeEach(() => forgetEpoch());
  /** A database whose reads count themselves and answer with `answer`, or never. */
  const counting = (answer: 'never' | number) => {
    const reads = { n: 0 };
    const db = {
      prepare: () => ({
        first: () => (reads.n++, answer === 'never' ? new Promise(() => {}) : { value: answer }),
      }),
    } as unknown as D1Database;
    return { reads, db };
  };
  it('answers quickly with an unknown epoch when the database never answers', async () => {
    const made: unknown[][] = [];
    const { db } = counting('never');
    const started = Date.now();
    const response = await make({ ROOMS: rooms(made), DB: db });
    expect(response.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(EPOCH_READ_TIMEOUT_MS + 1500);
    expect(made[0]![3]).toBeNull();
  });
  it('asks the database once a minute, not for every room, and asks again after that', async () => {
    const { db, reads } = counting(4);
    expect(await currentEpoch(db, 1000)).toBe(4);
    expect(await currentEpoch(db, 1000 + EPOCH_CACHE_MS - 1)).toBe(4);
    expect(reads.n).toBe(1);
    expect(await currentEpoch(db, 1000 + EPOCH_CACHE_MS)).toBe(4);
    expect(reads.n).toBe(2);
  });
  it('does not keep an epoch it failed to read', async () => {
    const { db } = counting('never');
    expect(await currentEpoch(db, 1)).toBeNull();
    expect(await currentEpoch(counting(2).db, 2)).toBe(2);
  });
  it('reads a saved room with no epoch field as the first, and one with null as unknown', () => {
    expect(epochOf({})).toBe(1);
    expect(epochOf({ epoch: null })).toBeNull();
    expect(epochOf({ epoch: 2 })).toBe(2);
  });
});
