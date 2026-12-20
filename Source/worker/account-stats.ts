// What the Passport's account page reads from Bingo: one account's two stats lines and its abandon count.
import type { StatsLine } from '../shared/history';
import { abandonCount } from './abandons-db';
import { playerStats } from './history-db';

/** The reply of `accountStats` on the `Games` entrypoint; the Passport checks it field by field (its worker/account-stats.ts). */
export interface AccountStats {
  people: StatsLine;
  computer: StatsLine;
  /** Games this account abandoned in the last 30 days, counted when asked. */
  abandonedLast30Days: number;
}

/** The lines are exactly what the player's own page shows (`playerStats`): an abandoned game is in neither. */
export async function accountStats(
  db: D1Database,
  accountId: string,
  now: number
): Promise<AccountStats> {
  const [lines, abandonedLast30Days] = await Promise.all([
    playerStats(db, accountId),
    abandonCount(db, accountId, now),
  ]);
  return { people: lines.people, computer: lines.computer, abandonedLast30Days };
}
