// The abandoned games waiting for the database, in a room's storage next to the game records and on the same retry
// state (see saved.ts). Kept apart from saved.ts and room.ts so it can be tested without Cloudflare.
import { settleBackoff, type Saved, waiting } from './saved';

/**
 * Keeps the abandon of the round that has just ended, if it was one and someone is charged who has an account.
 * Called once as the round ends, like keepRecord. A game called off with nobody charged (it never started, or who
 * stopped responding cannot be told) keeps nothing; neither does a player with no account, who has no count. With no
 * database (a preview) nothing is kept, so nothing waits for ever. At most one note per game, however often it is offered.
 */
export function keepAbandon(saved: Saved, now: number, hasDatabase: boolean): void {
  const { game } = saved;
  if (!hasDatabase || game.phase !== 'finished' || game.result?.reason !== 'abandoned') return;
  const by = game.result.by;
  const accountId = by === 0 || by === 1 ? game.players[by]?.account?.id : undefined;
  if (!accountId) return;
  const gameId = saved.uid + ':' + game.round;
  const queue = (saved.abandons ??= []);
  if (queue.some((note) => note.gameId === gameId)) return;
  if (!waiting(saved)) {
    saved.retryAt = null;
    saved.retries = 0;
  }
  const opponentId = game.players[by === 0 ? 1 : 0]?.account?.id ?? null;
  queue.push({ gameId, accountId, opponentId, at: now });
}

/** The database has the abandon; forget it. */
export function abandonWritten(saved: Saved, gameId: string): void {
  saved.abandons = (saved.abandons ?? []).filter((note) => note.gameId !== gameId);
  settleBackoff(saved);
}
