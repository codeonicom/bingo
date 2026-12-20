// The queue of board batches in a room's storage, apart from the queue of game records: each has its own retry
// state, so a batch that cannot be written never delays a record, and the reverse. Kept apart from saved.ts and
// room.ts so it can be tested without Cloudflare.
//
// A batch is tried again after 10 seconds, doubling up to an hour. After MAX_BOARD_TRIES failures the room writes
// it to the `board_dead` table instead and drops it once that is stored; if that keeps failing it is tried hourly
// until the batch is a week old, then dropped with one line in the logs.
import { settleLog } from '../shared/board-log';
import { type BoardBatch, batchesOf } from './board-batch';
import { DAY, retryDelay, type Saved } from './saved';

export const MAX_BOARD_TRIES = 12;
export const BOARD_DROP_AFTER_MS = 7 * DAY;
/** A rematch is refused while this many records or this many board entries wait for the database. */
export const RECORDS_BEHIND = 5;
export const BOARD_ENTRIES_BEHIND = 200;

/** Whether the database is so far behind that a new round would only add to the pile. */
export function databaseBehind(saved: Saved): boolean {
  const entries = (saved.boardBatches ?? []).reduce((sum, batch) => sum + batch.deals.length, 0);
  return (saved.pending?.length ?? 0) >= RECORDS_BEHIND || entries >= BOARD_ENTRIES_BEHIND;
}

/** Keeps batches to be written. With none waiting the back-off starts afresh. */
export function queueBatches(saved: Saved, batches: BoardBatch[]): void {
  if (batches.length === 0) return;
  const queue = (saved.boardBatches ??= []);
  if (queue.length === 0) {
    saved.boardRetryAt = null;
    saved.boardRetries = 0;
  }
  queue.push(...batches);
}

/**
 * The round is over, so its log is settled: the boards go into batches to be written, and the log is emptied. With
 * no database (a preview) nothing is queued, as with a record: a batch nobody can write would keep the room for ever.
 */
export function settleBoards(saved: Saved, now: number, hasDatabase: boolean): void {
  const entries = settleLog(saved.game);
  if (hasDatabase) queueBatches(saved, batchesOf(entries, saved.game.n, now));
}

/** The oldest batch is stored (or set aside); forget it. */
export function batchDone(saved: Saved): void {
  saved.boardBatches = (saved.boardBatches ?? []).slice(1);
  saved.boardRetries = 0;
  saved.boardRetryAt = null;
}

/** Writing the oldest batch failed: try again after the back-off. */
export function batchFailed(saved: Saved, now: number): void {
  saved.boardRetries = (saved.boardRetries ?? 0) + 1;
  saved.boardRetryAt = now + retryDelay(saved.boardRetries);
}

/** True when the oldest batch has failed enough to be set aside in `board_dead` instead of being written. */
export const batchIsDead = (saved: Saved): boolean => (saved.boardRetries ?? 0) >= MAX_BOARD_TRIES;

/** True when even setting it aside has failed for a week: the batch is let go. */
export const batchIsLost = (saved: Saved, now: number): boolean =>
  batchIsDead(saved) && now - saved.boardBatches![0]!.at >= BOARD_DROP_AFTER_MS;
