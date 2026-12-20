// The abandon rows: one per abandoned game, for the one account charged, so a player's last 30 days can be counted.
// Written once ("unless already there", like a record), guarded by the epoch, and read as a count at read time.
import { epochMatches } from './epoch';
import { GONE_PREFIX } from './records-db';

export const WINDOW_MS = 30 * 86_400_000;
const DAY_MS = 86_400_000;

/** One abandoned game, to be written: who is charged, and when. */
export interface AbandonNote {
  gameId: string;
  accountId: string;
  /** The other seat's account, when it has one; a game against oneself (after a merge) is not counted. Missing on a note queued before this was kept. */
  opponentId?: string | null;
  at: number;
}

/**
 * Writes the row once. The account is the one an id has moved to, worked out in SQL as a record's is, so a merge landing
 * between queueing and writing cannot slip through; an account that was forgotten has no count, so no row is written.
 * Under an old epoch (after a reset) it changes nothing and does not fail, so it is not retried.
 */
export async function writeAbandon(
  db: D1Database,
  note: AbandonNote,
  epoch: number | null
): Promise<void> {
  const mapped = (n: number) =>
    `CASE WHEN EXISTS (SELECT 1 FROM merged WHERE from_id = ?${n}) THEN (SELECT to_id FROM merged WHERE from_id = ?${n}) ELSE ?${n} END`;
  const account = mapped(2);
  await db
    .prepare(
      `INSERT OR IGNORE INTO abandons (game_id, account_id, opponent_id, at)
       SELECT ?1, ${account}, ${mapped(7)}, ?3 WHERE substr(${account}, 1, ?5) != ?6 AND ${epochMatches(4)}`
    )
    .bind(
      note.gameId,
      note.accountId,
      note.at,
      epoch,
      GONE_PREFIX.length,
      GONE_PREFIX,
      note.opponentId ?? null
    )
    .run();
}

/** How many games the account abandoned in the 30 days up to `now`: an index range of a handful of rows. */
export async function abandonCount(
  db: D1Database,
  accountId: string,
  now: number
): Promise<number> {
  const row = await db
    .prepare(
      'SELECT COUNT(*) AS n FROM abandons WHERE account_id = ? AND at > ? AND opponent_id IS NOT account_id'
    )
    .bind(accountId, now - WINDOW_MS)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** The UTC dates (YYYY-MM-DD) of the account's own abandons in the last 30 days, for its data download. Nothing else about them is kept or sent. */
export async function abandonDates(
  db: D1Database,
  accountId: string,
  now: number
): Promise<string[]> {
  const { results } = await db
    .prepare(
      'SELECT at FROM abandons WHERE account_id = ? AND at > ? AND opponent_id IS NOT account_id ORDER BY at DESC'
    )
    .bind(accountId, now - WINDOW_MS)
    .all<{ at: number }>();
  return results.map((row) =>
    new Date(Math.floor(row.at / DAY_MS) * DAY_MS).toISOString().slice(0, 10)
  );
}

/** Deletes the rows older than 30 days. The count filters by date anyway, so a run that is missed changes no number. */
export async function clearOldAbandons(db: D1Database, now: number): Promise<void> {
  await db
    .prepare('DELETE FROM abandons WHERE at <= ?')
    .bind(now - WINDOW_MS)
    .run();
}
