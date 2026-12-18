import { afterEach, expect, it, vi } from 'vitest';
import type { Reason } from '../shared/history';
import {
  fetchGames,
  fetchMine,
  fetchProfile,
  howItEnded,
  opponentLabel,
  outcomeWord,
  percent,
  whoIsSignedIn,
} from './history';

afterEach(() => vi.unstubAllGlobals());

it('names every kind of opponent', () => {
  expect(opponentLabel({ kind: 'full', name: 'Ann', handle: 'ann' })).toBe('Ann @ann');
  expect(opponentLabel({ kind: 'full', name: 'Player', handle: null })).toBe('Player');
  expect(opponentLabel({ kind: 'guest', name: 'Bob', handle: null })).toBe('Bob (guest)');
  expect(opponentLabel({ kind: 'none', name: 'Cat', handle: null })).toBe('Cat');
  expect(opponentLabel({ kind: 'computer', name: null, handle: null })).toBe('Computer');
  expect(opponentLabel({ kind: 'deleted', name: null, handle: null })).toBe('Deleted player');
  expect(opponentLabel({ kind: 'former_guest', name: null, handle: null })).toBe('Former guest');
});

it('writes rates as whole percentages', () => {
  expect(percent(0.6)).toBe('60%');
  expect(percent(2 / 3)).toBe('67%');
  expect(percent(null)).toBe('–');
});

it('says how a game ended', () =>
  expect(
    ['win', 'draw', 'forfeit', 'resign', 'abandoned'].map((r) => howItEnded(r as Reason))
  ).toEqual(['Lines complete', 'Both complete', 'On the clock', 'Resigned', 'Not finished']));

it('says what a game came to', () =>
  expect((['win', 'loss', 'draw', 'abandoned'] as const).map(outcomeWord)).toEqual([
    'Won',
    'Lost',
    'Draw',
    'Abandoned',
  ]));

it('sends the ticket as a bearer and asks for the page after a cursor', async () => {
  const seen: [string, RequestInit | undefined][] = [];
  vi.stubGlobal(
    'fetch',
    async (url: string, init?: RequestInit) => (
      seen.push([url, init]),
      Response.json({ games: [], next: null })
    )
  );
  expect(await fetchGames('tkt', 123)).toEqual({ games: [], next: null });
  await fetchGames('tkt', null);
  expect(seen[0]![0]).toBe('/api/me/games?before=123');
  expect(seen[1]![0]).toBe('/api/me/games');
  expect(new Headers(seen[0]![1]!.headers).get('Authorization')).toBe('Bearer tkt');
});

it('answers null when the request could not be made or did not succeed', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ error: 'x' }, { status: 503 }));
  expect(await fetchMine('t')).toBeNull();
  expect(await fetchGames('t', null)).toBeNull();
  expect(await fetchProfile('ann', null)).toBeNull();
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('offline');
  });
  expect(await fetchMine('t')).toBeNull();
  expect(await fetchProfile('ann', 't')).toBeNull();
});

it('tells an unknown handle from a failure, and sends the ticket to a profile only when there is one', async () => {
  const seen: [string, RequestInit | undefined][] = [];
  vi.stubGlobal(
    'fetch',
    async (url: string, init?: RequestInit) => (
      seen.push([url, init]),
      Response.json({ error: 'No player by that name.' }, { status: 404 })
    )
  );
  expect(await fetchProfile('nobody', null)).toBe('missing');
  await fetchProfile('nobody', 'tkt');
  expect(seen[0]![0]).toBe('/api/players/nobody');
  expect(new Headers(seen[0]![1]?.headers).get('Authorization')).toBeNull();
  expect(new Headers(seen[1]![1]!.headers).get('Authorization')).toBe('Bearer tkt');
});

it('keeps the loaded games when a ticket renews, and reloads for another account', () => {
  const known = (id: string, ticket: string) => ({
    ticket,
    expires: 1,
    account: { id, kind: 'full' as const, name: 'Ann', handle: 'ann' },
  });
  expect(whoIsSignedIn(known('a', 'one'))).toBe(whoIsSignedIn(known('a', 'two')));
  expect(whoIsSignedIn(known('a', 'one'))).not.toBe(whoIsSignedIn(known('b', 'one')));
  expect(whoIsSignedIn({ ticket: null, expires: null, account: null })).toBeNull();
  expect(whoIsSignedIn({ banned: true })).toBeNull();
  expect(whoIsSignedIn(null)).toBeNull();
});
