import { expect, it } from 'vitest';
import wrangler from '../../wrangler.jsonc?raw';
import { addressOf, codeIn, screenFor } from './screens';

it('reads every screen from the address', () => {
  expect(screenFor('/')).toEqual({ kind: 'home' });
  expect(screenFor('/r/ABC234')).toEqual({ kind: 'room', code: 'abc234' });
  expect(screenFor('/solo')).toEqual({ kind: 'solo' });
  expect(screenFor('/me')).toEqual({ kind: 'me' });
  expect(screenFor('/me/')).toEqual({ kind: 'me' });
  expect(screenFor('/u/Ann_1')).toEqual({ kind: 'player', handle: 'ann_1' });
  expect(screenFor('/u/a%20b')).toEqual({ kind: 'home' });
  expect(screenFor('/u/ab')).toEqual({ kind: 'home' });
  expect(screenFor('/u/' + 'a'.repeat(21))).toEqual({ kind: 'home' });
  expect(screenFor('/nowhere')).toEqual({ kind: 'home' });
});

it('reads the board index and one board of it from the address', () => {
  expect(screenFor('/boards')).toEqual({ kind: 'boards', rank: null });
  expect(screenFor('/boards/')).toEqual({ kind: 'boards', rank: null });
  expect(screenFor('/boards/0')).toEqual({ kind: 'boards', rank: '0' });
  expect(screenFor('/boards/0042/')).toEqual({ kind: 'boards', rank: '0042' });
  expect(screenFor('/boards/15%2C511')).toEqual({ kind: 'boards', rank: '15,511' });
  // A number that does not read is still the boards page, which says why.
  expect(screenFor('/boards/abc')).toEqual({ kind: 'boards', rank: 'abc' });
  expect(screenFor('/boards/%E0%A4%A')).toEqual({ kind: 'boards', rank: '%E0%A4%A' });
  expect(screenFor('/boards/1/2')).toEqual({ kind: 'home' });
  expect(screenFor('/boardsx')).toEqual({ kind: 'home' });
  expect(addressOf({ kind: 'boards', rank: null })).toBe('/boards');
  expect(addressOf({ kind: 'boards', rank: '15,511' })).toBe('/boards/15%2C511');
});

it('never mistakes a room code for a page, or a page for a room code', () => {
  // Rooms live only under /r/ and are six characters, so "me" and "u" can be neither.
  expect(screenFor('/r/me')).toEqual({ kind: 'nogame' });
  expect(screenFor('/r/u')).toEqual({ kind: 'nogame' });
  expect(screenFor('/r/abc2345')).toEqual({ kind: 'nogame' });
  expect(screenFor('/r/')).toEqual({ kind: 'nogame' });
  expect(screenFor('/r/mememe')).toEqual({ kind: 'room', code: 'mememe' });
  expect(screenFor('/me/abc234')).toEqual({ kind: 'home' });
  expect(screenFor('/abc234')).toEqual({ kind: 'home' });
  expect(screenFor('/u/abc234')).toEqual({ kind: 'player', handle: 'abc234' });
  expect(screenFor('/r/abc234').kind).toBe('room');
});

it('reads a code typed or pasted into the box for joining', () => {
  expect(codeIn(' HS8KF2 ')).toBe('hs8kf2');
  expect(codeIn('https://bingo.codeoni.com/r/hs8kf2')).toBe('hs8kf2');
  expect(codeIn('bingo.codeoni.com/r/hs8kf2/?from=chat')).toBe('hs8kf2');
  expect(codeIn('https:')).toBeNull();
  expect(codeIn('hs8kf')).toBeNull();
  expect(codeIn('hs8kf23')).toBeNull();
  expect(codeIn('https://bingo.codeoni.com/r/hs8kf23')).toBeNull();
  expect(codeIn('https://bingo.codeoni.com/boards')).toBeNull();
});

it('has the Worker leave /me and /u/HANDLE to the app, and answer room addresses itself', () => {
  const config = wrangler.replace(/^\s*\/\/.*$/gm, '');
  const assets = JSON.parse(config).assets as {
    binding: string;
    not_found_handling: string;
    run_worker_first: string[];
  };
  expect(assets.not_found_handling).toBe('single-page-application');
  // Only /api and invites (worker/preview.ts) go to the Worker first; every other address that is not a file is the app.
  expect(assets.binding).toBe('ASSETS');
  expect(assets.run_worker_first).toEqual(['/api/*', '/r/*']);
});
