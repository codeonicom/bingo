// A game against the computer played the way useSoloRoom plays it, from a seed, so tests agree on one real game.
import { computerPick } from './computer';
import { type Game, call, join, newGame } from './game';
import type { Random } from './rules';

export function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plays a whole game: seat 0 (the player) calls at random, seat 1 is the computer. */
export function realGame(seed = 1): Game {
  const random = seeded(seed);
  const game = newGame('solo', {
    word: 'BINGO',
    fill: 'random',
    starts: 'random',
    turnSeconds: 30,
  });
  join(game, 'me', 'Ann', 1000, random);
  join(game, 'computer', 'Computer', 1000, random);
  let now = 1000;
  while (game.phase === 'playing') {
    now += 1000;
    if (game.turn === 1)
      call(game, 1, computerPick(game.players[1]!.board!, game.called, game.n, random), now);
    else {
      const left = Array.from({ length: 25 }, (_, i) => i + 1).filter(
        (n) => !game.called.includes(n)
      );
      call(game, 0, left[Math.floor(random() * left.length)], now);
    }
  }
  return game;
}
