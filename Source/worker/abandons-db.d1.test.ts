import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { PlayerAccount } from '../shared/game';
import {
  abandonCount,
  abandonDates,
  clearOldAbandons,
  writeAbandon,
  WINDOW_MS,
} from './abandons-db';
import { forgetAccount, mergeAccount } from './accounts-db';
import type { GameRecord } from './record';
import { GONE_PREFIX, writeRecord } from './records-db';

const db = env.DB!;
const DAY = 86_400_000;
const NOW = 100 * DAY + 5_000;
const count = async (sql: string, ...args: unknown[]) =>
  (await db
    .prepare(sql)
    .bind(...args)
    .first<number>('n'))!;
const note = (accountId: string, at = NOW, gameId = 'room-' + crypto.randomUUID() + ':1') => ({
  gameId,
  accountId,
  at,
});

describe('writing an abandon', () => {
  it('writes one row for the one account charged, and writing it twice changes nothing', async () => {
    const abandon = note('a-1');
    await writeAbandon(db, abandon, null);
    await writeAbandon(db, abandon, null);
    expect(
      (await db.prepare('SELECT * FROM abandons WHERE game_id = ?').bind(abandon.gameId).all())
        .results
    ).toEqual([{ game_id: abandon.gameId, account_id: 'a-1', opponent_id: null, at: NOW }]);
  });

  it('writes no game: an abandoned game leaves no game record at all', async () => {
    const before = await count('SELECT COUNT(*) AS n FROM games');
    await writeAbandon(db, note('a-2'), null);
    expect(await count('SELECT COUNT(*) AS n FROM games')).toBe(before);
  });

  it('charges the account an id has moved to, and nobody who was forgotten', async () => {
    await mergeAccount(db, 'a-guest-3', 'a-full-3');
    await writeAbandon(db, note('a-guest-3'), null);
    expect(await abandonCount(db, 'a-full-3', NOW)).toBe(1);
    expect(await abandonCount(db, 'a-guest-3', NOW)).toBe(0);
    await forgetAccount(db, 'a-4');
    await writeAbandon(db, note('a-4'), null);
    expect(
      await count('SELECT COUNT(*) AS n FROM abandons WHERE account_id LIKE ?', GONE_PREFIX + '%')
    ).toBe(0);
    expect(await abandonCount(db, 'a-4', NOW)).toBe(0);
  });

  it('under the epoch: the same one writes, an old one changes nothing and does not fail, an unknown one is not guarded', async () => {
    await db.prepare("UPDATE meta SET value = 7 WHERE key = 'epoch'").run();
    try {
      await writeAbandon(db, note('a-5-now'), 7);
      await writeAbandon(db, note('a-5-old'), 6); // a room from before a reset
      await writeAbandon(db, note('a-5-unknown'), null);
      expect(await abandonCount(db, 'a-5-now', NOW)).toBe(1);
      expect(await abandonCount(db, 'a-5-old', NOW)).toBe(0);
      expect(await abandonCount(db, 'a-5-unknown', NOW)).toBe(1);
    } finally {
      await db.prepare("UPDATE meta SET value = 1 WHERE key = 'epoch'").run();
    }
  });
});

describe('the count of the last 30 days', () => {
  it('counts the account own abandons inside the window, rolling, and no other account', async () => {
    for (const at of [NOW - WINDOW_MS - 1, NOW - WINDOW_MS, NOW - WINDOW_MS + 1, NOW - DAY, NOW])
      await writeAbandon(db, note('c-1', at), null);
    await writeAbandon(db, note('c-other'), null);
    expect(await abandonCount(db, 'c-1', NOW)).toBe(3); // the edge itself is out
    expect(await abandonCount(db, 'c-1', NOW + 1)).toBe(2); // a moment later the oldest has gone
    expect(await abandonCount(db, 'c-1', NOW + DAY)).toBe(2);
    expect(await abandonCount(db, 'nobody', NOW)).toBe(0);
  });

  it('is deleted by the daily clean-up once older than 30 days, and no sooner', async () => {
    await writeAbandon(db, note('d-1', NOW - WINDOW_MS - 1), null);
    await writeAbandon(db, note('d-1', NOW - WINDOW_MS + 1), null);
    await clearOldAbandons(db, NOW);
    expect(await count("SELECT COUNT(*) AS n FROM abandons WHERE account_id = 'd-1'")).toBe(1);
    await clearOldAbandons(db, NOW);
    expect(await count("SELECT COUNT(*) AS n FROM abandons WHERE account_id = 'd-1'")).toBe(1);
  });

  it('is in no other figure: an abandoned game that was recorded before is still left out of every stat', async () => {
    const board = Array.from({ length: 25 }, (_, i) => i + 1);
    const legacy: GameRecord = {
      id: 'legacy-' + crypto.randomUUID(),
      startedAt: null,
      finishedAt: NOW,
      mode: 'link',
      word: 'BINGO',
      fill: 'random',
      reason: 'abandoned',
      winnerSeat: null,
      called: [],
      seats: [
        {
          account: { id: 'l-1', kind: 'full', handle: 'l' } as PlayerAccount,
          name: 'L',
          outcome: 'abandoned',
          board,
        },
        { account: null, name: 'M', outcome: 'abandoned', board },
      ],
    };
    await writeRecord(db, legacy);
    const { playerStats } = await import('./history-db');
    expect((await playerStats(db, 'l-1')).people.played).toBe(0);
    expect(await abandonCount(db, 'l-1', NOW)).toBe(0);
  });
});

