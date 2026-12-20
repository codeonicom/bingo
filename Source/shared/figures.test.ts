import { describe, expect, it } from 'vitest';
import { grouped, inWords, percentOf, scientific, scientificText, writtenText } from './figures';
import { boardCount } from './rank';

const ALL = boardCount(5);

describe('grouping', () => {
  it('groups digits in threes from the right', () => {
    expect(grouped(0n)).toBe('0');
    expect(grouped(999n)).toBe('999');
    expect(grouped(1000n)).toBe('1,000');
    expect(grouped(1234567)).toBe('1,234,567');
    expect(grouped(ALL)).toBe('15,511,210,043,330,985,984,000,000');
    expect(grouped(ALL.toString())).toBe('15,511,210,043,330,985,984,000,000');
  });
});

describe('significant digits', () => {
  it('rounds half up and says when it rounded', () => {
    expect(scientific(1n, 3n)).toEqual({ digits: '333', exp: -1, exact: false });
    expect(scientific(2n, 3n)).toEqual({ digits: '667', exp: -1, exact: false });
    expect(scientific(1n, 8n)).toEqual({ digits: '125', exp: -1, exact: true });
    expect(scientific(1000n, 1n)).toEqual({ digits: '100', exp: 3, exact: true });
    expect(scientific(12345n, 1n)).toEqual({ digits: '123', exp: 4, exact: false });
    expect(scientific(12355n, 1n)).toEqual({ digits: '124', exp: 4, exact: false });
  });
  it('carries into the next power of ten', () => {
    expect(scientific(9996n, 10n)).toEqual({ digits: '100', exp: 3, exact: false });
    expect(scientific(99999n, 100000n)).toEqual({ digits: '100', exp: 0, exact: false });
  });
  it('has nothing to give for zero', () => {
    expect(scientific(0n, 5n)).toBeNull();
    expect(scientific(5n, 0n)).toBeNull();
  });
  it('works at the size of 25!', () => {
    expect(scientific(ALL, 1n)).toEqual({ digits: '155', exp: 25, exact: false });
    expect(scientific(1n, ALL)).toEqual({ digits: '645', exp: -26, exact: false });
  });
});

describe('the share of all boards, with every zero', () => {
  it('writes 1,000 boards as the design says', () => {
    const share = percentOf(1000n, ALL);
    expect(share.text).toBe('0.00000000000000000000645');
    expect(share.lead).toBe('0.00000000000000000000');
    expect(share.rest).toBe('645');
    expect(share.exact).toBe(false);
  });
  it('gives the exact zeros for one board and for most of them', () => {
    expect(percentOf(1n, ALL).text).toBe('0.00000000000000000000000645');
    expect(percentOf(ALL - 1n, ALL).text).toBe('100');
    expect(percentOf(ALL / 3n, ALL).text).toBe('33.3');
  });
  it('is 0 for nothing and 100 for everything, both exact', () => {
    expect(percentOf(0n, ALL)).toEqual({ lead: '', rest: '0', text: '0', exact: true });
    expect(percentOf(ALL, ALL)).toEqual({ lead: '', rest: '100', text: '100', exact: true });
    expect(percentOf(1n, 2n)).toMatchObject({ text: '50', exact: true });
    expect(percentOf(1n, 8n)).toMatchObject({ text: '12.5', exact: true });
  });
  it('never turns into exponent notation or loses a zero', () => {
    for (let zeros = 0; zeros < 30; zeros++) {
      const text = percentOf(1n, 10n ** BigInt(zeros + 3)).text;
      expect(text).toMatch(/^0\.0*1$/);
      expect(text.length).toBe(2 + zeros + 1);
    }
  });
});

describe('sizes in words', () => {
  const words = (n: bigint, d = 1n) => inWords(scientific(n, d)!);
  it('names the size up to the decillions', () => {
    expect(words(425n)).toBe('425');
    expect(words(42_500n)).toBe('42.5 thousand');
    expect(words(1_000_000n)).toBe('1 million');
    expect(words(12_300_000_000n)).toBe('12.3 billion');
    expect(words(42_500n * 10n ** 15n)).toBe('42.5 quintillion');
    expect(words(10n ** 33n)).toBe('1 decillion');
  });
  it('writes a size beyond the names in scientific form, and a small one in full', () => {
    expect(words(425n * 10n ** 38n)).toBe('4.25 × 10^40');
    expect(scientificText(scientific(425n * 10n ** 38n, 1n)!)).toBe('4.25 × 10^40');
    expect(words(425n, 10_000n)).toBe('0.0425');
    expect(writtenText(scientific(1234n, 100n)!)).toBe('12.3');
  });
});
