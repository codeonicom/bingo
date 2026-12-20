import { describe, expect, it } from 'vitest';
import { boardCount, rankOf } from '../shared/rank';
import { addressOfBoard, dayLabel, lastBoardRank, randomRank, timesText } from './boards';

describe('picking a number', () => {
  const sourceOf = (bytes: number[][]): Crypto => {
    let call = 0;
    return {
      getRandomValues: (array: Uint8Array) => {
        array.set(bytes[Math.min(call++, bytes.length - 1)]!);
        return array;
      },
    } as unknown as Crypto;
  };
  it('is from 0 to the last board, and tries again while the bits are past the end', () => {
    const total = boardCount(5);
    // 84 bits: 11 bytes with the top 4 bits dropped. All ones is past the end; the next draw is 1.
    const past = new Array(11).fill(255);
    const one = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 16];
    expect(randomRank(5, sourceOf([past, one]))).toBe(1n);
    for (let i = 0; i < 200; i++) {
      const rank = randomRank();
      expect(rank >= 0n && rank < total).toBe(true);
    }
  });
});

describe('the last board this browser played', () => {
  const board = Array.from({ length: 25 }, (_, i) => 25 - i);
  it('is read from what is kept', () => {
    expect(lastBoardRank(() => JSON.stringify(board))).toBe(rankOf(board));
    expect(lastBoardRank(() => JSON.stringify(board))).toBe(boardCount(5) - 1n);
  });
  it('is none when nothing is kept or what is kept is not a board', () => {
    expect(lastBoardRank(() => null)).toBeNull();
    expect(lastBoardRank(() => 'not json')).toBeNull();
    expect(lastBoardRank(() => '[1,2,3]')).toBeNull();
    expect(lastBoardRank(() => JSON.stringify(board.map(() => 1)))).toBeNull();
    expect(lastBoardRank(() => '"0"')).toBeNull();
    expect(
      lastBoardRank(() => {
        throw new Error('no storage');
      })
    ).toBeNull();
  });
});

describe('words', () => {
  it('writes a day in UTC for a person, whatever the visitor is', () => {
    expect(dayLabel('2026-12-21')).toBe('21 December 2026');
    expect(dayLabel(Date.UTC(2027, 0, 1))).toBe('1 January 2027');
  });
  it('counts in words for the small numbers', () => {
    expect([1, 2, 3, 12].map(timesText)).toEqual(['once', 'twice', '3 times', '12 times']);
  });
  it('addresses a board by its number alone', () => {
    expect(addressOfBoard(0n)).toBe('/boards/0');
    expect(addressOfBoard(boardCount(5) - 1n)).toBe('/boards/15511210043330985983999999');
  });
});
