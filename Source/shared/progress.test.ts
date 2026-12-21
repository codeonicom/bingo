import { describe, expect, it } from 'vitest';
import { words as inWords } from './references';
import {
  finishYear,
  milestones,
  MOST_ZOOMS,
  placeOnLine,
  sunAtoms,
  sunLine,
  yearsAt,
  zoomedFill,
  zoomsToSee,
} from './progress';
import { boardCount } from './rank';

const ALL = boardCount(5);
const YEAR_MS = 31_556_952_000n;

describe('the bar stretched to the Sun', () => {
  it('has no orange part with no boards', () => {
    expect(sunAtoms(0n, ALL)).toBeNull();
  });
  it('makes one board far thinner than an atom, and a million about 91 atoms', () => {
    // 149,597,870,700 m / 25! / 106 pm
    expect(sunAtoms(1n, ALL)).toMatchObject({ digits: '910', exp: -5 });
    expect(inWords(sunAtoms(1_000_000n, ALL)!)).toBe('91');
  });
  it('says it in a sentence, with one board standing in for none', () => {
    expect(sunLine(0n, ALL)).toBe(
      'Stretch this bar from here to the Sun and one board would be about 11,000 times smaller than one hydrogen atom.'
    );
    expect(sunLine(1000n, ALL)).toBe(
      'Stretch this bar from here to the Sun and the orange part would be about 11 times smaller than one hydrogen atom.'
    );
    expect(sunLine(11_000n, ALL)).toBe(
      'Stretch this bar from here to the Sun and the orange part would be about 1 hydrogen atom long.'
    );
    expect(sunLine(1_000_000n, ALL)).toContain('about 91 hydrogen atoms long.');
  });
  it('is the whole way to the Sun with every board', () => {
    expect(inWords(sunAtoms(ALL, ALL)!)).toBe('1.41 sextillion');
  });
});

describe('zooming in on the bar', () => {
  it('shows nothing at first, and the whole bar at most', () => {
    expect(zoomedFill(1000n, ALL, 0)).toBe(0n);
    expect(zoomedFill(ALL, ALL, 0)).toBe(10_000n);
    expect(zoomedFill(ALL, ALL, 3)).toBe(10_000n);
  });
  it('takes seven thousand-fold zooms to see 1,000 boards, and eight for one', () => {
    expect(zoomsToSee(1000n, ALL)).toBe(7);
    expect(zoomedFill(1000n, ALL, 7)).toBe(644n); // 6.44 percent of the bar
    expect(zoomsToSee(1n, ALL)).toBe(8);
    expect(zoomsToSee(ALL, ALL)).toBe(0);
  });
  it('never shows anything with no boards', () => {
    expect(zoomsToSee(0n, ALL)).toBeNull();
    expect(zoomedFill(0n, ALL, MOST_ZOOMS)).toBe(0n);
  });
});

describe('milestones', () => {
  it('start at one board in a septillion, 16 boards, and end at all of them', () => {
    const steps = milestones(0n, ALL);
    expect(steps.map((step) => [step.name, step.need])).toEqual([
      ['septillion', 16n],
      ['sextillion', 15_512n],
      ['quintillion', 15_511_211n],
      ['quadrillion', 15_511_210_044n],
      ['trillion', 15_511_210_043_331n],
      ['billion', 15_511_210_043_330_986n],
      ['million', 15_511_210_043_330_985_984n],
      ['thousand', 15_511_210_043_330_985_984_000n],
      ['all', ALL],
    ]);
    expect(steps.every((step) => !step.reached)).toBe(true);
  });
  it('are reached at exactly the count they need', () => {
    expect(milestones(15n, ALL)[0].reached).toBe(false);
    expect(milestones(16n, ALL)[0].reached).toBe(true);
    expect(milestones(15_512n, ALL).filter((step) => step.reached)).toHaveLength(2);
    expect(milestones(ALL, ALL).every((step) => step.reached)).toBe(true);
  });
});

describe('the finish', () => {
  it('takes about 492 billion years at a million a second', () => {
    expect(inWords(yearsAt(ALL, 1_000_000n))).toBe('492 billion');
  });
  it('is a year, dealing at random at the pace so far', () => {
    // 1,000 boards in a year: 58 × 25! / 1,000 years from now.
    const year = finishYear({ different: 1000n, possible: ALL, elapsed: YEAR_MS, year: 2027 });
    expect(inWords(year!)).toBe('900 sextillion');
    expect(finishYear({ different: 0n, possible: ALL, elapsed: YEAR_MS, year: 2027 })).toBeNull();
    expect(finishYear({ different: 5n, possible: ALL, elapsed: 0n, year: 2027 })).toBeNull();
  });
  it('is this year once every board is seen at once', () => {
    const year = finishYear({ different: ALL * 58n, possible: ALL, elapsed: YEAR_MS, year: 2027 });
    expect(inWords(year!)).toBe('2,030');
  });
});

describe('a place on the line', () => {
  it('runs from 0 to 99 percent', () => {
    expect(placeOnLine(0n, ALL)).toBe(0);
    expect(placeOnLine(ALL / 2n, ALL)).toBe(50);
    expect(placeOnLine(ALL - 1n, ALL)).toBe(99);
  });
});
