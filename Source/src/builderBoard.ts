// What the board builder does to a board, as plain functions: swapping two cells, placing numbers from an empty
// board, moving about by keyboard, and what each change is called aloud. A board here is a list of cell values read row
// by row, where 0 is an empty cell (only while a player places their own numbers from nothing).
import type { BoardHow } from '../shared/board-log';
import { PATTERNS, patternBoard } from '../shared/patterns';
import { randomBelow } from '../shared/random';

export type Cells = number[];

/** A board being built: its cells, and whether it was started from an empty one. */
export interface Work {
  cells: Cells;
  empty: boolean;
}

export const emptyCells = (n: number): Cells => new Array<number>(n * n).fill(0);

export const sameCells = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

export const isFull = (cells: readonly number[]): boolean => cells.every((value) => value > 0);

/** The cells with the two positions' numbers changed over. */
export function swapCells(cells: Cells, a: number, b: number): Cells {
  const swapped = [...cells];
  [swapped[a], swapped[b]] = [swapped[b], swapped[a]];
  return swapped;
}

/** The next number to place from an empty board: one more than the most placed so far. */
export const nextNumber = (cells: readonly number[]): number => cells.filter(Boolean).length + 1;

/** Puts the next number in an empty cell; null for a cell that is not empty. */
export function placeNext(cells: Cells, position: number): Cells | null {
  if (cells[position] !== 0) return null;
  return cells.map((value, index) => (index === position ? nextNumber(cells) : value));
}

/** The rest of the numbers put into the empty cells in a random order (the cryptographic generator, like the server's). */
export function fillRest(cells: Cells, pick: (below: number) => number = randomBelow): Cells {
  const empty = cells.flatMap((value, index) => (value ? [] : [index]));
  for (let last = empty.length - 1; last > 0; last--) {
    const other = pick(last + 1);
    [empty[last], empty[other]] = [empty[other], empty[last]];
  }
  const filled = [...cells];
  const first = nextNumber(cells);
  empty.forEach((position, order) => (filled[position] = first + order));
  return filled;
}

export type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End';
export const KEYS: readonly string[] = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
];

/**
 * Where an arrow, Home or End key goes from a cell: the neighbour in that direction, the first or last cell of the
 * row. It stops at the edge, and returns the same position there, so focus never wraps to the far side by surprise.
 */
export function target(position: number, key: Key, n: number): number {
  const [row, column] = [Math.floor(position / n), position % n];
  switch (key) {
    case 'ArrowUp':
      return row > 0 ? position - n : position;
    case 'ArrowDown':
      return row < n - 1 ? position + n : position;
    case 'ArrowLeft':
      return column > 0 ? position - 1 : position;
    case 'ArrowRight':
      return column < n - 1 ? position + 1 : position;
    case 'Home':
      return row * n;
    default:
      return row * n + n - 1;
  }
}

const place = (position: number, n: number): string =>
  'row ' + (Math.floor(position / n) + 1) + ', column ' + ((position % n) + 1);

/** What a cell is called to a screen reader: where it is and what it holds. */
export function cellName(cells: readonly number[], position: number, n: number): string {
  return place(position, n) + ': ' + (cells[position] || 'empty');
}

/** What is said after a change: a short line for the screen, and the full one for a screen reader. */
export interface Said {
  shown: string;
  spoken: string;
}

export const say = (text: string): Said => ({ shown: text, spoken: text });

const nameOf = (value: number): string => (value ? String(value) : 'an empty square');

/** What is said when the cells at these two positions have changed places (read from the cells before the swap). */
export function swapSaid(before: readonly number[], a: number, b: number, n: number): Said {
  const [first, second] = [nameOf(before[a]), nameOf(before[b])];
  return {
    shown: `Swapped ${first} and ${second}.`,
    spoken: `Swapped ${first} and ${second}. ${second} is now in ${place(a, n)}, and ${first} in ${place(b, n)}.`,
  };
}

/** What is said when a cell is picked up to be swapped. */
export const pickedSaid = (cells: readonly number[], position: number, n: number): Said => ({
  shown: `${cells[position]} picked. Pick the square to swap it with.`,
  spoken: `${cells[position]} in ${place(position, n)} picked. Choose another square to swap it with, or pick it again, or press Escape, to put it back.`,
});

/** What is said when the room gives a new board to work from (or the first one, as the screen opens). */
export function draftSaid(
  draft: { how: BoardHow; pattern: string | null } | null,
  jumblesLeft: number
): Said {
  if (!draft) return say('Tap a square to place 1, then 2, and so on.');
  if (draft.how === 'pattern') {
    const pattern = PATTERNS.find((each) => each.id === draft.pattern);
    return say(pattern ? `${pattern.name}. ${pattern.description}` : 'A pattern.');
  }
  if (draft.how === 'jumbled')
    return say(
      jumblesLeft === 0
        ? 'Jumbled. No jumbles left.'
        : `Jumbled. ${jumblesLeft === 1 ? '1 jumble' : jumblesLeft + ' jumbles'} left.`
    );
  return say('Dealt for you.');
}

/** What a tap on a square does, given the square already picked up (if any). */
export type Tap =
  | { kind: 'place'; cells: Cells; said: Said }
  | { kind: 'pick'; said: Said }
  | { kind: 'put-back'; said: Said }
  | { kind: 'swap'; from: number }
  | null;

export function tapOn(cells: Cells, picked: number | null, position: number, n: number): Tap {
  if (picked === position) return { kind: 'put-back', said: say('Put back.') };
  if (picked !== null) return { kind: 'swap', from: picked };
  if (cells[position] !== 0) return { kind: 'pick', said: pickedSaid(cells, position, n) };
  const placed = placeNext(cells, position);
  if (!placed) return null;
  const next = isFull(placed) ? 'The board is full.' : 'Next is ' + nextNumber(placed) + '.';
  return { kind: 'place', cells: placed, said: say(`${nextNumber(cells)} placed. ${next}`) };
}

/**
 * Whether choosing this pattern would only give the board the room already gave to start from. Then the builder puts
 * that board back on screen itself and sends nothing, which also spends none of the player's request limit.
 */
export function isDraftPattern(
  draft: { board: readonly number[] } | null,
  id: string,
  n: number
): boolean {
  const pattern = patternBoard(id, n);
  return !!draft && !!pattern && sameCells(draft.board, pattern);
}

/** What is said when a pattern is shown (by the room, or put back from the draft). */
export function patternSaid(id: string): Said {
  return draftSaid({ how: 'pattern', pattern: id }, 0);
}
