// The epoch says which generation of data the database holds (the `meta` row 'epoch'). Everything a room writes
// carries the epoch the room was made under, so after a reset (which adds 1) a room from before it still plays,
// but what it writes changes nothing and is not retried. A write with no epoch (null: a game reported by a browser,
// made now, or a room made while the epoch could not be read) is not guarded.

/** The epoch a room saved before epochs existed was made under. */
export const FIRST_EPOCH = 1;

/** Making a room waits this long at most for the database to say what the epoch is. */
export const EPOCH_READ_TIMEOUT_MS = 400;
/** An epoch that was read is used for this long before the database is asked again, so most rooms make no query. */
export const EPOCH_CACHE_MS = 60_000;

/** The SQL condition that holds while the database is still at the epoch bound to parameter ?n (or that one is null). */
export const epochMatches = (n: number): string =>
  `(?${n} IS NULL OR (SELECT value FROM meta WHERE key = 'epoch') = ?${n})`;

/** The epoch a saved room writes under: a room saved before epochs existed has no field (the first); null is unknown. */
export const epochOf = (saved: { epoch?: number | null }): number | null =>
  saved.epoch === undefined ? FIRST_EPOCH : saved.epoch;

let cached: { value: number; at: number } | null = null;

/** Forgets the epoch that was read, for tests. */
export function forgetEpoch(): void {
  cached = null;
}

/**
 * The epoch the database is at now, for a room being made; null when it is not known: there is no database, it
 * did not answer within EPOCH_READ_TIMEOUT_MS, or the read failed. A room must never wait on the database to be
 * made, and one made with no epoch is not guarded, so it never silently loses its writes.
 */
export async function currentEpoch(
  db: D1Database | undefined,
  now = Date.now()
): Promise<number | null> {
  if (!db) return null;
  if (cached && now - cached.at < EPOCH_CACHE_MS) return cached.value;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = db
      .prepare("SELECT value FROM meta WHERE key = 'epoch'")
      .first<{ value: number }>();
    const row = await Promise.race([
      read,
      new Promise<never>((_, reject) => (timer = setTimeout(reject, EPOCH_READ_TIMEOUT_MS))),
    ]);
    if (!row) return null;
    cached = { value: row.value, at: now };
    return row.value;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
