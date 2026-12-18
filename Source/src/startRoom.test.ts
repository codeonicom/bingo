import { afterEach, expect, it, vi } from 'vitest';
import { startRoom } from './startRoom';

const FALLBACK = 'Could not start a game. Please try again.';
const settings = { fill: 'random', starts: 'random', turnSeconds: 30 } as const;

afterEach(() => vi.unstubAllGlobals());

it('posts the settings and returns the code', async () => {
  const fetcher = vi.fn(async () => Response.json({ code: 'abc234' }));
  vi.stubGlobal('fetch', fetcher);
  await expect(startRoom(settings)).resolves.toBe('abc234');
  expect(fetcher).toHaveBeenCalledWith('/api/rooms', {
    method: 'POST',
    body: JSON.stringify(settings),
  });
});

it('passes on the message the server sent', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ error: 'Too many games right now.' }, { status: 429 })
  );
  await expect(startRoom(settings)).rejects.toThrow('Too many games right now.');
});

it('falls back to a plain message when the server sent none', async () => {
  vi.stubGlobal('fetch', async () => Response.json({}, { status: 500 }));
  await expect(startRoom(settings)).rejects.toThrow(FALLBACK);
});

it('falls back to a plain message when the network fails', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch');
  });
  await expect(startRoom(settings)).rejects.toThrow(FALLBACK);
});

it('falls back to a plain message when the reply is not JSON', async () => {
  vi.stubGlobal('fetch', async () => new Response('<html>Bad gateway</html>', { status: 502 }));
  await expect(startRoom(settings)).rejects.toThrow(FALLBACK);
});
