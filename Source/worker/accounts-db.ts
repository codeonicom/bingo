// What the CodeOni Passport asks of the game history: an account merged into another,
// forgotten, or exported. The Passport retries until it hears back, so every call here
// can be repeated and the second time changes nothing.
import type { Mode, Reason, SeatOutcome } from '../shared/history';
import type { Board } from '../shared/rules';
import { GONE_PREFIX } from './records-db';

// Where an id goes today: through `merged` if it is there, otherwise itself. In SQL, so a
// merge or deletion that lands between two statements of one batch cannot be missed.
const target = (n: number) =>
  `(CASE WHEN EXISTS (SELECT 1 FROM merged WHERE from_id = ?${n}) THEN (SELECT to_id FROM merged WHERE from_id = ?${n}) ELSE ?${n} END)`;

/** Moves everything of guest `fromId` to `toId` (or wherever `toId` went), and remembers it for games still to be recorded. */
export async function mergeAccount(db: D1Database, fromId: string, toId: string): Promise<void> {
  // Every ticket carries `merged_from` for months, so the common case is "already done": one read, no writes.
  const known = await db
    .prepare(
      'SELECT (SELECT to_id FROM merged WHERE from_id = ?1) AS existing, (SELECT to_id FROM merged WHERE from_id = ?2) AS onward'
    )
    .bind(fromId, toId)
    .first<{ existing: string | null; onward: string | null }>();
  const destination = known?.onward ?? toId;
  if (destination === fromId) return; // into itself, or into an account that was merged into this one
  if (known?.existing === destination) return;

  // Rows that land on a forgotten account lose their name, as they would have been written.
  // Every statement also needs the target to differ from the source: the check above ran before
  // this batch, and a merge the other way round may have landed since.
  const to = target(2);
  const real = `${to} != ?1`;
  await db.batch([
    db
      .prepare(`INSERT OR IGNORE INTO merged (from_id, to_id) SELECT ?1, ${to} WHERE ${real}`)
      .bind(fromId, toId),
    db
      .prepare(
        `UPDATE game_players SET account_id = ${to}, name = CASE WHEN substr(${to}, 1, ?3) = ?4 THEN NULL ELSE name END WHERE account_id = ?1 AND ${real}`
      )
      .bind(fromId, toId, GONE_PREFIX.length, GONE_PREFIX),
    db
      .prepare(`UPDATE game_players SET opponent_id = ${to} WHERE opponent_id = ?1 AND ${real}`)
      .bind(fromId, toId),
    db.prepare(`UPDATE merged SET to_id = ${to} WHERE to_id = ?1 AND ${real}`).bind(fromId, toId),
    db.prepare(`DELETE FROM players WHERE account_id = ?1 AND ${real}`).bind(fromId, toId),
    // The abandons move with the account. One that lands on a forgotten account is let go: it has no count.
    db
      .prepare(`UPDATE abandons SET account_id = ${to} WHERE account_id = ?1 AND ${real}`)
      .bind(fromId, toId),
    db
      .prepare(`UPDATE abandons SET opponent_id = ${to} WHERE opponent_id = ?1 AND ${real}`)
      .bind(fromId, toId),
    db
      .prepare(`DELETE FROM abandons WHERE account_id = ${to} AND substr(${to}, 1, ?3) = ?4`)
      .bind(fromId, toId, GONE_PREFIX.length, GONE_PREFIX),
  ]);
}

/**
 * Replaces an account everywhere by one id that belongs to nobody. The same id is kept on a
 * repeat (and when two calls race), so a person is never counted as two.
 */
