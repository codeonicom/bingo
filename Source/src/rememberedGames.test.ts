import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetGame, myGames, rememberGame } from './rememberedGames';

let kept: Record<string, string>;
beforeEach(() => {
  kept = {};
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept[key] ?? null,
    setItem: (key: string, value: string) => void (kept[key] = value),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('has no games to begin with', () => expect(myGames()).toEqual([]));

it('remembers the newest first, and a code only once', () => {
  rememberGame('aaaaaa');
  rememberGame('bbbbbb');
  rememberGame('aaaaaa');
  expect(myGames()).toEqual(['aaaaaa', 'bbbbbb']);
});

it('keeps at most 5, dropping the oldest', () => {
  for (const code of ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd', 'eeeeee', 'ffffff'])
    rememberGame(code);
  expect(myGames()).toEqual(['ffffff', 'eeeeee', 'dddddd', 'cccccc', 'bbbbbb']);
});

it('forgets a code, and does nothing for one it does not have', () => {
  rememberGame('aaaaaa');
  rememberGame('bbbbbb');
  forgetGame('aaaaaa');
  forgetGame('cccccc');
  expect(myGames()).toEqual(['bbbbbb']);
});

it('reads broken storage as no games and keeps going', () => {
  kept['bingo-games'] = '{not json';
  expect(myGames()).toEqual([]);
  rememberGame('aaaaaa');
  expect(myGames()).toEqual(['aaaaaa']);
});

it('ignores anything in storage that is not a room code', () => {
  kept['bingo-games'] = JSON.stringify(['aaaaaa', 7, '../x', null, 'bbbbbb']);
  expect(myGames()).toEqual(['aaaaaa', 'bbbbbb']);
});

it('works without any storage', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  });
  expect(myGames()).toEqual([]);
  expect(() => rememberGame('aaaaaa')).not.toThrow();
  expect(() => forgetGame('aaaaaa')).not.toThrow();
});
