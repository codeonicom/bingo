import { describe, expect, it } from 'vitest';
import {
  allLines,
  completedLines,
  isValidBoard,
  oneAway,
  outcome,
  randomBoard,
  score,
} from './rules';

/** 1 to N×N in reading order, so row r is r*n+1 .. r*n+n. */
const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);

describe('a board', () => {
  it.each([4, 5, 8])('made at random holds every number from 1 to %i squared once', (n) => {
    expect(isValidBoard(randomBoard(n), n)).toBe(true);
  });

  it('comes out the same for the same random numbers', () => {
    const fixed = () => 0.42;
    expect(randomBoard(5, fixed)).toEqual(randomBoard(5, fixed));
  });

  it('is refused when a number is missing, repeated, out of range or the size is wrong', () => {
    expect(isValidBoard(inOrder(5).slice(1), 5)).toBe(false);
    expect(isValidBoard([...inOrder(5).slice(0, 24), 1], 5)).toBe(false);
    expect(isValidBoard([...inOrder(5).slice(0, 24), 26], 5)).toBe(false);
    expect(isValidBoard([...inOrder(5).slice(0, 24), 2.5], 5)).toBe(false);
    expect(isValidBoard(inOrder(4), 5)).toBe(false);
    expect(isValidBoard('no', 5)).toBe(false);
  });
});

describe('lines', () => {
  it.each([4, 5, 8])(
    'a board of size %i has a line for each row and column and two diagonals',
    (n) => {
      const lines = allLines(n);
      expect(lines).toHaveLength(2 * n + 2);
      expect(lines.every((line) => line.length === n)).toBe(true);
    }
  );

  it('counts nothing before a line is complete', () => {
    expect(score(inOrder(5), [1, 2, 3, 4], 5)).toBe(0);
  });

  it('counts a row, a column and both diagonals', () => {
    const board = inOrder(5);
    expect(score(board, [1, 2, 3, 4, 5], 5)).toBe(1); // top row
    expect(score(board, [1, 6, 11, 16, 21], 5)).toBe(1); // first column
    expect(score(board, [1, 7, 13, 19, 25], 5)).toBe(1); // one diagonal
    expect(score(board, [5, 9, 13, 17, 21], 5)).toBe(1); // the other
  });

  it('counts one number towards every line it is on', () => {
    // The top row and the first column share the number 1.
    expect(score(inOrder(5), [1, 2, 3, 4, 5, 6, 11, 16, 21], 5)).toBe(2);
  });

  it('says which cells make up the finished lines', () => {
    expect(completedLines(inOrder(4), [1, 2, 3, 4], 4)).toEqual([[0, 1, 2, 3]]);
  });

  it('depends on where each player put the numbers', () => {
    const called = [1, 2, 3, 4, 5];
    const reversed = inOrder(5).reverse();
    expect(score(inOrder(5), called, 5)).toBe(1);
    expect(score(reversed, called, 5)).toBe(1); // its bottom row
    const scattered = [
      1, 7, 13, 19, 25, 2, 8, 14, 20, 21, 3, 9, 15, 16, 22, 4, 10, 11, 17, 23, 5, 6, 12, 18, 24,
    ];
    expect(score(scattered, called, 5)).toBe(1); // 1..5 are its first column
    expect(score(scattered, [1, 7, 13, 19], 5)).toBe(0);
  });
});

describe('who has won', () => {
  it('is nobody while both are short of N lines', () => {
    expect(outcome([4, 4], 5)).toBeNull();
  });

  it('is the player who reaches N lines', () => {
    expect(outcome([5, 3], 5)).toEqual({ winner: 0, reason: 'win' });
    expect(outcome([2, 6], 5)).toEqual({ winner: 1, reason: 'win' });
  });

  it('is a draw when both reach N on the same call', () => {
    expect(outcome([5, 7], 5)).toEqual({ winner: null, reason: 'draw' });
  });

  it('follows the size of the board, not a fixed 5', () => {
    expect(outcome([4, 0], 4)).toEqual({ winner: 0, reason: 'win' });
    expect(outcome([5, 0], 8)).toBeNull();
  });
});

describe('the numbers that were all you needed', () => {
  it('names the one number that would have finished the word', () => {
    // A 3 by 3 board with the top row and the first column: two lines. Only 5 gives the third, along the rising diagonal.
    expect(oneAway(inOrder(3), [1, 2, 3, 4, 7], 3)).toEqual([5]);
  });

  it('names every such number, in board order', () => {
    expect(oneAway(inOrder(4), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 4)).toEqual([
      13, 14, 15, 16,
    ]);
  });

  it('is empty when no single number would have finished the word', () => {
    expect(oneAway(inOrder(4), [1, 2, 3, 4], 4)).toEqual([]);
    expect(oneAway(inOrder(5), [], 5)).toEqual([]);
  });

  it('never names a number that was called', () => {
    const board = randomBoard(5, () => 0.3);
    const called = board.slice(0, 18);
    for (const number of oneAway(board, called, 5)) expect(called).not.toContain(number);
  });

  it('counts a number that finishes two lines at once', () => {
    // One line so far, two short of three; 7 finishes the first column and the rising diagonal together.
    expect(oneAway(inOrder(3), [1, 2, 3, 4, 5], 3)).toEqual([7]);
  });
});
