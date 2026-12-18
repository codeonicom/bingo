// What the app knows about who is playing, learned by asking the CodeOni Passport.
//
// The browser asks passport.codeoni.com for a short-lived signed ticket and hands it to the game's
// room when joining. Everything here is best effort: with no CodeOni Passport, or one that cannot
// be reached, the game goes ahead and simply is not recorded. A ticket is kept in memory only,
// never in storage, the address or a log.

import { NAME_MAX_LENGTH } from '../shared/game';
import type { ClientMessage } from '../shared/messages';
import { LIVE_HOST } from '../shared/site';

export interface TicketAccount {
  id: string;
  kind: 'guest' | 'full';
  name: string;
  handle: string | null;
}

export interface TicketReply {
  ticket: string | null;
  expires: number | null;
  account: TicketAccount | null;
}

/** The CodeOni Passport said this account may not play. Its own case, not "could not reach it". */
export interface BannedReply {
  banned: true;
}

/** What a lookup found: a reply, a ban, or null for "no service here / could not be reached". */
export type Known = TicketReply | BannedReply | null;

export function isBanned(known: Known): known is BannedReply {
  return known !== null && 'banned' in known;
}

/** The signed-in account behind a reply, if it is a full one. */
export function fullAccount(known: Known): TicketAccount | null {
  return known && !isBanned(known) && known.account?.kind === 'full' ? known.account : null;
}

/**
 * What the app believes after a lookup. "Could not reach accounts just now" (null) must never
 * erase an account the app already knew; only a real reply, a "no one" included, or a ban does.
 */
export function nextKnown(previous: Known, incoming: Known): Known {
  return incoming === null ? previous : incoming;
}

/**
 * Which notice a game shows. None when no recording is expected (a game against the computer). A game is unrecorded when the player's own seat holds no account,
 * whatever the latest lookup said. None where no CodeOni Passport exists (a preview).
 */
export function noticeKind(
  room: { expected: boolean; seatAccount: object | null; banned: boolean },
  accounts: string | null
): 'none' | 'unreached' | 'banned' {
  if (!room.expected || room.seatAccount !== null || accounts === null) return 'none';
  return room.banned ? 'banned' : 'unreached';
}

/** The join message: the ticket goes along only when there is one (not when unreachable, nobody, or banned). */
export function joinMessage(name: string, secret: string, reply: Known): ClientMessage {
  const ticket = reply && !isBanned(reply) ? reply.ticket : null;
  return { type: 'join', name, secret, ...(ticket ? { ticket } : {}) };
}

const AUDIENCE = 'bingo';
const FAILURE_MEMORY = 30_000;
const TIMEOUT = 4_000;
const SPARE = 60_000;

// The game page and the accounts address must share a host name, or the browser does not send the cookie.
export function accountsAddress(host: string): string | null {
  if (host === LIVE_HOST) return 'https://passport.codeoni.com';
  if (host === 'localhost') return 'http://localhost:8789';
  if (host === '127.0.0.1') return 'http://127.0.0.1:8789';
  return null;
}

/** A ticket is reused until a minute before it runs out. */
export function ticketStillGood(reply: TicketReply | null, now: number): boolean {
  return (
    reply !== null && reply.ticket !== null && reply.expires !== null && reply.expires - SPARE > now
  );
}

export function accountLink(
  accounts: string,
  page: 'sign-in' | 'account' | 'sign-out',
  returnTo: string
): string {
  return `${accounts}/${page}?return=${encodeURIComponent(returnTo)}`;
}

interface Deps {
  fetch: typeof fetch;
  /** The accounts address, or null for "none here". */
  address: string | null;
  now: () => number;
  timeoutMs: number;
}

function liveDeps(): Deps {
  return {
    fetch: (...args) => fetch(...args),
    address: typeof location === 'undefined' ? null : accountsAddress(location.hostname),
    now: Date.now,
    timeoutMs: TIMEOUT,
  };
}

let cache: { known: Known; at: number } | null = null;
let inFlight: Promise<unknown> | null = null;
const listeners = new Set<(known: Known) => void>();

/** For tests. */
export function forgetTickets(): void {
  cache = null;
  inFlight = null;
}

/** The name the CodeOni Passport will give a guest for what was typed (it trims, caps the length, defaults to Player). */
const cleanName = (name: string) => name.trim().slice(0, NAME_MAX_LENGTH) || 'Player';

function reusable(create: boolean, name: string | undefined, now: number): Known | undefined {
  if (!cache) return undefined;
  const { known, at } = cache;
  // A failure or a ban is remembered briefly, so a broken service is not asked again on every attempt.
  if (known === null || isBanned(known)) return now - at < FAILURE_MEMORY ? known : undefined;
  if (known.ticket === null) return create ? undefined : known;
  if (!ticketStillGood(known, now)) return undefined;
  // A guest takes the name of its latest game, so a new name needs a new ask.
  if (
    known.account?.kind === 'guest' &&
    name !== undefined &&
    known.account.name !== cleanName(name)
  )
    return undefined;
  return known;
}

async function ask(
  create: boolean,
  name: string | undefined,
  deps: Deps & { address: string }
): Promise<Known> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
  try {
    const response = await deps.fetch(deps.address + '/api/ticket', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aud: AUDIENCE, create, name }),
      signal: controller.signal,
    });
    if (response.status === 403) return { banned: true };
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<TicketReply> | null;
    if (!body || typeof body !== 'object') return null;
    const { ticket, expires, account } = body;
    if (ticket !== null && typeof ticket !== 'string') return null;
    if (expires !== null && typeof expires !== 'number') return null;
    if (
      account !== null &&
      (typeof account !== 'object' ||
        typeof account.name !== 'string' ||
        (account.kind !== 'guest' && account.kind !== 'full'))
    )
      return null;
    return {
      ticket,
      expires,
      account: account && {
        id: account.id,
        kind: account.kind,
        name: account.name,
        handle: account.handle ?? null,
      },
    };
  } catch {
    // Unreachable, blocked, timed out or not JSON: the game goes ahead unrecorded.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks who this browser is. With `create`, a guest is made if there is no one yet (a game is
 * starting); without it, only looks. Null means no CodeOni Passport here or it could not be reached.
 */
export async function getTicket(
  create: boolean,
  name?: string,
  overrides: Partial<Deps> = {}
): Promise<Known> {
  const deps = { ...liveDeps(), ...overrides };
  // One question at a time: two callers at once must not make two guests.
  while (inFlight) await inFlight.catch(() => undefined);

  let known: Known;
  const cached = reusable(create, name, deps.now());
  if (cached !== undefined) {
    known = cached;
  } else if (deps.address === null) {
    known = null;
  } else {
    const pending = ask(create, name, { ...deps, address: deps.address });
    inFlight = pending;
    try {
      known = await pending;
    } finally {
      inFlight = null;
    }
    cache = { known, at: deps.now() };
  }
  for (const listener of listeners) listener(known);
  return known;
}

/** Told after every lookup, so the header updates when a game makes a guest. Returns a way to stop. */
export function onAccountChange(listener: (known: Known) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
