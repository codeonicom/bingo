import { describe, expect, it } from 'vitest';
import { seeded } from './computer.test-helpers';
import { below, type FillRandom, randomBelow } from './random';
import { isValidBoard, randomBoard } from './rules';

/** A byte source that hands out the given words in order. */
function words(...list: number[]): FillRandom {
  let next = 0;
  return (target) => {
    target[0] = list[next++];
  };
}

describe('randomBelow', () => {
  it('stays in range for the real generator', () => {
    const draws = Array.from({ length: 2000 }, (_, i) => randomBelow((i % 25) + 1));
    expect(
      draws.every((draw, i) => Number.isInteger(draw) && draw >= 0 && draw < (i % 25) + 1)
    ).toBe(true);
  });

  it('turns a word into its remainder', () => {
    expect(randomBelow(25, words(53))).toBe(3);
    expect(randomBelow(1, words(12345))).toBe(0);
  });

  it('throws away a draw from the uneven tail and draws again', () => {
    // 2^32 is 4294967296; for n = 25 the fair part ends at 4294967275.
    const fill = words(4294967275, 4294967295, 7);
    expect(randomBelow(25, fill)).toBe(7);
  });

  it('keeps the last fair word', () => {
    expect(randomBelow(25, words(4294967274))).toBe(4294967274 % 25);
  });

  it('gives every value about the same share', () => {
    const counts = Array(25).fill(0);
    for (let i = 0; i < 50000; i++) counts[randomBelow(25)]++;
    // Expected 2000 each, spread about 44; 1200 to 2800 is far beyond a one in a billion miss.
    expect(counts.every((count) => count > 1200 && count < 2800)).toBe(true);
  });
});

describe('below', () => {
  it('uses an injected source the way the shuffle always has', () => {
    expect(below(() => 0.3, 10)).toBe(3);
    expect(below(() => 0.999, 10)).toBe(9);
  });
});

describe('randomBoard with the default source', () => {
  it('always deals a valid board', () => {
    const valid = Array.from({ length: 200 }, (_, i) =>
      isValidBoard(randomBoard((i % 5) + 4), (i % 5) + 4)
    );
    expect(valid.every(Boolean)).toBe(true);
  });

  it('puts every number in every place about equally often', () => {
    const counts = Array.from({ length: 16 }, () => Array(16).fill(0));
    for (let i = 0; i < 8000; i++)
      randomBoard(4).forEach((value, place) => counts[place][value - 1]++);
    // Expected 500 each, spread about 22; 250 to 750 is far beyond a one in a billion miss.
    expect(counts.flat().every((count) => count > 250 && count < 750)).toBe(true);
  });

  it('is unchanged for a seeded source', () => {
    expect(randomBoard(4, seeded(5))).toEqual(randomBoard(4, seeded(5)));
    expect(randomBoard(4, () => 0)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 1,
    ]);
  });
});
