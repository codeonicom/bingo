// The rules of the board, with no knowledge of rooms, players or the network.
//
// A board is N×N and holds every number from 1 to N×N once. It is stored as a
// flat list read row by row, so the cell in row r and column c is at r * n + c.
// A number that has been called is marked on both players' boards.

import { below } from './random';

export type Board = number[];

/** A source of random numbers from 0 up to, not including, 1. Tests pass their own; left out, the cryptographic generator is used. */
export type Random = () => number;

export const MIN_SIZE = 4;
export const MAX_SIZE = 8;

/** A board with the numbers in a random order. */
export function randomBoard(n: number, random?: Random): Board {
  const board = Array.from({ length: n * n }, (_, index) => index + 1);
  for (let last = board.length - 1; last > 0; last--) {
    const other = below(random, last + 1);
    [board[last], board[other]] = [board[other], board[last]];
  }
  return board;
}

/** True when the list is an N×N board: every number from 1 to N×N, each once. */
export function isValidBoard(board: unknown, n: number): board is Board {
  if (!Array.isArray(board) || board.length !== n * n) return false;
  const seen = new Set<number>();
  for (const value of board) {
    if (!Number.isInteger(value) || value < 1 || value > n * n) return false;
    seen.add(value);
  }
  return seen.size === n * n;
}

/** Every line on an N×N board, as lists of cell positions: the rows, the columns, then the two diagonals. */
export function allLines(n: number): number[][] {
  const lines: number[][] = [];
  const positions = Array.from({ length: n }, (_, index) => index);
  for (const row of positions) lines.push(positions.map((column) => row * n + column));
  for (const column of positions) lines.push(positions.map((row) => row * n + column));
  lines.push(positions.map((index) => index * n + index));
  lines.push(positions.map((index) => index * n + (n - 1 - index)));
  return lines;
}

/** The lines on this board whose numbers have all been called. */
export function completedLines(board: Board, called: readonly number[], n: number): number[][] {
  const isCalled = new Set(called);
  return allLines(n).filter((line) => line.every((position) => isCalled.has(board[position])));
}

/** A player's score: how many lines on their board are complete. */
export function score(board: Board, called: readonly number[], n: number): number {
  return completedLines(board, called, n).length;
}

/**
 * The numbers not yet called that would have finished the word for this board if they had been called next:
 * each one takes the board to N lines. In the order they sit on the board; empty when there are none.
 */
export function oneAway(board: Board, called: readonly number[], n: number): number[] {
  const isCalled = new Set(called);
  return board.filter(
    (number) => !isCalled.has(number) && score(board, [...called, number], n) >= n
  );
}

export type Outcome = { winner: 0 | 1 | null; reason: 'win' | 'draw' } | null;

/**
 * Who has won, given both scores. A player wins on reaching N lines, one for
 * every letter of the word. If both get there on the same call it is a draw.
 */
export function outcome(scores: readonly [number, number], n: number): Outcome {
  const firstDone = scores[0] >= n;
  const secondDone = scores[1] >= n;
  if (firstDone && secondDone) return { winner: null, reason: 'draw' };
  if (firstDone) return { winner: 0, reason: 'win' };
  if (secondDone) return { winner: 1, reason: 'win' };
  return null;
}
