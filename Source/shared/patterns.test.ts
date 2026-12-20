import { describe, expect, it } from 'vitest';
import { PATTERNS, patternBoard, patternOf } from './patterns';
import { boardCount, rankKey, rankOf } from './rank';
import { allLines, isValidBoard, MAX_SIZE, MIN_SIZE } from './rules';

const SIZES = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, index) => MIN_SIZE + index);

/** Each pattern on size 5, as row by row text, with its stored key. */
const FIVE: Record<string, [string, string]> = {
  typewriter: [
    '1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25',
    '00000000000000000000000000',
  ],
  countdown: [
    '25 24 23 22 21 20 19 18 17 16 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1',
    '15511210043330985983999999',
  ],
  snake: [
    '1 2 3 4 5 10 9 8 7 6 11 12 13 14 15 20 19 18 17 16 21 22 23 24 25',
    '00000000506519820400175280',
  ],
  rainfall: [
    '1 6 11 16 21 2 7 12 17 22 3 8 13 18 23 4 9 14 19 24 5 10 15 20 25',
    '00113052112061209633320240',
  ],
  whirlpool: [
    '1 2 3 4 5 16 17 18 19 6 15 24 25 20 7 14 23 22 21 8 13 12 11 10 9',
    '00000001284241621545912359',
  ],
  'big-bang': [
    '25 24 23 22 21 10 9 8 7 20 11 2 1 6 19 12 3 4 5 18 13 14 15 16 17',
    '15511208759089364438087640',
  ],
  staircase: [
    '1 2 4 7 11 3 5 8 12 16 6 9 13 17 20 10 14 18 21 23 15 19 22 24 25',
    '00001291871392644256710840',
  ],
  abracadabra: [
    '17 24 1 8 15 23 5 7 14 16 4 6 13 20 22 10 12 19 21 3 11 18 25 2 9',
    '10496256746906371296914104',
  ],
  gallop: [
    '1 12 25 18 3 22 17 2 13 24 11 8 23 4 19 16 21 6 9 14 7 10 15 20 5',
    '00284019131819744448872793',
  ],
};

/** The sizes each pattern is offered for. */
const OFFERED: Record<string, number[]> = {
  typewriter: SIZES,
  countdown: SIZES,
  snake: SIZES,
  rainfall: SIZES,
  whirlpool: SIZES,
  'big-bang': [5, 7],
  staircase: SIZES,
  abracadabra: [4, 5, 7, 8],
  gallop: [5, 6, 7, 8],
};

describe('the named patterns', () => {
  it('each have an id, a name and a line saying what they are', () => {
    expect(PATTERNS.map((pattern) => pattern.id)).toEqual(Object.keys(FIVE));
    for (const pattern of PATTERNS) {
      expect(pattern.name.length).toBeGreaterThan(0);
      expect(pattern.description.length).toBeGreaterThan(0);
    }
  });

  it.each(PATTERNS.map((pattern) => pattern.id))(
    '%s is a valid board exactly for the sizes it is offered for',
    (id) => {
      for (const n of SIZES) {
        const board = patternBoard(id, n);
        if (OFFERED[id].includes(n)) expect(isValidBoard(board, n)).toBe(true);
        else expect(board).toBeNull();
      }
    }
  );

  it('are refused for an id that does not exist or a size the game does not play', () => {
    expect(patternBoard('nothing', 5)).toBeNull();
    expect(patternBoard('toString', 5)).toBeNull();
    expect(patternBoard('typewriter', 3)).toBeNull();
    expect(patternBoard('typewriter', 9)).toBeNull();
    expect(patternBoard('typewriter', 5.5)).toBeNull();
  });

  it('put Typewriter at number 0 and Countdown at the last number', () => {
    for (const n of SIZES) {
      expect(rankOf(patternBoard('typewriter', n)!)).toBe(0n);
      expect(rankOf(patternBoard('countdown', n)!)).toBe(boardCount(n) - 1n);
    }
  });

  it('make Abracadabra a magic square: every line has the same sum', () => {
    for (const n of OFFERED.abracadabra) {
      const board = patternBoard('abracadabra', n)!;
      const sums = allLines(n).map((line) => line.reduce((total, cell) => total + board[cell], 0));
      expect(sums).toEqual(new Array(2 * n + 2).fill((n * (n * n + 1)) / 2));
    }
    expect(allLines(5)).toHaveLength(12);
  });

  it('make Gallop a knight tour: each number is a knight move from the one before', () => {
    for (const n of OFFERED.gallop) {
      const board = patternBoard('gallop', n)!;
      const at = (number: number) => board.indexOf(number);
      for (let number = 1; number < n * n; number++) {
        const [down, across] = [
          Math.abs(Math.floor(at(number) / n) - Math.floor(at(number + 1) / n)),
          Math.abs((at(number) % n) - (at(number + 1) % n)),
        ];
        expect([down, across].sort()).toEqual([1, 2]);
      }
    }
  });

  it('are all different boards on size 5', () => {
    const boards = PATTERNS.map((pattern) => patternBoard(pattern.id, 5)!.join(' '));
    expect(new Set(boards).size).toBe(PATTERNS.length);
  });

  it('are named again by patternOf, and only when the board is exactly one', () => {
    for (const pattern of PATTERNS)
      expect(patternOf(patternBoard(pattern.id, 5)!)).toBe(pattern.id);
    for (const n of SIZES) expect(patternOf(patternBoard('snake', n)!)).toBe('snake');
    const changed = patternBoard('typewriter', 5)!;
    [changed[0], changed[1]] = [changed[1], changed[0]];
    expect(patternOf(changed)).toBeNull();
    expect(patternOf([1, 1, 2, 3])).toBeNull();
  });

  it.each(Object.keys(FIVE))('%s on size 5 is unchanged: board and stored key', (id) => {
    const [text, key] = FIVE[id];
    const board = patternBoard(id, 5)!;
    expect(board.join(' ')).toBe(text);
    expect(rankKey(rankOf(board)!, 5)).toBe(key);
  });
});
