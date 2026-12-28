// What the history routes read from D1. Every value is a bound parameter, and nothing here
// reads more than one player's games (one index) or one page of them.
import type {
  GamesFilter,
  GamesPage,
  HistoryGame,
  Mode,
  Opponent,
  OpponentSummary,
  Reason,
  SeatOutcome,
  StatsLine,
} from '../shared/history';
import type { Seat } from '../shared/game';
import type { Board } from '../shared/rules';
import type { MoveEntry } from '../shared/turn-timing';
import { mergeAccount } from './accounts-db';
import { GONE_PREFIX } from './records-db';
import { statsLine } from './stats';
import type { TicketClaims } from './ticket-verify';

export const PAGE_SIZE = 20;
const MAX_OPPONENTS = 50;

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
  moves: string | null;
  seat: Seat;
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

/** What stands in for an opponent's account id in replies and addresses: it is the same for a pair every time, and tells nothing of the id. */
export async function opponentKey(viewerId: string, opponentId: string): Promise<string> {
  const bytes = new TextEncoder().encode(viewerId + ':' + opponentId);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return btoa(String.fromCharCode(...hash.slice(0, 12)))
    .replaceAll('+', '-')
    .replaceAll('/', '_');
}

/** The people the viewer has played that have a real account (not the computer, nobody, or someone forgotten). */
async function opponentIds(db: D1Database, accountId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT opponent_id FROM game_players
       WHERE account_id = ? AND opponent_id IS NOT NULL AND opponent_id != account_id AND outcome != 'abandoned'`
    )
    .bind(accountId)
    .all<{ opponent_id: string }>();
  return results.map((row) => row.opponent_id).filter((id) => !id.startsWith(GONE_PREFIX));
}

/** The account id a `vs` key stands for among the viewer's opponents, or null when it is none of them. */
export async function opponentFor(
  db: D1Database,
  accountId: string,
  key: string
): Promise<string | null> {
  for (const id of await opponentIds(db, accountId))
    if ((await opponentKey(accountId, id)) === key) return id;
  return null;
}

/**
 * The people the viewer has played, most played first, with their record against each. A game recorded as abandoned (before abandons were kept apart) is not a game against anyone.
 * It reads one small row per game the player has played (the same cost as playerStats), and sums them here.
 */
export async function opponentsOf(db: D1Database, accountId: string): Promise<OpponentSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT mine.opponent_id, mine.outcome, mine.finished_at, theirs.name, theirs.account_kind, p.handle
       FROM game_players mine
       LEFT JOIN game_players theirs ON theirs.game_id = mine.game_id AND theirs.seat = 1 - mine.seat
       LEFT JOIN players p ON p.account_id = theirs.account_id
       WHERE mine.account_id = ? AND mine.opponent_id IS NOT NULL AND mine.opponent_id != mine.account_id AND mine.outcome != 'abandoned'
       ORDER BY mine.finished_at DESC, mine.game_id DESC`
    )
    .bind(accountId)
    .all<{
      opponent_id: string;
      outcome: SeatOutcome;
      finished_at: number;
      name: string | null;
      account_kind: 'guest' | 'full' | null;
      handle: string | null;
    }>();
  // Newest first, so the first game seen for a person says how they are shown.
  const found = new Map<string, Omit<OpponentSummary, 'key'>>();
  for (const row of results) {
    if (row.opponent_id.startsWith(GONE_PREFIX)) continue;
    let line = found.get(row.opponent_id);
    if (!line) {
      const kind = row.account_kind ?? 'guest';
      line = {
        name: row.name,
        kind,
        handle: kind === 'full' ? row.handle : null,
        played: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        lastPlayed: row.finished_at,
      };
      found.set(row.opponent_id, line);
    }
    line.played++;
    if (row.outcome === 'win') line.wins++;
    else if (row.outcome === 'loss') line.losses++;
    else if (row.outcome === 'draw') line.draws++;
  }
  const top = [...found.entries()]
    .sort((a, b) => b[1].played - a[1].played || b[1].lastPlayed - a[1].lastPlayed)
    .slice(0, MAX_OPPONENTS);
  return Promise.all(
    top.map(async ([id, line]) => ({ key: await opponentKey(accountId, id), ...line }))
  );
}

/** One player's games, newest first. `before` is a finish time in milliseconds (exclusive). `opponentId` is already resolved from a `vs` key. */
export async function gamesPage(
  db: D1Database,
  accountId: string,
  before: number | null,
  filter: Omit<GamesFilter, 'vs'> & { opponentId?: string } = {}
): Promise<GamesPage> {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.started_at, g.finished_at, g.mode, g.word, g.reason, mine.outcome, g.calls, g.called, g.moves, mine.seat, mine.board,
              theirs.board AS opponent_board, theirs.account_id AS opponent_id, theirs.account_kind AS opponent_account_kind, theirs.name AS opponent_name,
              p.handle AS player_handle
       FROM game_players mine
       JOIN games g ON g.id = mine.game_id
       LEFT JOIN game_players theirs ON theirs.game_id = mine.game_id AND theirs.seat = 1 - mine.seat
       LEFT JOIN players p ON p.account_id = theirs.account_id
       WHERE mine.account_id = ?1 AND mine.opponent_id IS NOT mine.account_id AND (?2 IS NULL OR mine.finished_at < ?2)
         AND (?4 IS NULL OR (?4 = 'computer') = (g.mode = 'computer'))
         AND (?5 IS NULL OR mine.outcome = ?5)
         AND (?6 IS NULL OR mine.opponent_id = ?6)
       ORDER BY mine.finished_at DESC, g.id DESC
       LIMIT ?3`
    )
    .bind(
      accountId,
      before,
      PAGE_SIZE + 1,
      filter.type ?? null,
      filter.result ?? null,
      filter.opponentId ?? null
    )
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
    calledByMe: row.moves
      ? (JSON.parse(row.moves) as MoveEntry[]).map(([seat]) => seat === row.seat)
      : null,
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
