// Writes a checked game against the computer: its record and its boards in one `db.batch`, which D1 runs as one
// transaction. So a report is either kept whole or not at all, and one sent again changes nothing: the record is
// "unless already there", and the boards are written under the record's own id ('c:' + the report's id), which is
// found already written. Nothing is written for a report that was refused, and so no boards for it either.
import { computerBatch } from './computer-boards';
import type { BoardStep, GameRecord } from './record';
import { boardBatchStatements } from './boards-db';
import { recordStatements } from './records-db';

export async function writeComputerGame(db: D1Database, record: GameRecord): Promise<void> {
  const paths = record.seats.map((seat) => seat.boardPath ?? []) as [BoardStep[], BoardStep[]];
  const boards = computerBatch(record.id, paths, record.finishedAt);
  // Reports are made now, by a browser, so they carry no epoch (see epoch.ts).
  await db.batch([
    ...recordStatements(db, record, null),
    ...boardBatchStatements(db, boards, null),
  ]);
}
