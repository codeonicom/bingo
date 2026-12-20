// The number of a board: its place in the list of every arrangement of the numbers, in dictionary order.
//
// Board 0 is 1, 2, 3, ... in order and the last board, number (N×N)! - 1, is N×N, ..., 2, 1. The number is
// worked out with the factorial number system (the Lehmer code), in whole numbers of any size (bigint).
// Nothing here knows about rooms, players or the network. Input that is not a board, a number out of
// range or a stored key that does not read is refused with null, as the rest of the shared code does.

import { type Board, isValidBoard, MAX_SIZE } from './rules';

/** The side of the square a list of this length fills, or null when it does not fill one. */
function sideOf(length: number): number | null {
  const side = Math.round(Math.sqrt(length));
  return side > 0 && side * side === length ? side : null;
}

const factorials: bigint[] = [1n];

/** cells!, kept as it is worked out. */
function factorial(cells: number): bigint {
  while (factorials.length <= cells)
    factorials.push(factorials[factorials.length - 1] * BigInt(factorials.length));
  return factorials[cells];
}

/** How many boards there are on an n by n grid: (n×n)!. */
export function boardCount(n: number): bigint {
  return factorial(n * n);
}

/** The number of a board, from 0 (1, 2, 3, ...) to (n×n)! - 1 (n×n, ..., 2, 1); null when it is not a board. */
export function rankOf(board: Board): bigint | null {
  const n = sideOf(Array.isArray(board) ? board.length : 0);
  if (n === null || !isValidBoard(board, n)) return null;
  let rank = 0n;
  for (let index = 0; index < board.length; index++) {
    let smallerAfter = 0;
    for (let later = index + 1; later < board.length; later++)
      if (board[later] < board[index]) smallerAfter++;
    rank += BigInt(smallerAfter) * factorial(board.length - 1 - index);
  }
  return rank;
}

/** The board with this number on an n by n grid, the exact inverse of rankOf; null when the number is out of range. */
export function boardAt(rank: bigint, n: number): Board | null {
  if (
    typeof rank !== 'bigint' ||
    !Number.isInteger(n) ||
    n < 1 ||
    rank < 0n ||
    rank >= boardCount(n)
  )
    return null;
  const unused = Array.from({ length: n * n }, (_, index) => index + 1);
  const board: Board = [];
  let rest = rank;
  while (unused.length > 0) {
    const weight = factorial(unused.length - 1);
    board.push(unused.splice(Number(rest / weight), 1)[0]);
    rest %= weight;
  }
  return board;
}

/** How many digits a stored key has on an n by n grid: as many as the last board's number. */
export function keyWidth(n: number): number {
  return (boardCount(n) - 1n).toString().length;
}

/** The number as stored and sent: decimal text padded with zeros to a fixed width, so keys sort as text like the numbers do. */
export function rankKey(rank: bigint, n: number): string | null {
  if (
    typeof rank !== 'bigint' ||
    !Number.isInteger(n) ||
    n < 1 ||
    rank < 0n ||
    rank >= boardCount(n)
  )
    return null;
  return rank.toString().padStart(keyWidth(n), '0');
}

/** The number a stored key holds, for a grid up to MAX_SIZE (keys of different sizes never share a width); null when the key does not read. */
export function rankFromKey(key: string): bigint | null {
  if (typeof key !== 'string' || !/^[0-9]+$/.test(key)) return null;
  const n = Array.from({ length: MAX_SIZE }, (_, index) => index + 1).find(
    (size) => keyWidth(size) === key.length
  );
  if (n === undefined) return null;
  const rank = BigInt(key);
  return rank < boardCount(n) ? rank : null;
}
