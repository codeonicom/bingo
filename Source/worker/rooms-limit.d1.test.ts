import { describe, expect, it } from 'vitest';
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
  it('makes the room under the epoch the database is at, and under the first one when there is no database', async () => {
    const made: unknown[][] = [];
    const env = (await import('cloudflare:workers')).env as unknown as Env;
    await env.DB!.prepare("UPDATE meta SET value = 3 WHERE key = 'epoch'").run();
    try {
      await make({ ROOMS: rooms(made), DB: env.DB });
      await make({ ROOMS: rooms(made) });
    } finally {
      await env.DB!.prepare("UPDATE meta SET value = 1 WHERE key = 'epoch'").run();
    }
    expect(made.map((args) => args[3])).toEqual([3, 1]);
  });
});
