import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import worker from './index';
import { Games } from './passport-calls';

const calls = (e: Record<string, unknown> = env as never) =>
  new Games({ waitUntil() {}, passThroughOnException() {}, props: {} } as never, e as never);

describe('the calls the passport makes', () => {
  it('refuses an id that is not a string of 1 to 64 characters', async () => {
    const games = calls();
    for (const bad of ['', 'x'.repeat(65), 7, null, undefined, {}]) {
      await expect(games.forgetAccount(bad as never)).rejects.toThrow(TypeError);
      await expect(games.exportAccount(bad as never)).rejects.toThrow(TypeError);
      await expect(games.mergeAccount(bad as never, 'ok')).rejects.toThrow(TypeError);
      await expect(games.mergeAccount('ok', bad as never)).rejects.toThrow(TypeError);
    }
  });

  it('says so when there is no database here', async () => {
    const games = calls({});
    await expect(games.forgetAccount('f-60')).rejects.toThrow('no database here');
    await expect(games.exportAccount('f-60')).rejects.toThrow('no database here');
    await expect(games.mergeAccount('g-60', 'f-60')).rejects.toThrow('no database here');
  });

  it('merges, exports and forgets through the database, and may be repeated', async () => {
    const games = calls();
    await games.mergeAccount('g-61', 'f-61');
    await games.mergeAccount('g-61', 'f-61');
    await games.forgetAccount('f-61');
    await games.forgetAccount('f-61');
    expect(await games.exportAccount('f-61')).toEqual([]);
    expect(
      await env
        .DB!.prepare("SELECT COUNT(*) AS n FROM merged WHERE from_id IN ('g-61', 'f-61')")
        .first('n')
    ).toBe(2);
  });

  it('is not reachable from the public address', async () => {
    expect(Object.keys(worker)).toEqual(['fetch']);
    for (const path of [
      '/forgetAccount',
      '/mergeAccount',
      '/exportAccount',
      '/api/forgetAccount',
      '/api/accounts/f-1/games',
      '/api/passport',
    ]) {
      for (const method of ['GET', 'POST']) {
        const response = await worker.fetch(
          new Request('https://bingo.example' + path, {
            method,
            headers: { Origin: 'https://bingo.example' },
          }),
          env
        );
        expect(response.status).toBe(404);
      }
    }
  });
});
