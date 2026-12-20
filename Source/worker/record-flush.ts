// Writes a room's waiting game records and abandoned games to the database, oldest first, each taken off the list only
// once the database has it. They share one retry state: a failure stops the run, is remembered by the caller's
// state, and the alarm tries again later, so a slow or absent database never touches a game.
import { abandonWritten } from './abandon-queue';
import { writeAbandon } from './abandons-db';
import { epochOf } from './epoch';
import { withTimeout } from './board-flush';
import { writeRecord } from './records-db';
import { recordFailed, recordWritten, type Saved } from './saved';

/**
 * `forced` is for the live test's forced database failure, which only a local copy ever sets: the next write fails
 * before it is made, or after (a reply that was lost). It applies to whichever write is tried first.
 */
export async function writeWaiting(
  db: D1Database | undefined,
  saved: Saved,
  now: () => number,
  takeForced: () => Promise<'before' | 'after' | undefined>
): Promise<void> {
  const epoch = epochOf(saved);
  const step = async (write: (db: D1Database) => Promise<void>, done: () => void) => {
    try {
      const forced = await takeForced();
      if (forced === 'before') throw new Error('forced failure');
      if (!db) throw new Error('no database');
      await withTimeout(write(db));
      if (forced === 'after') throw new Error('forced failure');
      done();
      return true;
    } catch (error) {
      recordFailed(saved, now());
      console.error('game record not written:', error instanceof Error ? error.name : 'unknown');
      return false;
    }
  };
  while (saved.pending?.length) {
    const record = saved.pending[0]!;
    // A game called off is not a game: one queued by a room before this was so is let go, not written.
    if (record.reason === 'abandoned') {
      recordWritten(saved, record.id);
      continue;
    }
    if (
      !(await step(
        (d) => writeRecord(d, record, epoch),
        () => recordWritten(saved, record.id)
      ))
    )
      return;
  }
  while (saved.abandons?.length) {
    const note = saved.abandons[0]!;
    if (
      !(await step(
        (d) => writeAbandon(d, note, epoch),
        () => abandonWritten(saved, note.gameId)
      ))
    )
      return;
  }
}
