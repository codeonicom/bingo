// A game against the computer played the way useSoloRoom plays it, from a seed, so tests agree on one real game.
import { computerPick } from './computer';
import { choosePattern, jumble } from './builder';
import { startComputerGame } from './computer-game';
import { type Game, call, join, newGame, place } from './game';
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

/** Plays the game out: seat 0 (the player) calls at random, seat 1 is the computer. */
export function playOut(game: Game, random: Random): Game {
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

/** Plays a whole game with boards dealt for both. */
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
  return playOut(game, random);
}

/** A game the way the app plays it now: the player builds a board (jumbles, a pattern, a swap) and then plays. */
export function builtGame(seed = 1, build?: (game: Game, random: Random) => void): Game {
  const random = seeded(seed);
  const game = startComputerGame('Ann', 1000, random);
  if (build) build(game, random);
  else {
    jumble(game, 0, 1000, random);
    choosePattern(game, 0, 'snake', 1000);
    jumble(game, 0, 1000, random);
    const board = [...game.drafts![0]!.board];
    [board[0], board[1]] = [board[1]!, board[0]!];
    place(game, 0, board, 1000, random);
  }
  return playOut(game, random);
}
