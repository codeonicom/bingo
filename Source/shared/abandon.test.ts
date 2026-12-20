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
  rematch,
  turnTimedOut,
} from './game';

const NOW = 1_000_000;
const FIRST = FIRST_MOVE_SECONDS * 1000;
const inOrder = Array.from({ length: 25 }, (_, index) => index + 1);

/** A room: two players seated, boards dealt for them ('random': play begins, seat 0 to move) or still to place ('manual'). */
function room(
  fill: 'random' | 'manual',
  turnSeconds: 0 | 30 = 30,
  seats: 0 | 1 | 2 = 2,
  starts: 'creator' | 'opponent' = 'creator'
): Game {
  const game = newGame('abc234', { word: 'BINGO', fill, starts, turnSeconds });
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
  it('runs out for the seat that began the round: that seat is charged, they were there and did not move', () => {
    const game = room('random');
    play(game, [1]); // seat 1 joined last, so began the round, and is now to make its first move
    turnTimedOut(game, NOW + FIRST);
    expect(game.result).toEqual({ winner: null, reason: 'abandoned', by: 1 });
    const opponent = room('random', 30, 2, 'opponent'); // seat 1 begins the round and moves first
    turnTimedOut(opponent, NOW + FIRST);
    expect(by(opponent)).toBe(1);
  });

  it('runs out for the seat that did not begin the round: nobody is charged, they were waiting', () => {
    const game = room('random'); // seat 1 joined last; seat 0 was waiting and is to move
    turnTimedOut(game, NOW + FIRST);
    expect(game.result).toEqual({ winner: null, reason: 'abandoned', by: null });
  });

  it('runs out in a room saved before the seat that began the round was kept: nobody is charged', () => {
    const game = room('random');
    play(game, [1]);
    delete game.startedBy;
    turnTimedOut(game, NOW + FIRST);
    expect(by(game)).toBeNull();
  });

  it('is begun by the rematch that was accepted last, the last board placed, or the join', () => {
    expect(room('random').startedBy).toBe(1);
    const manual = room('manual');
    place(manual, 1, inOrder, NOW);
    place(manual, 0, inOrder, NOW);
    expect(manual.startedBy).toBe(0);
    const again = room('random');
    giveUp(again, 0);
    rematch(again, 1, NOW);
    rematch(again, 0, NOW);
    expect(again.startedBy).toBe(0);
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
  const here = (afterMs: number) => ({ connected: [true, true] as const, now: NOW + afterMs });

  it('instantly, on the other player first move: nobody is charged, they have had no time', () => {
    const game = room('random');
    play(game, [1]); // seat 0 moved; seat 1 is to make its first move, which began at NOW
    giveUp(game, 0, true, here(1000));
    expect(game.result).toEqual({ winner: null, reason: 'abandoned', by: null });
    const nobodyMoved = room('random'); // seat 0 is to move; seat 1 calls it off at once
    giveUp(nobodyMoved, 1, true, here(1000));
    expect(by(nobodyMoved)).toBeNull();
  });

  it('after the other player has had the first-move time on their first move: the other player is charged', () => {
    const game = room('random', 0);
    play(game, [1]);
    giveUp(game, 0, true, here(FIRST));
    expect(by(game)).toBe(1);
    const nobodyMoved = room('random', 0);
    giveUp(nobodyMoved, 1, true, here(FIRST));
    expect(by(nobodyMoved)).toBe(0);
  });

  it('measures that time without the pauses', () => {
    const game = room('random', 0);
    play(game, [1]);
    game.turnRanMs = 2000; // the turn has run for 2 seconds of the 20 that have passed
    game.turnRunFrom = NOW + 19_000;
    giveUp(game, 0, true, here(20_000));
    expect(by(game)).toBeNull();
  });

  it('while the other seat is not connected: nobody is charged, the caller is the one who stayed', () => {
    const waiting = room('random', 0);
    play(waiting, [1]);
    giveUp(waiting, 0, true, { connected: [true, false], now: NOW + FIRST });
    expect(by(waiting)).toBeNull();
    const toMove = room('random');
    giveUp(toMove, 0, true, { connected: [true, false], now: NOW + 1000 });
    expect(by(toMove)).toBeNull();
  });

  it('with no word on who is connected or the time: nobody is charged for the other player first move', () => {
    const game = room('random');
    play(game, [1]);
    giveUp(game, 0);
    expect(by(game)).toBeNull();
  });

  it('when the caller is the one to move: the caller is charged', () => {
    const game = room('random');
    giveUp(game, 0, true, here(1000));
    expect(by(game)).toBe(0);
  });

  it('when the other player has moved: the caller is charged, they walked away from a player who was there', () => {
    const game = room('random');
    play(game, [1]); // seat 0 moved; seat 1 is to move and calls it off
    giveUp(game, 1, true, here(1000));
    expect(by(game)).toBe(1);
  });

  it('in a room saved before who made each call was kept: nobody is charged', () => {
    const game = room('random');
    play(game, [1]);
    delete (game as Partial<Game>).calledBy;
    giveUp(game, 1, true, here(1000));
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
