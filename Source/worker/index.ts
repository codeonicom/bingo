// The server. It runs on Cloudflare as a Worker and answers the addresses below;
// every other address is a file of the app, which Cloudflare serves itself
// (see "assets" in wrangler.jsonc). Every route under /api first checks the Origin, so only
// the game's own page (or a local one while developing) can use them.
//
//   GET  /r/CODE                    the app's page with an invite's title and picture, for link previews (preview.ts)
//   POST /api/rooms                 makes a room and replies with its code (30 a minute from one network address)
//   GET  /api/rooms/CODE/socket     opens the live connection to that room
//   GET  /api/boards?n=5[&rank=N]   the board index for the dashboard, and one board's number looked up (boards-route.ts)
//   GET  /api/me                    the signed-in player's stats (api.ts)
//   GET  /api/me/games?before=MS    their games, newest first, 20 at a time
//   GET  /api/players/HANDLE        a full account's public profile
//   POST /api/games/computer        a finished game against the computer, to be counted (api.ts)
//   POST /api/rooms/CODE/status     how a game stands, for a browser that holds a seat in it
//   POST /api/rooms/CODE/peek       whether a browser about to join has a seat, and the kind of game
//   POST /api/rooms/CODE/fail-next-record   local copies only: the live test makes a record write fail
//
// Once a day the Worker also runs `scheduled`, which clears the abandons older than 30 days (abandons-db.ts).
//
// A room is a Durable Object (room.ts): one small server per game that both
// players reach by the room's code, wherever they are.
import { CODE_LENGTH, readSettings } from '../shared/game';
import { clearOldAbandons } from './abandons-db';
import { apiRoute, boundedText } from './api';
import { boardsRoute } from './boards-route';
import { currentEpoch } from './epoch';
import { LOCAL_HOSTS, originAllowed } from './origins';
import { invitePage } from './preview';
import type { Room } from './room';

export { Room } from './room';
export { Games } from './passport-calls';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  // The app's files, for the pages the Worker answers first.
  ASSETS: Fetcher;
  TICKET_PUBLIC_KEY?: string;
  // Game records. Previews have no database, so it is optional and nothing is recorded without it.
  DB?: D1Database;
  // Cloudflare's rate limiting, which counts outside our storage. Previews have none, so neither is required.
  /** Rooms made, per network address. */
  ROOM_LIMITER?: RateLimit;
  /** Rematches asked, per network address, across rooms. */
  ACTION_LIMITER?: RateLimit;
}

// Letters and digits that are hard to mix up when read aloud or typed: no i, l, o, 0 or 1.
const CODE_CHARACTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
/** Asking about a room (status or peek) sends a secret and a pair of braces. */
const MAX_ASK_BYTES = 1024;

function randomCode(): string {
  const picks = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(picks, (pick) => CODE_CHARACTERS[pick % CODE_CHARACTERS.length]).join('');
}

function roomFor(env: Env, code: string) {
  return env.ROOMS.get(env.ROOMS.idFromName(code));
}

/** True when this address has made too many rooms lately. No limit bound, no address, or a limit that fails: let it through. */
async function tooManyRooms(request: Request, env: Env): Promise<boolean> {
  const address = request.headers.get('CF-Connecting-IP');
  if (!address || !env.ROOM_LIMITER) return false;
  const allowed = await env.ROOM_LIMITER.limit({ key: address }).catch(() => null);
  return !!allowed && !allowed.success;
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  // The cheap checks come first, so a request that would be refused anyway does not use up the address's limit.
  const settings = readSettings(await request.json().catch(() => null));
  if (!settings)
    return Response.json({ error: 'Those game settings are not valid.' }, { status: 400 });
  if (await tooManyRooms(request, env))
    return Response.json(
      { error: 'You are making rooms too fast. Try again in a minute.' },
      { status: 429, headers: { 'Retry-After': '60' } }
    );

  // The room remembers which generation of data it was made under, so a reset can leave it behind. The read waits
  // a moment at most and is kept for a minute; when it is not known the room is made with none and is not guarded.
  const epoch = await currentEpoch(env.DB);
  // A code that is already in use is refused by its room, so try another.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    if (await roomFor(env, code).create(code, settings, new URL(request.url).origin, epoch))
      return Response.json({ code });
  }
  return Response.json({ error: 'Could not make a room. Please try again.' }, { status: 503 });
}