describe('the account lifecycle', () => {
  it('merging moves the abandons to the account the guest became, and repeating changes nothing', async () => {
    await writeAbandon(db, note('m-guest'), null);
    await writeAbandon(db, note('m-full'), null);
    await mergeAccount(db, 'm-guest', 'm-full');
    await mergeAccount(db, 'm-guest', 'm-full');
    expect(await abandonCount(db, 'm-guest', NOW)).toBe(0);
    expect(await abandonCount(db, 'm-full', NOW)).toBe(2);
  });

  it('merging into an account that was forgotten leaves no abandons for it', async () => {
    await forgetAccount(db, 'm-gone');
    await writeAbandon(db, note('m-guest2'), null);
    await mergeAccount(db, 'm-guest2', 'm-gone');
    expect(
      await count(
        "SELECT COUNT(*) AS n FROM abandons WHERE account_id LIKE 'gone-%' OR account_id = 'm-guest2'"
      )
    ).toBe(0);
  });

  it('forgetting deletes the abandons of the account and of nobody else, and repeating changes nothing', async () => {
    await writeAbandon(db, note('f-1'), null);
    await writeAbandon(db, note('f-1'), null);
    await writeAbandon(db, note('f-2'), null);
    await forgetAccount(db, 'f-1');
    await forgetAccount(db, 'f-1');
    expect(await abandonCount(db, 'f-1', NOW)).toBe(0);
    expect(await abandonCount(db, 'f-2', NOW)).toBe(1);
  });

  it('exports only the UTC day of the abandons of the last 30 days, newest first', async () => {
    const at = (day: number, ms = 3_000) => day * DAY + ms;
    await writeAbandon(db, note('e-1', at(98, 81_000_000)), null);
    await writeAbandon(db, note('e-1', at(95)), null);
    await writeAbandon(db, note('e-1', at(10)), null); // outside the window
    await writeAbandon(db, note('e-2', at(97)), null);
    expect(await abandonDates(db, 'e-1', NOW)).toEqual(['1970-04-09', '1970-04-06']);
    expect(await abandonDates(db, 'nobody', NOW)).toEqual([]);
  });

  it('does not count an abandon in a game both of whose seats turn out to be one account after a merge', async () => {
    // A guest on two devices: its second device abandons a game against the full account it later merges into.
    await writeAbandon(db, { ...note('s-guest'), opponentId: 's-full' }, null);
    await writeAbandon(db, { ...note('s-full'), opponentId: 's-other' }, null);
    expect(await abandonCount(db, 's-guest', NOW)).toBe(1);
    await mergeAccount(db, 's-guest', 's-full');
    expect(await abandonCount(db, 's-full', NOW)).toBe(1); // only the game against someone else
    expect(await abandonDates(db, 's-full', NOW)).toHaveLength(1);
  });

  it('does not count an abandon written after the merge in a game against oneself, and forgets a forgotten opponent', async () => {
    await mergeAccount(db, 's2-guest', 's2-full');
    await writeAbandon(db, { ...note('s2-guest'), opponentId: 's2-full' }, null);
    expect(await abandonCount(db, 's2-full', NOW)).toBe(0);
    await writeAbandon(db, { ...note('s3-a'), opponentId: 's3-b' }, null);
    await forgetAccount(db, 's3-b');
    expect(await count("SELECT COUNT(*) AS n FROM abandons WHERE opponent_id = 's3-b'")).toBe(0);
    expect(await abandonCount(db, 's3-a', NOW)).toBe(1);
  });
});
