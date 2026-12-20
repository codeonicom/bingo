// When a rematch, a jumble or a pattern is refused before the game's own rules are asked. Kept apart from room.ts.
import { databaseBehind } from './board-queue';
import type { Saved } from './saved';

/**
 * A message to show when a rematch is refused: while the database is behind, and when one network address has
 * asked more than the limit across all its rooms. Null lets it through. A limit that cannot be asked about, or a
 * socket with no address (a local copy), lets it through too.
 */
export async function refuseRematch(
  saved: Saved,
  address: string | undefined,
  limiter: RateLimit | undefined
): Promise<string | null> {
  if (databaseBehind(saved)) return 'The last games are still being saved. Try again in a moment.';
  return refuseAction(address, limiter);
}

/**
 * A message to show when one network address has asked for more rematches, jumbles and patterns than the limit
 * across all its rooms. Null lets it through, as does a limit that cannot be asked about, or a socket with no address.
 */
export async function refuseAction(
  address: string | undefined,
  limiter: RateLimit | undefined
): Promise<string | null> {
  if (address && limiter) {
    const allowed = await limiter.limit({ key: address }).catch(() => null);
    if (allowed && !allowed.success) return 'Too many requests. Try again in a moment.';
  }
  return null;
}
