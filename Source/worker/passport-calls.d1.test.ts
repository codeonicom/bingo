import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { PlayerAccount } from '../shared/game';
import { writeAbandon } from './abandons-db';
import worker from './index';
import { Games } from './passport-calls';
import type { GameRecord } from './record';
import { writeRecord } from './records-db';

const calls = (e: Record<string, unknown> = env as never) =>
  new Games({ waitUntil() {}, passThroughOnException() {}, props: {} } as never, e as never);

describe('the calls the passport makes', () => {
  it('refuses an id that is not a string of 1 to 64 characters', async () => {
    const games = calls();
    for (const bad of ['', 'x'.repeat(65), 7, null, undefined, {}]) {
      await expect(games.forgetAccount(bad as never)).rejects.toThrow(TypeError);
      await expect(games.exportAccount(bad as never)).rejects.toThrow(TypeError);
      await expect(games.accountStats(bad as never)).rejects.toThrow(TypeError);
      await expect(games.mergeAccount(bad as never, 'ok')).rejects.toThrow(TypeError);
      await expect(games.mergeAccount('ok', bad as never)).rejects.toThrow(TypeError);
    }
  });

  it('says so when there is no database here', async () => {
    const games = calls({});
    await expect(games.forgetAccount('f-60')).rejects.toThrow('no database here');
    await expect(games.exportAccount('f-60')).rejects.toThrow('no database here');
    await expect(games.accountStats('f-60')).rejects.toThrow('no database here');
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
    expect(Object.keys(worker)).toEqual(['fetch', 'scheduled']); // the daily clean-up is not an address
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

// A copy of what the Passport's account page demands of the reply (its worker/account-stats.ts, `toBingoStats`): the
// same field names, counts that are non-negative safe integers, a win rate that is null or from 0 to 1, an average
// that is null or finite and not negative. A reply that fails it is shown as "not available".
const isCount = (value: unknown): boolean =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isNumber = (value: unknown): boolean =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= Number.MAX_SAFE_INTEGER;
function passesLine(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const rate = v.winRate === null || (isNumber(v.winRate) && (v.winRate as number) <= 1);
  const calls = v.avgCallsInWin === null || isNumber(v.avgCallsInWin);
  return (
    rate &&
    calls &&
    [v.played, v.wins, v.losses, v.draws].every(isCount) &&
    [v.currentStreak, v.bestStreak, v.lostOnClock].every(isCount)
  );
}
function passesPassportChecker(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return passesLine(v.people) && passesLine(v.computer) && isCount(v.abandonedLast30Days);
}

describe('accountStats, for the passport account page', () => {
  const ann: PlayerAccount = { id: 'stats-ann', kind: 'full', handle: 'stats_ann' };
  const bob: PlayerAccount = { id: 'stats-bob', kind: 'guest', handle: null };
  const board = Array.from({ length: 25 }, (_, i) => i + 1);
  const game = (reason: GameRecord['reason'], winnerSeat: 0 | 1 | null): GameRecord => ({
    id: 'stats-' + crypto.randomUUID(),
    startedAt: null,
    finishedAt: Date.now(),
    mode: 'link',
    word: 'BINGO',
    fill: 'random',
    reason,
    winnerSeat,
    called: [1, 2, 3, 4, 5, 6],
    seats: [
      { account: ann, name: 'Ann', outcome: winnerSeat === 0 ? 'win' : 'loss', board },
      { account: bob, name: 'Bob', outcome: winnerSeat === 0 ? 'loss' : 'win', board },
    ],
  });

  it('answers the lines of the account page and the count of its abandons of the last 30 days, and passes the passport checker', async () => {
    await writeRecord(env.DB!, game('win', 0));
    await writeRecord(env.DB!, game('forfeit', 1));
    for (const age of [0, 3, 40])
      await writeAbandon(
        env.DB!,
        {
          gameId: 'stats-' + crypto.randomUUID(),
          accountId: 'stats-ann',
          at: Date.now() - age * 86_400_000,
        },
        null
      );
    const reply = await calls().accountStats('stats-ann');
    expect(reply).toEqual({
      people: {
        played: 2,
        wins: 1,
        losses: 1,
        draws: 0,
        winRate: 0.5,
        currentStreak: 0,
        bestStreak: 1,
        avgCallsInWin: 6,
        lostOnClock: 1,
      },
      computer: {
        played: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        winRate: null,
        currentStreak: 0,
        bestStreak: 0,
        avgCallsInWin: null,
        lostOnClock: 0,
      },
      abandonedLast30Days: 2,
    });
    expect(passesPassportChecker(reply)).toBe(true);
  });

  it('passes the passport checker for an account with nothing, and says nothing of another account', async () => {
    const nothing = await calls().accountStats('stats-nobody');
    expect(nothing.abandonedLast30Days).toBe(0);
    expect(nothing.people.winRate).toBeNull();
    expect(passesPassportChecker(nothing)).toBe(true);
    expect(Object.keys(nothing).sort()).toEqual(['abandonedLast30Days', 'computer', 'people']);
  });

  it('is only a read: asking changes nothing', async () => {
    const before = await env.DB!.prepare('SELECT COUNT(*) AS n FROM abandons').first<number>('n');
    await calls().accountStats('stats-ann');
    expect(await env.DB!.prepare('SELECT COUNT(*) AS n FROM abandons').first<number>('n')).toBe(
      before
    );
  });

  it('adds only the day of each abandon to the data download, after the games', async () => {
    const at = Date.now() - 2 * 86_400_000;
    await writeAbandon(
      env.DB!,
      { gameId: 'x-' + crypto.randomUUID(), accountId: 'dl-1', at },
      null
    );
    const exported = await calls().exportAccount('dl-1');
    expect(exported).toEqual([{ abandoned: true, date: new Date(at).toISOString().slice(0, 10) }]);
  });
});
