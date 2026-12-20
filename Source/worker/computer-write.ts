// Writes a checked game against the computer: its boards and its record in one `db.batch`, which D1 runs as one
// transaction, so a report is kept whole or not at all. The boards go under a random batch id of their own, so
// nothing in the index equals or contains the game's id and no board can be joined to a game. What makes a resend
// change nothing is the order: the boards come first and are written only while no game of this id exists, and the
// record is "unless already there". A resend (even with another log), or a replay of a record kept before, therefore
// writes no boards. Nothing is written for a report that was refused.
import { computerBatch } from './computer-boards';
import type { BoardStep, GameRecord } from './record';
import { boardBatchStatements } from './boards-db';
import { recordStatements } from './records-db';

export async function writeComputerGame(db: D1Database, record: GameRecord): Promise<void> {
  const paths = record.seats.map((seat) => seat.boardPath ?? []) as [BoardStep[], BoardStep[]];
  const boards = computerBatch(crypto.randomUUID(), paths, record.finishedAt);
  // Reports are made now, by a browser, so they carry no epoch (see epoch.ts).
  await db.batch([
    ...boardBatchStatements(db, boards, null, record.id),
    ...recordStatements(db, record, null),
  ]);
}