export async function forgetAccount(db: D1Database, id: string): Promise<void> {
  const gone = '(SELECT to_id FROM merged WHERE from_id = ?1)';
  await db.batch([
    db
      .prepare(
        `INSERT OR REPLACE INTO merged (from_id, to_id) VALUES (?1, COALESCE((SELECT to_id FROM merged WHERE from_id = ?1 AND substr(to_id, 1, ?2) = ?3), ?3 || ?4))`
      )
      .bind(id, GONE_PREFIX.length, GONE_PREFIX, crypto.randomUUID()),
    db
      .prepare(`UPDATE game_players SET account_id = ${gone}, name = NULL WHERE account_id = ?1`)
      .bind(id),
    db.prepare(`UPDATE game_players SET opponent_id = ${gone} WHERE opponent_id = ?1`).bind(id),
    db.prepare(`UPDATE merged SET to_id = ${gone} WHERE to_id = ?1 AND from_id != ?1`).bind(id),
    db.prepare('DELETE FROM players WHERE account_id = ?1').bind(id),
    db.prepare('DELETE FROM abandons WHERE account_id = ?1').bind(id),
    db.prepare(`UPDATE abandons SET opponent_id = ${gone} WHERE opponent_id = ?1`).bind(id),
  ]);
}

export interface ExportedGame {
  id: string;
  startedAt: number | null;
  finishedAt: number;
  mode: Mode;
  word: string;
  reason: Reason;
  outcome: SeatOutcome;
  calls: number;
  called: number[];
  board: Board | null;
  opponentBoard: Board | null;
  // Only what kind of opponent: nothing that names or identifies them.
  opponent: 'computer' | 'player';
  // What a replay needs, all null for a game recorded before it was kept. `seat` is the account's own seat, which
  // `firstSeat` and each move's seat are read against. Of the opponent's play only the calls and their timing are here.
  seat: number;
  rules: number | null;
  starts: string | null;
  turnSeconds: number | null;
  firstSeat: number | null;
  /** One [seat, ran_ms, flags] per call, in the order of `called`. */
  moves: [number, number, number][] | null;
  engine: string | null;
  dealtIn: string | null;
  // How the account's own board was made, and every board it went through that round, each as [rank, how, pattern].
  boardHow: string | null;
  boardPattern: string | null;
  boardPath: [string, string, string | null][] | null;
  edited: number | null;
}

interface ExportRow {
  id: string;
  started_at: number | null;
  finished_at: number;
  mode: Mode;
  word: string;
  reason: Reason;
  outcome: SeatOutcome;
  calls: number;
  called: string;
  board: string | null;
  opponent_board: string | null;
  seat: number;
  rules: number | null;
  starts: string | null;
  turn_seconds: number | null;
  first_seat: number | null;
  moves: string | null;
  engine: string | null;
  dealt_in: string | null;
  board_how: string | null;
  board_pattern: string | null;
  board_path: string | null;
  edited: number | null;
}

/** An account's own games, newest first. */
export async function exportGames(db: D1Database, accountId: string): Promise<ExportedGame[]> {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.started_at, g.finished_at, g.mode, g.word, g.reason, mine.outcome, g.calls, g.called, mine.board, theirs.board AS opponent_board,
              mine.seat, g.rules, g.starts, g.turn_seconds, g.first_seat, g.moves, g.engine, g.dealt_in,
              mine.board_how, mine.board_pattern, mine.board_path, mine.edited
       FROM game_players mine
       JOIN games g ON g.id = mine.game_id
       LEFT JOIN game_players theirs ON theirs.game_id = mine.game_id AND theirs.seat = 1 - mine.seat
       WHERE mine.account_id = ?
       ORDER BY mine.finished_at DESC, g.id DESC`
    )
    .bind(accountId)
    .all<ExportRow>();
  return results.map((row) => ({
    id: row.id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    mode: row.mode,
    word: row.word,
    reason: row.reason,
    outcome: row.outcome,
    calls: row.calls,
    called: JSON.parse(row.called) as number[],
    board: row.board ? (JSON.parse(row.board) as Board) : null,
    opponentBoard: row.opponent_board ? (JSON.parse(row.opponent_board) as Board) : null,
    opponent: row.mode === 'computer' ? 'computer' : 'player',
    seat: row.seat,
    rules: row.rules,
    starts: row.starts,
    turnSeconds: row.turn_seconds,
    firstSeat: row.first_seat,
    moves: row.moves ? (JSON.parse(row.moves) as ExportedGame['moves']) : null,
    engine: row.engine,
    dealtIn: row.dealt_in,
    boardHow: row.board_how,
    boardPattern: row.board_pattern,
    boardPath: row.board_path ? (JSON.parse(row.board_path) as ExportedGame['boardPath']) : null,
    edited: row.edited,
  }));
}
