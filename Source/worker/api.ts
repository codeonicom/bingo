// The history routes: a player's own stats and games, and public profiles. The player is whoever
// the Passport ticket in `Authorization: Bearer` says; an account id is never read from the address
// or a body. The game's page and these routes are served by the same Worker, so there is no CORS here.
import type { MeReply, ProfileReply } from '../shared/history';
import { findProfile, gamesPage, headToHead, playerStats, seePlayer } from './history-db';
import type { Env } from './index';
import { ticketKeyFor } from './ticket-key';
import { type TicketClaims, verifyTicket } from './ticket-verify';

const MAX_BEARER_LENGTH = 2000;
const HANDLE = /^[a-z0-9_]{3,20}$/i;

// Replies that depend on a ticket must never be kept by a shared cache.
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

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

async function handle(request: Request, env: Env, db: D1Database, url: URL): Promise<Response | null> {
  const profile = url.pathname.match(/^\/api\/players\/([^/]+)$/);

  if (url.pathname === '/api/me' || url.pathname === '/api/me/games') {
    const claims = await claimsOf(request, env);
    if (!claims) return reply({ error: 'Play a game or sign in first.' }, 401);
    await seePlayer(db, claims, Date.now());
    if (url.pathname === '/api/me/games') return reply(await gamesPage(db, claims.sub, beforeOf(url)));
    const body: MeReply = { player: { name: claims.name, kind: claims.kind, handle: claims.handle }, ...(await playerStats(db, claims.sub)) };
    return reply(body);
  }

  if (profile) {
    const found = HANDLE.test(profile[1]!) ? await findProfile(db, profile[1]!) : null;
    if (!found) return reply({ error: 'No player by that name.' }, 404);
    const viewer = await claimsOf(request, env);
    const body: ProfileReply = {
      player: { name: found.name, handle: found.handle },
      ...(await playerStats(db, found.accountId)),
      headToHead: viewer && viewer.sub !== found.accountId ? await headToHead(db, viewer.sub, found.accountId) : null
    };
    return reply(body);
  }

  return null;
}

/** The reply for an address that is one of mine, or null so the next route can try. */
export async function apiRoute(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (request.method !== 'GET' || !/^\/api\/(me(\/games)?|players\/[^/]+)$/.test(url.pathname)) return null;
  if (!env.DB) return reply({ error: 'Game history is not kept on this copy.' }, 503);
  try {
    return await handle(request, env, env.DB, url);
  } catch (error) {
    console.error('history route failed', error instanceof Error ? error.name : 'unknown');
    return reply({ error: 'Game history is not available right now.' }, 503);
  }
}
