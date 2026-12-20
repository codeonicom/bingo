// The table of "when a game is abandoned, and who is charged" (docs/specs/2026-12-21-board-index-design.md), one test per row.
// `by` is the one seat the abandon counts for; null is nobody.
import { describe, expect, it } from 'vitest';
import {
  call,
  clearRound,
  FIRST_MOVE_SECONDS,
  type Game,
  giveUp,
  join,
  newGame,
  place,
  turnTimedOut,
} from './game';

const NOW = 1_000_000;
const FIRST = FIRST_MOVE_SECONDS * 1000;
const inOrder = Array.from({ length: 25 }, (_, index) => index + 1);

/** A room: two players seated, boards dealt for them ('random': play begins, seat 0 to move) or still to place ('manual'). */
function room(fill: 'random' | 'manual', turnSeconds: 0 | 30 = 30, seats: 0 | 1 | 2 = 2): Game {
  const game = newGame('abc234', { word: 'BINGO', fill, starts: 'creator', turnSeconds });
  if (seats > 0) join(game, 'key-a', 'Ann', NOW);
  if (seats > 1) join(game, 'key-b', 'Bob', NOW);
  return game;
}

/** The numbers called in turn, from whoever is to move. */
function play(game: Game, numbers: number[]): void {
  for (const number of numbers) call(game, game.turn, number, NOW);
}

const by = (game: Game) => game.result?.by;

describe('a game cleared with the room', () => {
  it('only one player ever came: not a game, so nobody is charged and the round is not ended', () => {
    const game = room('random', 30, 1);
    clearRound(game);
    expect(game).toMatchObject({ phase: 'waiting', result: null });
  });

  it('nobody ever came: not a game, nobody is charged', () => {
    const game = room('random', 30, 0);
    clearRound(game);
    expect(game).toMatchObject({ phase: 'waiting', result: null });
  });

  it('placing, one board in, the other player never placed: the player who never placed is charged', () => {
    const first = room('manual');
    place(first, 0, inOrder, NOW);
    clearRound(first);
    expect(first.result).toEqual({ winner: null, reason: 'abandoned', by: 1 });
    const second = room('manual');
    place(second, 1, inOrder, NOW);
    clearRound(second);
    expect(by(second)).toBe(0);
  });

  it('placing, neither board in: not a game, nobody is charged', () => {
    const game = room('manual');
    clearRound(game);
    expect(game).toMatchObject({
      phase: 'finished',
      result: { winner: null, reason: 'abandoned', by: null },
    });
  });

  it('no turn limit, nobody moves for a day: the player whose turn it was is charged', () => {
    const none = room('random', 0);
    clearRound(none);
    expect(by(none)).toBe(0); // nobody moved; seat 0 was to move
    const later = room('random', 0);
    play(later, [1, 2, 3]);
    clearRound(later);
    expect(by(later)).toBe(1); // seat 1 was to move
  });

  it('both stop: still only the one the game was waiting on is charged, whoever else has gone', () => {
    const game = room('random', 0);
    play(game, [1]);
    clearRound(game);
    expect(by(game)).toBe(1);
  });

  it('a paused game charges nobody, because who stopped responding cannot be told', () => {
    const game = room('random');
    play(game, [1, 2]);
    game.pause = { by: 0, left: 5000 };
    clearRound(game);
    expect(by(game)).toBeNull();
  });

  it('a room saved before who made each call was kept charges nobody once calls were made', () => {
    const game = room('random', 0);
    play(game, [1, 2]);
    delete (game as Partial<Game>).calledBy;
    clearRound(game);
    expect(by(game)).toBeNull();
  });

  it('an unfinished round is ended once: a game already finished is left as it is', () => {
    const game = room('random');
    giveUp(game, 0);
    const result = game.result;
    clearRound(game);
    expect(game.result).toBe(result);
  });
});

describe('the first-move clock', () => {
  it('runs out against a person: the player whose first move it was is charged', () => {
    const first = room('random');
    turnTimedOut(first, NOW + FIRST);
    expect(first.result).toEqual({ winner: null, reason: 'abandoned', by: 0 });
    const second = room('random');
    play(second, [1]);
    turnTimedOut(second, NOW + FIRST);
    expect(second.result).toEqual({ winner: null, reason: 'abandoned', by: 1 });
  });

  it('runs out in a room saved before who made each call was kept, after calls: nobody is charged', () => {
    const game = room('random');
    play(game, [1]);
    delete (game as Partial<Game>).calledBy;
    game.deadline = NOW + FIRST;
    turnTimedOut(game, NOW + FIRST);
    expect(by(game)).toBeNull();
  });
});

describe('"Call this game off?" before both have moved', () => {
  it('while the other player has not moved and it is their turn: the other player is charged, the caller was left waiting', () => {
    const calledByTheOneWhoMoved = room('random');
    play(calledByTheOneWhoMoved, [1]); // seat 0 has moved; seat 1 is to make their first move
    giveUp(calledByTheOneWhoMoved, 0);
    expect(by(calledByTheOneWhoMoved)).toBe(1);

    const nobodyMoved = room('random'); // seat 0 is to move and has not; seat 1 calls it off
    giveUp(nobodyMoved, 1);
    expect(by(nobodyMoved)).toBe(0);
  });

  it('when the caller is the one to move: the caller is charged', () => {
    const game = room('random');
    giveUp(game, 0);
    expect(by(game)).toBe(0);
  });

  it('when the other player has moved: the caller is charged, they walked away from a player who was there', () => {
    const game = room('random');
    play(game, [1]); // seat 0 moved; seat 1 is to move and calls it off
    giveUp(game, 1);
    expect(by(game)).toBe(1);
  });

  it('in a room saved before who made each call was kept: nobody is charged', () => {
    const game = room('random');
    play(game, [1]);
    delete (game as Partial<Game>).calledBy;
    giveUp(game, 1);
    expect(by(game)).toBeNull();
  });
});

describe('a game that has started', () => {
  it('and then loses two turns to the clock is a forfeit: a counted loss, nobody is charged', () => {
    const game = room('random');
    play(game, [1, 2]);
    turnTimedOut(game, game.deadline!); // seat 0's first missed turn
    turnTimedOut(game, game.deadline!); // seat 1's first missed turn
    turnTimedOut(game, game.deadline!); // seat 0's second
    expect(game.result).toEqual({ winner: 1, reason: 'forfeit' });
    expect(by(game)).toBeUndefined();
  });

  it('and is given up after both have moved is a resignation: a counted loss, nobody is charged', () => {
    const game = room('random');
    play(game, [1, 2]);
    giveUp(game, 0);
    expect(game.result).toEqual({ winner: 1, reason: 'resign' });
  });

  it('against the computer and called off charges nobody', () => {
    const game = room('random');
    game.solo = true;
    giveUp(game, 0);
    expect(by(game)).toBeNull();
  });
});
