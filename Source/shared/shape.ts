// The shape of a board: the board itself, ignoring every way of turning or mirroring it that keeps the lines.
//
// A move only ever asks which lines are complete. So two boards play the same when one is the other with its
// cells moved by a rearrangement that turns the set of lines (rows, columns and the two main diagonals) into
// itself. Those rearrangements are the symmetries. A board's shape is the smallest number among its versions.

import { rankOf } from './rank';
import type { Board } from './rules';

/** A cell rearrangement: the cell at position i moves to position map[i]. */
export type CellMap = number[];

/** Every way to order 0..count-1, in dictionary order. */
function permutations(count: number): number[][] {
  if (count === 0) return [[]];
  return permutations(count - 1).flatMap((shorter) =>
    Array.from({ length: count }, (_, at) => [
      ...shorter.slice(0, at),
      count - 1,
      ...shorter.slice(at),
    ])
  );
}

/**
 * The index rearrangements that commute with reversal (i becomes n-1-i). They pair up the indices i and n-1-i,
 * reorder the pairs, may swap inside each pair, and keep the middle index of an odd side where it is.
 */
function pairPreservingIndexMaps(n: number): number[][] {
  const pairs = Math.floor(n / 2);
  const maps: number[][] = [];
  for (const order of permutations(pairs)) {
    for (let flips = 0; flips < 2 ** pairs; flips++) {
      const map = Array.from({ length: n }, (_, index) =>
        n % 2 === 1 && index === pairs ? index : -1
      );
      order.forEach((target, pair) => {
        const flipped = (flips >> pair) & 1;
        map[pair] = flipped ? n - 1 - target : target;
        map[n - 1 - pair] = n - 1 - map[pair];
      });
      maps.push(map);
    }
  }
  return maps;
}

/**
 * Every rearrangement of the cells of an n by n board that keeps the set of lines: an index rearrangement applied
 * to the rows and the columns, optionally with the columns mirrored, optionally transposed. 2^(k+2) × k! of them,
 * where k is n divided by 2, rounded down.
 */
export function symmetries(n: number): readonly CellMap[] {
  let known = symmetriesOf.get(n);
  if (!known) symmetriesOf.set(n, (known = Object.freeze(build(n))));
  return known;
}

/** The lists made so far, one per side: a board's shape asks for the same one every time. */
const symmetriesOf = new Map<number, readonly CellMap[]>();

function build(n: number): CellMap[] {
  const maps: CellMap[] = [];
  for (const index of pairPreservingIndexMaps(n)) {
    for (const mirrored of [false, true]) {
      for (const transposed of [false, true]) {
        maps.push(
          Object.freeze(
            Array.from({ length: n * n }, (_, cell) => {
              const row = index[Math.floor(cell / n)];
              const column = index[cell % n];
              const across = mirrored ? n - 1 - column : column;
              return transposed ? across * n + row : row * n + across;
            })
          ) as CellMap
        );
      }
    }
  }
  return maps;
}

/** The board with its cells moved by the rearrangement. */
function moved(board: Board, map: CellMap): Board {
  const result: Board = [];
  board.forEach((number, cell) => (result[map[cell]] = number));
  return result;
}

/** The board's shape: the smallest number among its versions under every symmetry; null when it is not a board. */
export function shapeOf(board: Board): bigint | null {
  const n = Math.round(Math.sqrt(Array.isArray(board) ? board.length : 0));
  if (rankOf(board) === null) return null;
  let smallest: bigint | null = null;
  for (const map of symmetries(n)) {
    const rank = rankOf(moved(board, map))!;
    if (smallest === null || rank < smallest) smallest = rank;
  }
  return smallest;
}

/** True when both are boards of one shape: each is the other turned or mirrored. */
export function sameShape(a: Board, b: Board): boolean {
  const shape = shapeOf(a);
  return shape !== null && shape === shapeOf(b);
}
