// Writes a finished game to D1 exactly once. Every statement is "unless already there":
// a write can commit and still look failed (a dropped reply), so the room retries, and a
// retry must change nothing.
import type { GameRecord } from './record';

// An account that was forgotten is replaced by 'gone-' + a random id; it names nobody.
export const GONE_PREFIX = 'gone-';

// An id as it is today: where `merged` says it went, otherwise itself. Done in SQL so that a
// merge or deletion landing between reading the record and writing it cannot slip through.
const mapped = (n: number) =>
  `CASE WHEN EXISTS (SELECT 1 FROM merged WHERE from_id = ?${n}) THEN (SELECT to_id FROM merged WHERE from_id = ?${n}) ELSE ?${n} END`;

export async function writeRecord(db: D1Database, record: GameRecord): Promise<void> {
  const statements = [
    db
      .prepare(
        'INSERT OR IGNORE INTO games (id, started_at, finished_at, mode, word, fill, reason, winner_seat, calls, called) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        record.id,
        record.startedAt,
        record.finishedAt,
        record.mode,
        record.word,
        record.fill,
        record.reason,
        record.winnerSeat,
        record.called.length,
        JSON.stringify(record.called)
      ),
  ];

  record.seats.forEach((seat, index) => {
    const opponent = record.seats[1 - index]!.account?.id ?? null;
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO game_players (game_id, seat, finished_at, account_id, account_kind, opponent_id, name, outcome, board)
           VALUES (?1, ?2, ?3, ${mapped(4)}, ?5, ${mapped(6)}, CASE WHEN substr(${mapped(4)}, 1, ${GONE_PREFIX.length}) = ?9 THEN NULL ELSE ?7 END, ?8, ?10)`
        )
        .bind(
          record.id,
          index,
          record.finishedAt,
          seat.account?.id ?? null,
          seat.account?.kind ?? null,
          opponent,
          seat.name,
          seat.outcome,
          GONE_PREFIX,
          seat.board ? JSON.stringify(seat.board) : null
        )
    );
  });

  // The name last seen for an account, so a profile can be found by username. An id that
  // was merged or forgotten gets no row: its old name must not overwrite the one it moved to.
  // The details come from a ticket seen when the player joined, which may be older than a rename
  // that has happened since. They are dated by that ticket (`iat`), not by the game, so a newer
  // sighting wins. A record with no ticket time can add a missing row (dated 0, so any ticket
  // improves it) but never changes an existing one.
  for (const seat of record.seats) {
    if (!seat.account) continue;
    statements.push(
      db
        .prepare(
          `INSERT INTO players (account_id, kind, name, handle, updated)
           SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM merged WHERE from_id = ?1)
           ON CONFLICT(account_id) DO UPDATE SET kind = excluded.kind, name = excluded.name, handle = excluded.handle, updated = excluded.updated
           WHERE ?6 AND excluded.updated >= players.updated`
        )
        .bind(
          seat.account.id,
          seat.account.kind,
          seat.name,
          seat.account.handle,
          seat.account.iat ?? 0,
          seat.account.iat === undefined ? 0 : 1
        )
    );
  }

  await db.batch(statements);
}
