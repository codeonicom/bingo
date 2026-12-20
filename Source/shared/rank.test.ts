import { describe, expect, it } from 'vitest';
import { seeded } from './computer.test-helpers';
import { boardAt, boardCount, keyWidth, rankFromKey, rankKey, rankOf } from './rank';
import { randomBoard } from './rules';

const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);
const LAST_5 = 15511210043330985983999999n;

describe('the number of a board', () => {
  it('is 0 for the board in order and the highest for the board reversed', () => {
    expect(rankOf(inOrder(5))).toBe(0n);
    expect(rankOf(inOrder(5).reverse())).toBe(LAST_5);
    expect(boardCount(5)).toBe(LAST_5 + 1n);
    expect(boardCount(5)).toBe(15511210043330985984000000n);
  });

  it('counts the boards on each size', () => {
    expect([3, 4].map(boardCount)).toEqual([362880n, 20922789888000n]);
  });

  it('puts boards in dictionary order', () => {
    expect(rankOf([1, 2, 3, 4, 5, 6, 7, 9, 8])).toBe(1n);
    expect(rankOf([1, 2, 3, 4, 5, 6, 8, 7, 9])).toBe(2n);
    expect(rankOf([2, 1, 3, 4, 5, 6, 7, 8, 9])).toBe(40320n);
  });

  it.each([3, 4, 5])('is undone by boardAt for random boards of size %i', (n) => {
    const random = seeded(n);
    for (let round = 0; round < 300; round++) {
      const board = randomBoard(n, random);
      expect(boardAt(rankOf(board)!, n)).toEqual(board);
    }
  });

  it('numbers all 362880 boards of size 3 in dictionary order, each read back to its number', () => {
    // One check at the end, not two for each board: the checks, not the numbering, are what takes the time.
    const wrong: bigint[] = [];
    let before = '';
    for (let rank = 0n; rank < boardCount(3); rank++) {
      const board = boardAt(rank, 3)!;
      const digits = board.join('');
      if (!(before < digits) || rankOf(board) !== rank) wrong.push(rank);
      before = digits;
    }
    expect(wrong).toEqual([]);
  });

  it('refuses what is not a board or not a number on the grid', () => {
    expect(rankOf([1, 2, 3, 4, 5, 6, 7, 8, 8])).toBeNull();
    expect(rankOf([1, 2, 3, 4, 5, 6, 7, 8])).toBeNull();
    expect(rankOf([1, 2, 3, 4, 5, 6, 7, 8, 10])).toBeNull();
    expect(rankOf([])).toBeNull();
    expect(rankOf('no' as never)).toBeNull();
    expect(boardAt(-1n, 5)).toBeNull();
    expect(boardAt(boardCount(5), 5)).toBeNull();
    expect(boardAt(0n, 0)).toBeNull();
    expect(boardAt(1.5 as never, 3)).toBeNull();
  });
});

describe('the stored key of a number', () => {
  it.each([
    [3, 6],
    [4, 14],
    [5, 26],
    [6, 42],
    [7, 63],
    [8, 90],
  ])('is as wide as the last number on size %i', (n, width) => {
    expect(keyWidth(n)).toBe(width);
    expect(rankKey(0n, n)).toBe('0'.repeat(width));
  });

  it('pads with zeros and reads back', () => {
    expect(rankKey(0n, 5)).toBe('00000000000000000000000000');
    expect(rankKey(LAST_5, 5)).toBe('15511210043330985983999999');
    expect(rankKey(1234n, 3)).toBe('001234');
    expect(rankFromKey('001234')).toBe(1234n);
    expect(rankFromKey(rankKey(LAST_5, 5)!)).toBe(LAST_5);
  });

  it('sorts as text in the order of the numbers', () => {
    const random = seeded(7);
    const ranks = Array.from({ length: 200 }, () => rankOf(randomBoard(5, random))!);
    const byNumber = [...ranks].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const byText = [...ranks].sort((a, b) => {
      const [keyA, keyB] = [rankKey(a, 5)!, rankKey(b, 5)!];
      return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
    });
    expect(byText).toEqual(byNumber);
  });

  it('refuses a number out of range and a key that does not read', () => {
    expect(rankKey(-1n, 5)).toBeNull();
    expect(rankKey(boardCount(5), 5)).toBeNull();
    expect(rankFromKey('')).toBeNull();
    expect(rankFromKey('12ab')).toBeNull();
    expect(rankFromKey('-00001')).toBeNull();
    expect(rankFromKey('1234')).toBeNull(); // not the width of any size
    expect(rankFromKey('999999')).toBeNull(); // the right width for size 3, but past its last number
    expect(rankFromKey(5 as never)).toBeNull();
  });
});
