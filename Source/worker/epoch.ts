// The epoch says which generation of data the database holds (the `meta` row 'epoch'). Everything a room writes
// carries the epoch the room was made under, so after a reset (which adds 1) a room from before it still plays,
// but what it writes changes nothing and is not retried. A write with no epoch (a game reported by a browser,
// made now) is not guarded.

/** The epoch a room saved before epochs existed was made under. */
export const FIRST_EPOCH = 1;

/** The SQL condition that holds while the database is still at the epoch bound to parameter ?n. */
export const epochMatches = (n: number): string =>
  `(?${n} IS NULL OR (SELECT value FROM meta WHERE key = 'epoch') = ?${n})`;

/**
 * The epoch the database is at now, for a room being made. When it cannot be read (the database is down, or
 * the migration is not applied) the first one is used: a room must never wait on the database to be made.
 */
export async function currentEpoch(db: D1Database | undefined): Promise<number> {
  if (!db) return FIRST_EPOCH;
  try {
    const row = await db
      .prepare("SELECT value FROM meta WHERE key = 'epoch'")
      .first<{ value: number }>();
    return row?.value ?? FIRST_EPOCH;
  } catch {
    return FIRST_EPOCH;
  }
}
