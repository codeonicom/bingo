// Writes the room's waiting board batches to the database, oldest first, one at a time. A failure is remembered
// with a delay, and after enough of them the batch is set aside in `board_dead` (see board-queue.ts). Nothing
// here is ever waited for by a game, a move or a game record.
import { epochOf } from './epoch';
import { batchDone, batchFailed, batchIsDead, batchIsLost, MAX_BOARD_TRIES } from './board-queue';
import { writeBoardBatch, writeDeadBatch } from './boards-db';
import type { Saved } from './saved';

/** A database that does not answer in this long counts as failed; what was being written stays and is tried again. */
export const WRITE_TIMEOUT_MS = 15_000;
/** A board batch is given less: boards are the least urgent write, and must not hold a room up for long. */
export const BOARD_WRITE_TIMEOUT_MS = 5000;
/** One flush writes this many batches at most, oldest first; the rest go on the next, so a backlog after an outage stays within the database's limit of queries per invocation. */
export const BATCHES_PER_FLUSH = 10;

/** Waits for the work, or fails when it takes longer than the time given. */
export async function withTimeout<T>(work: Promise<T>, ms = WRITE_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>(
    (_, reject) => (timer = setTimeout(() => reject(new Error('database too slow')), ms))
  );
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function writeWaitingBoards(db: D1Database, saved: Saved, now: number): Promise<void> {
  const epoch = epochOf(saved);
  for (let written = 0; written < BATCHES_PER_FLUSH && saved.boardBatches?.length; written++) {
    const batch = saved.boardBatches[0]!;
    try {
      await withTimeout(
        batchIsDead(saved)
          ? writeDeadBatch(db, batch, epoch, MAX_BOARD_TRIES, 'not written after 12 tries', now)
          : writeBoardBatch(db, batch, epoch),
        BOARD_WRITE_TIMEOUT_MS
      );
      batchDone(saved);
    } catch (error) {
      if (batchIsLost(saved, now)) {
        console.error('board batch dropped:', batch.id, batch.deals.length, 'boards');
        batchDone(saved);
        continue;
      }
      batchFailed(saved, now);
      console.error('board batch not written:', error instanceof Error ? error.name : 'unknown');
      break;
    }
  }
}
