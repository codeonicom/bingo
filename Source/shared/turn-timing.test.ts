import { describe, expect, it } from 'vitest';
import { call, type Game, join, newGame, pause, place, resume, turnTimedOut } from './game';
import { MOVE_AFTER_PAUSE, MOVE_BY_CLOCK } from './turn-timing';

const NOW = 1_000_000;
const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);

/** Seat 0 to move, a full turn running from NOW. */
function started(): Game {
  const game = newGame('abc234', {
    word: 'BINGO',
    fill: 'manual',
    starts: 'creator',
    turnSeconds: 30,
  });
  join(game, 'key-a', 'Ann', NOW);
  join(game, 'key-b', 'Bob', NOW);
  place(game, 0, inOrder(5), NOW);
  place(game, 1, inOrder(5).reverse(), NOW);
  return game;
}

describe('the moves of a round', () => {
  it('keeps who called, how long the turn ran and no flags, in the order of the calls', () => {
    const game = started();
    call(game, 0, 1, NOW + 4000);
    call(game, 1, 2, NOW + 9000);
    expect(game.moves).toEqual([
      [0, 4000, 0],
      [1, 5000, 0],
    ]);
  });
  it('flags a call the clock made, and counts the time as the clock ran', () => {
    const game = started();
    call(game, 0, 1, NOW + 1000);
    call(game, 1, 2, NOW + 2000);
    expect(turnTimedOut(game, game.deadline! + 300, () => 0)).toBe(true);
    expect(game.moves![2]).toEqual([0, 30_300, MOVE_BY_CLOCK]);
  });
  it('does not count a pause, and flags the call after one', () => {
    const game = started();
    call(game, 0, 1, NOW + 1000);
    call(game, 1, 2, NOW + 2000);
    pause(game, 0, NOW + 12_000); // the turn of seat 0 had run 10 seconds
    resume(game, 0, NOW + 100_000); // 88 seconds of pause
    call(game, 0, 3, NOW + 103_000);
    expect(game.moves![2]).toEqual([0, 13_000, MOVE_AFTER_PAUSE]);
  });
  it('is shorter than the calls in a round that began before moves were kept, which a record leaves out', () => {
    const game = started();
    delete game.moves;
    delete game.turnRunFrom;
    delete game.turnRanMs;
    call(game, 0, 1, NOW + 2000);
    expect(game.moves).toEqual([[0, 2000, 0]]); // the turn start still gives the time
    expect(game.called).toHaveLength(1);
  });
});
