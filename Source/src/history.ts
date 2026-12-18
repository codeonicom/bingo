// Words and requests for the player's pages. The API answers are typed in shared/history.ts.
import type { Known } from './account';
import { isBanned } from './account';
import type {
  GamesFilter,
  GamesPage,
  MeReply,
  Opponent,
  OpponentSummary,
  ProfileReply,
  Reason,
  SeatOutcome,
} from '../shared/history';

/** How an opponent is named. Names are as they were in that game; the callers draw them inside <bdi>. */
export function opponentLabel(o: Opponent): string {
  switch (o.kind) {
    case 'full':
      return o.handle ? `${o.name} @${o.handle}` : (o.name ?? 'Player');
    case 'guest':
      return `${o.name} (guest)`;
    case 'none':
      return o.name ?? 'Player';
    case 'computer':
      return 'Computer';
    case 'deleted':
      return 'Deleted player';
    case 'former_guest':
      return 'Former guest';
  }
}

const ENDED: Record<Reason, string> = {
  win: 'Lines complete',
  draw: 'Both complete',
  forfeit: 'On the clock',
  resign: 'Resigned',
  abandoned: 'Not finished',
};
export const howItEnded = (reason: Reason): string => ENDED[reason];

const OUTCOME: Record<SeatOutcome, string> = {
  win: 'Won',
  loss: 'Lost',
  draw: 'Draw',
  abandoned: 'Abandoned',
};
export const outcomeWord = (outcome: SeatOutcome): string => OUTCOME[outcome];

export const percent = (rate: number | null): string =>
  rate === null ? '–' : Math.round(rate * 100) + '%';

// Each returns null when the answer could not be had: no network, a 503 (no database here), or any failure.
async function get<T>(
  path: string,
  ticket: string | null
): Promise<{ status: number; body: T | null } | null> {
  try {
    const response = await fetch(
      path,
      ticket ? { headers: { Authorization: 'Bearer ' + ticket } } : undefined
    );
    return { status: response.status, body: response.ok ? ((await response.json()) as T) : null };
  } catch {
    return null;
  }
}

export async function fetchMine(ticket: string): Promise<MeReply | null> {
  return (await get<MeReply>('/api/me', ticket))?.body ?? null;
}

/** The address of a page of games: after a cursor, and narrowed by whatever filters are set. */
export function gamesAddress(before: number | null, filter: GamesFilter = {}): string {
  const query = new URLSearchParams();
  if (filter.type) query.set('type', filter.type);
  if (filter.result) query.set('result', filter.result);
  if (filter.vs) query.set('vs', filter.vs);
  if (before !== null) query.set('before', String(before));
  const text = query.toString();
  return '/api/me/games' + (text ? '?' + text : '');
}

export async function fetchGames(
  ticket: string,
  before: number | null,
  filter: GamesFilter = {}
): Promise<GamesPage | null> {
  return (await get<GamesPage>(gamesAddress(before, filter), ticket))?.body ?? null;
}

/** How a person from the opponent list is named: their name, and "(guest)" for a guest. */
export function opponentTitle(o: OpponentSummary): string {
  const name = o.name ?? 'Player';
  return o.kind === 'guest' ? `${name} (guest)` : name;
}

/** How an opponent is named in the opponent menu: the name, and the record against them. */
export function opponentOption(o: OpponentSummary): string {
  return `${opponentTitle(o)} — ${o.wins}W ${o.losses}L`;
}

export async function fetchProfile(
  handle: string,
  ticket: string | null
): Promise<ProfileReply | 'missing' | null> {
  const found = await get<ProfileReply>('/api/players/' + encodeURIComponent(handle), ticket);
  if (!found) return null;
  return found.status === 404 ? 'missing' : found.body;
}

/** Who is signed in, as a value that stays the same when only their ticket renews. The first load of a page of games depends on this, not on the ticket. */
export function whoIsSignedIn(known: Known): string | null {
  return known && !isBanned(known) && known.ticket && known.account ? known.account.id : null;
}
