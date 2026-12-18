// What the history routes read from D1. Every value is a bound parameter, and nothing here
// reads more than one player's games (one index) or one page of them.
import type {
  GamesPage,
  HistoryGame,
  Mode,
  Opponent,
  Reason,
  SeatOutcome,
  StatsLine,
} from '../shared/history';
import type { Board } from '../shared/rules';
import { mergeAccount } from './accounts-db';
import { GONE_PREFIX } from './records-db';
import { statsLine } from './stats';
import type { TicketClaims } from './ticket-verify';

export const PAGE_SIZE = 20;

/** Both lines for one player. Reads one small row per game they played, oldest first. */
export async function playerStats(
  db: D1Database,
  accountId: string
): Promise<{ people: StatsLine; computer: StatsLine }> {
  const { results } = await db
    .prepare(
      `SELECT mine.outcome, g.reason, g.calls, g.mode
       FROM game_players mine JOIN games g ON g.id = mine.game_id
       WHERE mine.account_id = ? AND mine.opponent_id IS NOT mine.account_id
       ORDER BY mine.finished_at, g.id`
    )
    .bind(accountId)
    .all<{ outcome: SeatOutcome; reason: Reason; calls: number; mode: Mode }>();
  return {
    people: statsLine(results.filter((row) => row.mode !== 'computer')),
    computer: statsLine(results.filter((row) => row.mode === 'computer')),
  };
}

interface GameRow {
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
  opponent_id: string | null;
  opponent_account_kind: 'guest' | 'full' | null;
  opponent_name: string | null;
  player_handle: string | null;
}

function opponentOf(row: GameRow): Opponent {
  if (row.mode === 'computer') return { kind: 'computer', name: row.opponent_name, handle: null };
  if (row.opponent_id === null) return { kind: 'none', name: row.opponent_name, handle: null };
  if (row.opponent_id.startsWith(GONE_PREFIX))
    return {
      kind: row.opponent_account_kind === 'full' ? 'deleted' : 'former_guest',
      name: null,
      handle: null,
    };
  // As they were in that game: a guest who has since become a full account stays a guest here, with
  // no username and so no link to a profile. Only a full account of that game shows its current username.
  const kind = row.opponent_account_kind ?? 'guest';
  return { kind, name: row.opponent_name, handle: kind === 'full' ? row.player_handle : null };
}

// A game whose two seats ended up with one account (a guest later merged into the full account it played)
// is not a game against anyone: it is left out of stats, profiles and history.

/** One player's games, newest first. `before` is a finish time in milliseconds (exclusive). */
export async function gamesPage(
  db: D1Database,
  accountId: string,
  before: number | null
): Promise<GamesPage> {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.started_at, g.finished_at, g.mode, g.word, g.reason, mine.outcome, g.calls, g.called, mine.board,
              theirs.board AS opponent_board, theirs.account_id AS opponent_id, theirs.account_kind AS opponent_account_kind, theirs.name AS opponent_name,
              p.handle AS player_handle
       FROM game_players mine
       JOIN games g ON g.id = mine.game_id
       LEFT JOIN game_players theirs ON theirs.game_id = mine.game_id AND theirs.seat = 1 - mine.seat
       LEFT JOIN players p ON p.account_id = theirs.account_id
       WHERE mine.account_id = ?1 AND mine.opponent_id IS NOT mine.account_id AND (?2 IS NULL OR mine.finished_at < ?2)
       ORDER BY mine.finished_at DESC, g.id DESC
       LIMIT ?3`
    )
    .bind(accountId, before, PAGE_SIZE + 1)
    .all<GameRow>();

  const games: HistoryGame[] = results.slice(0, PAGE_SIZE).map((row) => ({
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
    opponent: opponentOf(row),
  }));
  return { games, next: results.length > PAGE_SIZE ? games[games.length - 1]!.finishedAt : null };
}

/** The full account that owns a username (any capitals), if any. Guests have no profile. */
export async function findProfile(
  db: D1Database,
  handle: string
): Promise<{ accountId: string; name: string; handle: string } | null> {
  const row = await db
    .prepare(
      "SELECT account_id, name, handle FROM players WHERE kind = 'full' AND handle = ? ORDER BY updated DESC LIMIT 1"
    )
    .bind(handle)
    .first<{ account_id: string; name: string; handle: string }>();
  return row ? { accountId: row.account_id, name: row.name, handle: row.handle } : null;
}

/** The viewer's record against one other player. Abandoned games are left out. */
export async function headToHead(
  db: D1Database,
  viewerId: string,
  otherId: string
): Promise<{ wins: number; losses: number; draws: number }> {
  const { results } = await db
    .prepare(
      "SELECT outcome, COUNT(*) AS n FROM game_players WHERE account_id = ? AND opponent_id = ? AND outcome != 'abandoned' GROUP BY outcome"
    )
    .bind(viewerId, otherId)
    .all<{ outcome: SeatOutcome; n: number }>();
  const count = (outcome: SeatOutcome) => results.find((row) => row.outcome === outcome)?.n ?? 0;
  return { wins: count('win'), losses: count('loss'), draws: count('draw') };
}

/**
 * Notes who is looking: follows a merge the ticket names (cheap when already done), and keeps the
 * player's name and username current so a new username can be found. It heals what the Passport
 * could not deliver. The ticket's issue time orders the details, so an older ticket never puts old ones back. Nothing is written when nothing changed, and a forgotten account is not brought back.
 */
export async function seePlayer(db: D1Database, claims: TicketClaims): Promise<void> {
  if (claims.merged_from) await mergeAccount(db, claims.merged_from, claims.sub);
  await db
    .prepare(
      `INSERT INTO players (account_id, kind, name, handle, updated)
       SELECT ?1, ?2, ?3, ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM merged WHERE from_id = ?1)
       ON CONFLICT(account_id) DO UPDATE SET kind = excluded.kind, name = excluded.name, updated = excluded.updated,
         handle = CASE WHEN excluded.handle IS NULL AND excluded.updated <= players.updated THEN players.handle ELSE excluded.handle END
       WHERE excluded.updated >= players.updated
         AND (players.kind IS NOT excluded.kind OR players.name IS NOT excluded.name OR players.handle IS NOT excluded.handle)`
    )
    .bind(claims.sub, claims.kind, claims.name, claims.handle, claims.iat * 1000)
    .run();
}
