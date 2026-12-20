import { describe, expect, it } from 'vitest';
import { rankFromDigits, readBoardNumber } from './board-number';
import { boardCount } from './rank';

const LAST = (boardCount(5) - 1n).toString();
const ZERO_KEY = '0'.repeat(26);

describe('the strict reading, for the API', () => {
  it('reads digits with or without leading zeros', () => {
    expect(rankFromDigits('0', 5)).toBe(0n);
    expect(rankFromDigits('0'.repeat(26), 5)).toBe(0n);
    expect(rankFromDigits('00012', 5)).toBe(12n);
    expect(rankFromDigits(LAST, 5)).toBe(boardCount(5) - 1n);
    expect(rankFromDigits('0000' + LAST, 5)).toBe(boardCount(5) - 1n);
  });
  it('refuses anything else, so nothing but a board is ever looked up', () => {
    for (const bad of [
      '',
      ' 1',
      '1 ',
      '-1',
      '+1',
      '1.0',
      '1,000',
      '12a',
      '0x10',
      '１２',
      boardCount(5).toString(),
      '9'.repeat(27),
      '0'.repeat(150) + '5',
      '9'.repeat(5000),
    ])
      expect(rankFromDigits(bad, 5), JSON.stringify(bad.slice(0, 30))).toBeNull();
  });
  it('works for every size', () => {
    for (const n of [4, 5, 6, 7, 8]) {
      const last = boardCount(n) - 1n;
      expect(rankFromDigits(last.toString(), n)).toBe(last);
      expect(rankFromDigits(boardCount(n).toString(), n)).toBeNull();
    }
  });
});

describe('what a visitor types or pastes', () => {
  it('reads 0 as the first board, in its stored form', () => {
    expect(readBoardNumber('0', 5)).toEqual({ ok: true, rank: 0n, key: ZERO_KEY });
  });
  it('ignores leading zeros and thousands separators of every kind', () => {
    const last = { ok: true, rank: boardCount(5) - 1n, key: LAST };
    expect(readBoardNumber('00012', 5)).toMatchObject({ ok: true, rank: 12n });
    expect(readBoardNumber('15,511,210,043,330,985,983,999,999', 5)).toEqual(last);
    expect(readBoardNumber('15 511 210 043 330 985 983 999 999', 5)).toEqual(last);
    expect(readBoardNumber("15'511'210'043'330'985'983'999'999", 5)).toEqual(last);
    expect(readBoardNumber('15_511_210_043_330_985_983_999_999', 5)).toEqual(last);
    expect(readBoardNumber('15.511.210.043.330.985.983.999.999', 5)).toEqual(last);
    expect(readBoardNumber('15\u00a0511\u202f210 043 330 985 983 999 999', 5)).toEqual(last);
    expect(readBoardNumber('  1,000  ', 5)).toMatchObject({ ok: true, rank: 1000n });
    expect(readBoardNumber('1.000', 5)).toMatchObject({ ok: true, rank: 1000n });
  });
  it('says why it cannot read a number, one reason each', () => {
    const why = (text: string) => {
      const read = readBoardNumber(text, 5);
      return read.ok ? 'ok' : read.why;
    };
    expect(why('')).toBe('empty');
    expect(why('   ')).toBe('empty');
    expect(why('-5')).toBe('negative');
    expect(why('\u22125')).toBe('negative');
    expect(why('1.5')).toBe('fraction');
    expect(why('0.5')).toBe('fraction');
    expect(why('1.50')).toBe('fraction');
    expect(why('abc')).toBe('letters');
    expect(why('15e3')).toBe('letters');
    expect(why('0x1f')).toBe('letters');
    expect(why('+5')).toBe('letters');
    expect(why('12 and 3')).toBe('letters');
    expect(why(boardCount(5).toString())).toBe('too-big');
    expect(why('9'.repeat(300))).toBe('too-big');
    expect(why(LAST)).toBe('ok');
  });
});
