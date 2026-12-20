// Writes a batch of boards to D1 exactly once, and sets aside one that could not be written. All the
// statements of a batch go in one `db.batch`, which D1 runs as one transaction: it is all there or none of it.
// Every statement that changes a total is guarded by "this batch id is not written yet" and by the epoch, and the
// batch id is written last, so a retry after a lost reply finds the id and changes nothing. A failure rolls back.
import { type BoardBatch, type BoardDeal, dayOf, type DealtIn } from './board-batch';
import { epochMatches } from './epoch';

// In the statements below ?1 is the batch id, ?2 the epoch, ?3 the size and ?4 the place, ?5 the guarding game; the rest are numbered afresh in each.
// ?5 is the game the boards come with, or null: with one, a game already written means these boards must not be
// (a resend, or a replay of a record kept before). Its id is never written into the index.
const FRESH = `NOT EXISTS (SELECT 1 FROM board_flushes WHERE id = ?1) AND ${epochMatches(2)} AND (?5 IS NULL OR NOT EXISTS (SELECT 1 FROM games WHERE id = ?5))`;

const COLUMN: Record<DealtIn, string> = { server: 'server_times', browser: 'browser_times' };

/** Totals the whole batch adds to, by name: how many were seen, played, made each way, and where on the line. */
function totalsOf(deals: readonly BoardDeal[]): Map<string, number> {
  const totals = new Map<string, number>();
  const add = (name: string) => totals.set(name, (totals.get(name) ?? 0) + 1);
  for (const deal of deals) {
    add('seen');
    if (deal.played) add('played');
    add('how:' + deal.how);
    if (deal.pattern !== null) add('pattern:' + deal.pattern);
    if (deal.line !== null) add('line:' + deal.line);
  }
  return totals;
}

/** The four statements for one board, in order: its shape and its distinct count while it is still unseen, then the board, then the sighting. */
function dealStatements(
  db: D1Database,
  batch: BoardBatch,
  epoch: number | null,
  unlessGame: string | null,
  deal: BoardDeal,
  seq: number
): D1PreparedStatement[] {
  const column = COLUMN[batch.dealtIn];
  const head = [batch.id, epoch, batch.n, batch.dealtIn, unlessGame];
  // Adds 1 to a total unless a board matching `unseen` has already been seen in this place.
  const unseenTotal = (name: string, unseen: string, value: string) =>
    db
      .prepare(
        `INSERT INTO board_counts (n, dealt_in, name, value)
         SELECT ?3, ?4, '${name}', 1 WHERE ${FRESH} AND NOT EXISTS (SELECT 1 FROM boards WHERE n = ?3 AND ${unseen} AND ${column} > 0)
         ON CONFLICT (n, dealt_in, name) DO UPDATE SET value = value + 1`
      )
      .bind(...head, value);
  return [
    unseenTotal('shapes', 'shape = ?6', deal.shape),
    unseenTotal('distinct', 'rank = ?6', deal.rank),
    db
      .prepare(
        `INSERT INTO boards (n, rank, shape, first_at, server_times, browser_times)
         SELECT ?3, ?6, ?7, ?8, ${batch.dealtIn === 'server' ? '1, 0' : '0, 1'} WHERE ${FRESH}
         ON CONFLICT (n, rank) DO UPDATE SET ${column} = ${column} + 1, first_at = MIN(first_at, excluded.first_at)`
      )
      .bind(...head, deal.rank, deal.shape, deal.at),
    db
      .prepare(
        `INSERT OR IGNORE INTO deals (flush, seq, n, rank, at, dealt_in, how, pattern, played)
         SELECT ?1, ?6, ?3, ?7, ?8, ?4, ?9, ?10, ?11 WHERE ${FRESH}`
      )
      .bind(...head, seq, deal.rank, deal.at, deal.how, deal.pattern, deal.played ? 1 : 0),
  ];
}

/** The statements that write the batch once, to run in one `db.batch`: alone, or with a game's record. */
export function boardBatchStatements(
  db: D1Database,
  batch: BoardBatch,
  epoch: number | null,
  unlessGame: string | null = null
): D1PreparedStatement[] {
  const head = [batch.id, epoch, batch.n, batch.dealtIn, unlessGame];
  const statements = batch.deals.flatMap((deal, seq) =>
    dealStatements(db, batch, epoch, unlessGame, deal, seq)
  );
  for (const [name, value] of totalsOf(batch.deals))
    statements.push(
      db
        .prepare(
          `INSERT INTO board_counts (n, dealt_in, name, value) SELECT ?3, ?4, ?6, ?7 WHERE ${FRESH}
           ON CONFLICT (n, dealt_in, name) DO UPDATE SET value = value + excluded.value`
        )
        .bind(...head, name, value)
    );
  const earliest = batch.deals.reduce((first, deal) => (deal.at < first.at ? deal : first));
  statements.push(
    db
      .prepare(
        `INSERT OR IGNORE INTO board_firsts (n, dealt_in, rank, at) SELECT ?3, ?4, ?6, ?7 WHERE ${FRESH}`
      )
      .bind(...head, earliest.rank, earliest.at),
    db
      .prepare(`INSERT OR IGNORE INTO board_flushes (id, at) SELECT ?1, ?3 WHERE ${FRESH}`)
      .bind(batch.id, epoch, dayOf(batch.at), batch.dealtIn, unlessGame)
  );
  return statements;
}

/** Writes the batch once. Resolves when D1 has it, or when the epoch has moved on and nothing was to be changed. */
export async function writeBoardBatch(
  db: D1Database,
  batch: BoardBatch,
  epoch: number | null
): Promise<void> {
  await db.batch(boardBatchStatements(db, batch, epoch));
}

/** Sets a batch that could not be written aside as one row, to be replayed later with a script. Written once. */
export async function writeDeadBatch(
  db: D1Database,
  batch: BoardBatch,
  epoch: number | null,
  tries: number,
  error: string,
  now: number
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO board_dead (id, at, tries, error, body) SELECT ?1, ?3, ?4, ?5, ?6 WHERE ${epochMatches(2)}`
    )
    .bind(
      batch.id,
      epoch,
      dayOf(now),
      tries,
      error,
      JSON.stringify({ ...batch, at: dayOf(batch.at) })
    )
    .run();
}
