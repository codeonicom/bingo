// The history routes: a player's own stats and games, and public profiles. The player is whoever
// the Passport ticket in `Authorization: Bearer` says; an account id is never read from the address
// or a body. The game's page and these routes are served by the same Worker, so there is no CORS here.
import type { MeReply, ProfileReply, SeatOutcome, TypeFilter } from '../shared/history';
import { abandonCount } from './abandons-db';
import { checkComputerReport, COMPUTER_GAMES_PER_HOUR } from './computer-report';
import {
  findProfile,
  gamesPage,
  headToHead,
  opponentFor,
  opponentsOf,
  playerStats,
  seePlayer,
} from './history-db';
import type { Env } from './index';
import { ticketKeyFor } from './ticket-key';
import { writeComputerGame } from './computer-write';
import { type TicketClaims, verifyTicket } from './ticket-verify';

const MAX_BEARER_LENGTH = 2000;
const MAX_REPORT_BYTES = 8192;
const HOUR_MS = 3_600_000;
const HANDLE = /^[a-z0-9_]{3,20}$/i;

// Replies that depend on a ticket must never be kept by a shared cache.
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function claimsOf(request: Request, env: Env): Promise<TicketClaims | null> {
  const match = request.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i);
  if (!match || match[1]!.length > MAX_BEARER_LENGTH) return null;
  return verifyTicket(match[1], ticketKeyFor(env, request.url), 'bingo', Date.now());
}

// A `before` that is not a positive whole number reads as none.
function beforeOf(url: URL): number | null {
  const text = url.searchParams.get('before');
  if (text === null || !/^[0-9]{1,15}$/.test(text)) return null;
  const value = Number(text);
  return value > 0 ? value : null;
}

const TYPES: readonly string[] = ['people', 'computer'];
const RESULTS: readonly string[] = ['win', 'loss', 'draw'];
const KEY = /^[A-Za-z0-9_-]{1,64}$/;

// A filter that is not one of the known words reads as none.
function wordOf<T extends string>(url: URL, name: string, words: readonly string[]): T | undefined {
  const text = url.searchParams.get(name);
  return text !== null && words.includes(text) ? (text as T) : undefined;
}

/** The body as text, or null when it is over the cap. Counted in bytes as it arrives, so a huge body is never held. */
export async function boundedText(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > max || !request.body) return declared > max ? null : '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

// A game against the computer was played in the player's browser. The ticket decides whose it is.
// Rows are stored under the account an id has moved to (see writeRecord, and writeComputerGame for the one report), so the hour is counted there too.
async function computerGame(request: Request, env: Env, db: D1Database): Promise<Response> {
  const unreadable = () => reply({ error: 'That game report could not be read.' }, 400);
  const text = await boundedText(request, MAX_REPORT_BYTES);
  let input: unknown;
  try {
    input = text === null ? undefined : JSON.parse(text);
  } catch {
    input = undefined;
  }
  if (input === undefined) return unreadable();

  const claims = await claimsOf(request, env);
  if (!claims) return reply({ error: 'Play a game or sign in first.' }, 401);

  const now = Date.now();
  const checked = checkComputerReport(
    input,
    {
      account: { id: claims.sub, kind: claims.kind, handle: claims.handle, iat: claims.iat * 1000 },
      name: claims.name,
    },
    now
  );
  if (typeof checked === 'string') return reply({ error: checked }, 400);

  // A report already kept is answered again without running the write: nothing in it could change.
  const kept = await db
    .prepare('SELECT 1 AS found FROM games WHERE id = ?1')
    .bind(checked.id)
    .first();
  if (kept) return reply({ recorded: true });

  const recent = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM game_players p JOIN games g ON g.id = p.game_id
       WHERE p.account_id = COALESCE((SELECT to_id FROM merged WHERE from_id = ?1), ?1) AND p.finished_at > ?2 AND g.mode = 'computer'`
    )
    .bind(claims.sub, now - HOUR_MS)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= COMPUTER_GAMES_PER_HOUR)
    return reply({ error: 'Too many games reported. Try again later.' }, 429);

  await seePlayer(db, claims);
  await writeComputerGame(db, checked);
  return reply({ recorded: true });
}

async function handle(
  request: Request,
  env: Env,
  db: D1Database,
  url: URL
): Promise<Response | null> {
  const profile = url.pathname.match(/^\/api\/players\/([^/]+)$/);

  if (url.pathname === '/api/me' || url.pathname === '/api/me/games') {
    const claims = await claimsOf(request, env);
    if (!claims) return reply({ error: 'Play a game or sign in first.' }, 401);
    await seePlayer(db, claims);
    if (url.pathname === '/api/me/games') {
      const filter = {
        type: wordOf<TypeFilter>(url, 'type', TYPES),
        result: wordOf<SeatOutcome>(url, 'result', RESULTS),
      };
      const vs = url.searchParams.get('vs');
      if (!vs) return reply(await gamesPage(db, claims.sub, beforeOf(url), filter));
      // A key that is none of this player's opponents matches nothing.
      const opponentId = KEY.test(vs) ? await opponentFor(db, claims.sub, vs) : null;
      if (!opponentId) return reply({ games: [], next: null });
      return reply(await gamesPage(db, claims.sub, beforeOf(url), { ...filter, opponentId }));
    }
    const body: MeReply = {
      player: { name: claims.name, kind: claims.kind, handle: claims.handle },
      ...(await playerStats(db, claims.sub)),
      abandonedLast30Days: await abandonCount(db, claims.sub, Date.now()),
      opponents: await opponentsOf(db, claims.sub),
    };
    return reply(body);
  }

  if (profile) {
    const found = HANDLE.test(profile[1]!) ? await findProfile(db, profile[1]!) : null;
    if (!found) return reply({ error: 'No player by that name.' }, 404);
    const viewer = await claimsOf(request, env);
    const body: ProfileReply = {
      player: { name: found.name, handle: found.handle },
      ...(await playerStats(db, found.accountId)),
      abandonedLast30Days: await abandonCount(db, found.accountId, Date.now()),
      headToHead:
        viewer && viewer.sub !== found.accountId
          ? await headToHead(db, viewer.sub, found.accountId)
          : null,
    };
    return reply(body);
  }

  return null;
}

/** The reply for an address that is one of mine, or null so the next route can try. */
export async function apiRoute(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const reporting = request.method === 'POST' && url.pathname === '/api/games/computer';
  if (
    !reporting &&
    (request.method !== 'GET' || !/^\/api\/(me(\/games)?|players\/[^/]+)$/.test(url.pathname))
  )
    return null;
  if (!env.DB) return reply({ error: 'Game history is not kept on this copy.' }, 503);
  try {
    if (reporting) return await computerGame(request, env, env.DB);
    return await handle(request, env, env.DB, url);
  } catch (error) {
    console.error('history route failed', error instanceof Error ? error.name : 'unknown');
    return reply({ error: 'Game history is not available right now.' }, 503);
  }
}
