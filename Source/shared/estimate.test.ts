import { describe, expect, it } from 'vitest';
import { birthdayDeals, finishEstimate, RANDOM_FACTOR } from './estimate';
import { inWords } from './figures';
import { boardCount } from './rank';

const ALL = boardCount(5);
const DAY = 86_400_000;
const FIRST = 1_800_000_000_000 - (1_800_000_000_000 % DAY);
const at = (days: number) => FIRST + days * DAY;
const estimate = (different: bigint, days: number) =>
  finishEstimate({ different, possible: ALL, firstDay: FIRST, now: at(days) });

describe('the finish estimate', () => {
  it('waits for a full day of data, and for a board', () => {
    expect(estimate(1000n, 0)).toBeNull();
    expect(
      finishEstimate({ different: 1000n, possible: ALL, firstDay: FIRST, now: at(1) - 1 })
    ).toBeNull();
    expect(estimate(0n, 5)).toBeNull();
    expect(estimate(ALL, 5)).toBeNull();
    expect(estimate(1000n, 1)).not.toBeNull();
  });
  it('is about 42 billion billion years at 1,000 boards a day, as the design says', () => {
    const found = estimate(1000n, 1)!;
    expect(found.days).toEqual({ digits: '100', exp: 0, exact: true });
    expect(inWords(found.perDay)).toBe('1 thousand');
    expect(found.noRepeats.years).toMatchObject({ digits: '425', exp: 19 });
    expect(inWords(found.noRepeats.years)).toBe('42.5 quintillion');
  });
  it('sets each against the age of the universe and the time the Sun has left', () => {
    const { noRepeats } = estimate(1000n, 1)!;
    // 4.25e19 years / 13.8e9 and / 5e9
    expect(noRepeats.universe).toMatchObject({ digits: '308', exp: 9 });
    expect(noRepeats.sun).toMatchObject({ digits: '849', exp: 9 });
  });
  it('takes about 58 times longer dealing at random', () => {
    const found = estimate(1000n, 1)!;
    expect(RANDOM_FACTOR).toBe(58n);
    expect(found.atRandom.years).toMatchObject({ digits: '246', exp: 21 });
    expect(found.atRandom.universe).toMatchObject({ digits: '178', exp: 11 });
  });
  it('divides the boards by the days, not by the days it was last looked at', () => {
    const found = estimate(3000n, 3)!;
    expect(found.days).toEqual({ digits: '300', exp: 0, exact: true });
    expect(found.perDay).toMatchObject({ digits: '100', exp: 3 });
    expect(found.noRepeats.years).toMatchObject({ digits: '425', exp: 19 });
  });
  it('counts a part of a day in the rate, not only whole days', () => {
    const found = finishEstimate({
      different: 1500n,
      possible: ALL,
      firstDay: FIRST,
      now: FIRST + 1.5 * DAY,
    })!;
    expect(found.days).toEqual({ digits: '150', exp: 0, exact: true });
    expect(found.perDay).toMatchObject({ digits: '100', exp: 3 });
  });
  it('stays exact at the size of the numbers (no floating point)', () => {
    // One board in a day: every digit of the answer comes from whole numbers.
    const one = estimate(1n, 1)!;
    expect(one.noRepeats.years).toMatchObject({ digits: '425', exp: 22 });
  });
});

describe('the birthday problem', () => {
  it('needs about 4.64 trillion random boards for an even chance of a repeat among all the boards', () => {
    expect(inWords(birthdayDeals(ALL)!)).toBe('4.64 trillion');
  });
  it('works out 1.1774 times the square root, to three digits: 10,000 boards need about 118', () => {
    expect(birthdayDeals(10_000n)).toMatchObject({ digits: '118', exp: 2 });
  });
  it('gives nothing for no boards', () => {
    expect(birthdayDeals(0n)).toBeNull();
  });
});
