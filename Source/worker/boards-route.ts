// GET /api/boards?n=5 and GET /api/boards?n=5&rank=DIGITS: the board index, for the dashboard at /boards. Public and
// read-only: no ticket, nothing about any account, game or room, and nothing written. The totals are kept in the
// Worker's cache for a minute, so many viewers cost one read a minute; a lookup reads one board by its key and is
// never cached. A copy with no database answers with an empty index, which the page shows as it would any other.
import { type BoardsReply, emptyReply } from '../shared/boards-reply';
import { rankFromDigits } from '../shared/board-number';
import { boardCount } from '../shared/rank';
import { MAX_SIZE, MIN_SIZE } from '../shared/rules';
import { emptyLookup, readLookup, readReply } from './boards-read';
import type { Env } from './index';

/** How long the totals are kept, in seconds. */
export const SUMMARY_SECONDS = 60;
/** The totals are cached under a fixed address that belongs to no real page. */
const cacheKey = (n: number) => new Request(`https://bingo.invalid/internal/boards-summary/${n}`);

const answer = (body: unknown, status: number, cache: string) =>
  Response.json(body, { status, headers: { 'Cache-Control': cache } });

/** The size asked for: 5 when none is, null when it is not a whole number from 4 to 8. */
function sizeOf(url: URL): number | null {
  const text = url.searchParams.get('n');
  if (text === null) return 5;
  const n = /^[0-9]$/.test(text) ? Number(text) : 0;
  return n >= MIN_SIZE && n <= MAX_SIZE ? n : null;
}

/** Forgets the totals that were kept, for tests. */
export async function forgetSummaries(): Promise<void> {
  for (let n = MIN_SIZE; n <= MAX_SIZE; n++) await caches.default.delete(cacheKey(n));
}

/** The totals for a size: from the cache when they are a minute old at most, otherwise from the database. */
async function summaryOf(db: D1Database | undefined, n: number): Promise<BoardsReply> {
  if (!db) return emptyReply(n);
  const cache = caches.default;
  const kept = await cache.match(cacheKey(n)).catch(() => undefined);
  if (kept) return (await kept.json()) as BoardsReply;
  const reply = await readReply(db, n);
  await cache
    .put(cacheKey(n), answer(reply, 200, `public, max-age=${SUMMARY_SECONDS}`))
    .catch(() => undefined);
  return reply;
}

/** The reply for this address, or null when it is not one of mine. */
export async function boardsRoute(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname !== '/api/boards') return null;
  const n = sizeOf(url);
  if (n === null)
    return answer({ error: 'The size is a whole number from 4 to 8.' }, 400, 'no-store');
  // A lookup is checked first, so a number that is not a board never reaches the database.
  const digits = url.searchParams.get('rank');
  const rank = digits === null ? null : rankFromDigits(digits, n);
  if (digits !== null && rank === null)
    return answer(
      {
        error: `The rank is a whole number from 0 to ${(boardCount(n) - 1n).toString()}.`,
      },
      400,
      'no-store'
    );
  try {
    const reply = await summaryOf(env.DB, n);
    if (rank === null) return answer(reply, 200, `public, max-age=${SUMMARY_SECONDS}`);
    const lookup = env.DB ? await readLookup(env.DB, n, rank) : emptyLookup(n, rank);
    return answer({ ...reply, lookup } satisfies BoardsReply, 200, 'no-store');
  } catch (error) {
    console.error('board index read failed', error instanceof Error ? error.name : 'unknown');
    return answer({ error: 'The board index is not available right now.' }, 503, 'no-store');
  }
}