// status: the one browser that holds a seat is told how its game stands; anyone else gets a 404.
// peek: any browser with the code is told whether it can join. A code with no room is a 404 for both.
async function askRoom(
  request: Request,
  env: Env,
  code: string,
  question: 'status' | 'peek'
): Promise<Response> {
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  const text = await boundedText(request, MAX_ASK_BYTES);
  let body: { secret?: unknown } | null = null;
  try {
    body = text === null ? null : JSON.parse(text);
  } catch {
    // not JSON
  }
  const secret = body?.secret;
  if (typeof secret !== 'string' || secret.length < 16 || secret.length > 200)
    return reply({ error: 'That request could not be read.' }, 400);
  const room = roomFor(env, code);
  const found = question === 'status' ? await room.status(secret) : await room.peek(secret);
  // `gone` tells the app this is an answer about the room, not an address that does not exist.
  const none = { error: 'There is no game for you with that code.', gone: true };
  return found ? reply(found) : reply(none, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    // Every address under /r/ reaches the Worker. It is the app's page; a room code also gets an invite's tags, and never wakes the room.
    if (pathname.startsWith('/r/')) {
      const invite =
        /^\/r\/[a-z0-9]{6}\/?$/i.test(pathname) &&
        (request.method === 'GET' || request.method === 'HEAD');
      const page = await env.ASSETS.fetch(request);
      return invite ? invitePage(page) : page;
    }

    if (
      pathname.startsWith('/api/') &&
      !originAllowed(request.headers.get('Origin'), request.url)
    ) {
      return Response.json(
        { error: 'This address is not allowed to use the game.' },
        { status: 403 }
      );
    }

    const index = await boardsRoute(request, env);
    if (index) return index;

    const history = await apiRoute(request, env);
    if (history) return history;

    if (pathname === '/api/rooms' && request.method === 'POST') return createRoom(request, env);

    const failing = pathname.match(/^\/api\/rooms\/([a-z0-9]{6})\/fail-next-record$/);
    if (failing && request.method === 'POST') {
      if (!LOCAL_HOSTS.has(new URL(request.url).hostname))
        return Response.json({ error: 'Not found.' }, { status: 404 });
      const body = (await request.json().catch(() => null)) as { mode?: unknown } | null;
      if (body?.mode !== 'before' && body?.mode !== 'after')
        return Response.json({ error: 'The mode is before or after.' }, { status: 400 });
      const stored = await roomFor(env, failing[1]).failNextRecord(body.mode);
      return stored
        ? Response.json({ ok: true })
        : Response.json({ error: 'There is no game with that code.' }, { status: 404 });
    }

    const asked = pathname.match(/^\/api\/rooms\/([a-z0-9]{6})\/(status|peek)$/);
    if (asked && request.method === 'POST')
      return askRoom(request, env, asked[1], asked[2] as 'status' | 'peek');

    const socket = pathname.match(/^\/api\/rooms\/([a-z0-9]{6})\/socket$/);
    if (socket && request.method === 'GET') return roomFor(env, socket[1]).fetch(request);

    return Response.json({ error: 'Not found.' }, { status: 404 });
  },

  // Once a day (the cron trigger in wrangler.jsonc): deletes the abandons older than 30 days. The count filters by
  // date anyway, so a run that fails or is missed changes no number.
  async scheduled(_controller, env, ctx): Promise<void> {
    if (env.DB) ctx.waitUntil(clearOldAbandons(env.DB, Date.now()));
  },
} satisfies ExportedHandler<Env>;
