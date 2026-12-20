import { describe, expect, it } from 'vitest';
import { seeded } from './computer.test-helpers';
import { rankOf } from './rank';
import { allLines, type Board, randomBoard } from './rules';
import { sameShape, shapeOf, symmetries } from './shape';

const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);
const key = (list: readonly number[]) => list.join(',');
const sortedKey = (list: readonly number[]) => key([...list].sort((a, b) => a - b));

/** The line set as text, so two sets can be compared. */
const lineSet = (lines: number[][]) => new Set(lines.map(sortedKey));

/** Every rearrangement of the cells that turns the set of lines into itself, found by search without using symmetries(). */
function keepingLines(n: number): number[][] {
  const lines = allLines(n);
  const wanted = lineSet(lines);
  const cells = n * n;
  const sharedLines = (a: number, b: number) =>
    lines.filter((line) => line.includes(a) && line.includes(b)).length;
  const found: number[][] = [];
  const image: number[] = [];
  const place = (cell: number) => {
    if (cell === cells) {
      if (lines.every((line) => wanted.has(sortedKey(line.map((at) => image[at])))))
        found.push([...image]);
      return;
    }
    for (let target = 0; target < cells; target++) {
      if (image.includes(target)) continue;
      // Cells in the same lines before must be in the same lines after: prune on how many lines each pair shares.
      if (
        image.every((other, before) => sharedLines(before, cell) === sharedLines(other, target)) &&
        sharedLines(cell, cell) === sharedLines(target, target)
      ) {
        image[cell] = target;
        place(cell + 1);
        image.length = cell;
      }
    }
  };
  place(0);
  return found;
}

describe('the symmetries of a board', () => {
  it.each([3, 4])(
    'are exactly the rearrangements that keep the lines, found by search, for size %i',
    (n) => {
      const searched = keepingLines(n);
      expect(searched).toHaveLength(n === 3 ? 8 : 32);
      expect(new Set(symmetries(n).map(key))).toEqual(new Set(searched.map(key)));
    }
  );

  it('number 2^(k+2) × k! where k is half the side, rounded down', () => {
    expect([3, 4, 5, 6].map((n) => symmetries(n).length)).toEqual([8, 32, 32, 192]);
  });

  it('for size 5 are 32 different rearrangements that keep the 12 lines and form a group', () => {
    const maps = symmetries(5);
    const lines = allLines(5);
    expect(new Set(maps.map(key)).size).toBe(32);
    expect(lines).toHaveLength(12);
    const wanted = lineSet(lines);
    for (const map of maps) {
      expect(map.slice().sort((a, b) => a - b)).toEqual(inOrder(5).map((value) => value - 1));
      expect(lines.every((line) => wanted.has(sortedKey(line.map((cell) => map[cell]))))).toBe(
        true
      );
    }
    const all = new Set(maps.map(key));
    for (const first of maps)
      for (const second of maps) expect(all.has(key(first.map((cell) => second[cell])))).toBe(true);
    expect(all.has(key(inOrder(5).map((value) => value - 1)))).toBe(true);
  });
});

describe('the shape of a board', () => {
  const moved = (board: Board, map: number[]) => {
    const result: Board = [];
    board.forEach((number, cell) => (result[map[cell]] = number));
    return result;
  };

  it('is the same for all 32 versions of a board and never above its own number', () => {
    const random = seeded(11);
    for (let round = 0; round < 20; round++) {
      const board = randomBoard(5, random);
      const shape = shapeOf(board)!;
      expect(shape <= rankOf(board)!).toBe(true);
      for (const map of symmetries(5)) {
        expect(shapeOf(moved(board, map))).toBe(shape);
        expect(sameShape(board, moved(board, map))).toBe(true);
      }
    }
  });

  it('is 0 for the board in order row by row, reversed row by row and in order column by column', () => {
    const rowsDown = inOrder(5);
    const columns = Array.from(
      { length: 25 },
      (_, cell) => (cell % 5) * 5 + Math.floor(cell / 5) + 1
    );
    expect([rowsDown, rowsDown.slice().reverse(), columns].map(shapeOf)).toEqual([0n, 0n, 0n]);
  });

  it('tells boards of different shapes apart and refuses what is not a board', () => {
    const random = seeded(3);
    expect(sameShape(randomBoard(5, random), randomBoard(5, random))).toBe(false);
    expect(shapeOf([1, 1, 2, 3])).toBeNull();
    expect(sameShape([1, 1, 2, 3], [1, 1, 2, 3])).toBe(false);
  });

  it('gives the same list every time, and one that cannot be changed', () => {
    expect(symmetries(5)).toBe(symmetries(5));
    expect(symmetries(5)).toHaveLength(32);
    expect(Object.isFrozen(symmetries(5))).toBe(true);
    expect(Object.isFrozen(symmetries(5)[3])).toBe(true);
    expect(() => (symmetries(5) as number[][]).push([])).toThrow();
  });
});
