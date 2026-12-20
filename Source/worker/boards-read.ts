// Reads the board index for the dashboard. Only the index tables are read and nothing is written. Every read is a
// fixed number of statements, in one round trip: the totals for a size (a few hundred small rows by primary key, never
// a scan), and for a lookup the one board's row and the count of the rows of its shape (at most 32).
import {
  type BoardLookup,
  type BoardsReply,
  emptyTotals,
  HOWS,
  LINE_PARTS,
  type PlaceTotals,
} from '../shared/boards-reply';
import { boardAt, boardCount, rankKey } from '../shared/rank';
import { shapeOf } from '../shared/shape';

type Totals = Pick<BoardsReply, 'server' | 'browser'>;

/** Puts one running total where it belongs in a place's figures. Names it does not know are left out. */
function put(totals: PlaceTotals, name: string, value: number): void {
  const [kind, detail] = name.split(':', 2);
  if (name === 'seen' || name === 'distinct' || name === 'shapes' || name === 'played')
    totals[name] = value;
  else if (kind === 'how' && HOWS.some((how) => how === detail))
    totals.how[detail as keyof PlaceTotals['how']] = value;
  else if (kind === 'pattern' && detail) totals.patterns[detail] = value;
  else if (kind === 'line' && /^\d{1,2}$/.test(detail ?? '') && Number(detail) < LINE_PARTS)
    totals.line[Number(detail)] = value;
}

/** The running totals and the first board, for a size, kept apart by where the boards were dealt. */
export async function readTotals(db: D1Database, n: number): Promise<Totals> {
  const [counts, firsts] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT dealt_in, name, value FROM board_counts WHERE n = ?1').bind(n),
    db.prepare('SELECT dealt_in, rank, at FROM board_firsts WHERE n = ?1').bind(n),
  ]);
  const totals: Totals = { server: emptyTotals(), browser: emptyTotals() };
  for (const row of counts.results as { dealt_in: string; name: string; value: number }[]) {
    const place = totals[row.dealt_in as keyof Totals];
    if (place) put(place, row.name, row.value);
  }
  for (const row of firsts.results as { dealt_in: string; rank: string; at: number }[]) {
    const place = totals[row.dealt_in as keyof Totals];
    if (place) place.first = { rank: row.rank, at: row.at };
  }
  return totals;
}

/** A day in milliseconds as YYYY-MM-DD, in UTC. */
const dayText = (at: number): string => new Date(at).toISOString().slice(0, 10);

/** What a copy with no database holds about a board: nothing. */
export const emptyLookup = (n: number, rank: bigint): BoardLookup => ({
  rank: rankKey(rank, n)!,
  serverTimes: 0,
  browserTimes: 0,
  firstDay: null,
  shapeSeen: 0,
});

/** What the index holds about one board, which has already been checked to be a board of this size. */
export async function readLookup(db: D1Database, n: number, rank: bigint): Promise<BoardLookup> {
  const board = boardAt(rank, n)!;
  const key = rankKey(rank, n)!;
  const shape = rankKey(shapeOf(board)!, n)!;
  const [found, shared] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        'SELECT server_times, browser_times, first_at FROM boards WHERE n = ?1 AND rank = ?2'
      )
      .bind(n, key),
    db.prepare('SELECT COUNT(*) AS seen FROM boards WHERE n = ?1 AND shape = ?2').bind(n, shape),
  ]);
  const row = found.results[0] as
    { server_times: number; browser_times: number; first_at: number } | undefined;
  return {
    rank: key,
    serverTimes: row?.server_times ?? 0,
    browserTimes: row?.browser_times ?? 0,
    firstDay: row ? dayText(row.first_at) : null,
    shapeSeen: (shared.results[0] as { seen: number }).seen,
  };
}

/** The totals for a size as the reply, from the database. */
export async function readReply(db: D1Database, n: number): Promise<BoardsReply> {
  return { n, possible: boardCount(n).toString(), ...(await readTotals(db, n)) };
}
