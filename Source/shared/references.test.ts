import { describe, expect, it } from 'vitest';
import { boardCount } from './rank';
import {
  BODY_ATOMS,
  countWords,
  duration,
  ladder,
  LIGHT_YEAR_M,
  MILKY_WAY_LY,
  MOON_MG,
  OCEAN_ML,
  PEOPLE,
  references,
  SHEET_MG,
  SHEET_NM,
  spoken,
  wordsOf,
  YEAR_SECONDS,
} from './references';
import { scientific } from './figures';

const ALL = boardCount(5);
const byId = Object.fromEntries(references(ALL).map((reference) => [reference.id, reference]));

describe('words for big numbers', () => {
  it('says 25! as 15.5 septillion, worked out, not written in', () => {
    expect(wordsOf(ALL, 1n)).toBe('15.5 septillion');
    expect(wordsOf(boardCount(4), 1n)).toBe('20.9 trillion');
  });
  it('writes a count in full below a million, and in words after', () => {
    expect(countWords(0n)).toBe('0');
    expect(countWords(15_512n)).toBe('15,512');
    expect(countWords(15_511_211n)).toBe('15.5 million');
  });
  it('keeps digits below a million, and says "a" for one of a name', () => {
    expect(wordsOf(1550n, 1n)).toBe('1,550');
    expect(wordsOf(164_000n, 1n)).toBe('164,000');
    expect(wordsOf(15n, 1n)).toBe('15');
    expect(spoken(scientific(1000n, 1n)!)).toBe('a thousand');
    expect(spoken(scientific(10n ** 24n, 1n)!)).toBe('a septillion');
    expect(spoken(scientific(ALL, 1n)!)).toBe('15.5 septillion');
  });
});

describe('the ladder', () => {
  it('climbs from a thousand to a septillion, a thousand at a step', () => {
    const rungs = ladder();
    expect(rungs.map((rung) => rung.name)).toEqual([
      'thousand',
      'million',
      'billion',
      'trillion',
      'quadrillion',
      'quintillion',
      'sextillion',
      'septillion',
    ]);
    rungs.slice(1).forEach((rung, step) => expect(rung.value).toBe(rungs[step].value * 1000n));
    expect(rungs[7].value).toBe(10n ** 24n);
  });
  it('says how long counting to each takes at one a second', () => {
    expect(ladder().map((rung) => rung.counting)).toEqual([
      '16.7 minutes',
      '11.6 days',
      '31.7 years',
      '31.7 thousand years'.replace('31.7 thousand', '31,700'),
      '31.7 million years',
      '31.7 billion years',
      '31.7 trillion years',
      '31.7 quadrillion years',
    ]);
  });
  it('picks a unit a person would use', () => {
    expect(duration(59n)).toBe('0.983 minutes');
    expect(duration(7_200n)).toBe('2 hours');
    expect(duration(172_800n)).toBe('2 days');
    expect(duration(YEAR_SECONDS)).toBe('1 years');
  });
});

describe('the references', () => {
  it('are ten, each with a sentence, a sum, and estimates marked', () => {
    expect(Object.keys(byId)).toHaveLength(10);
    for (const reference of Object.values(byId)) {
      expect(reference.text).toMatch(/\.$/);
      expect(reference.text).not.toMatch(/NaN|undefined|!/);
      expect(reference.maths).toContain('15.5 septillion');
    }
    expect(
      Object.values(byId)
        .filter((reference) => reference.estimate)
        .map((reference) => reference.id)
    ).toEqual(['ants', 'sand', 'stars', 'you']);
  });
  it('shares them out: about 1.89 quadrillion each, not a billion each', () => {
    expect(ALL / PEOPLE).toBe(1_891_610_980_894_022n);
    expect(byId.people.figure).toBe('1.89 quadrillion');
    expect(byId.people.text).toBe(
      'Share them out and each of the 8.2 billion people on Earth gets about 1.89 quadrillion boards.'
    );
  });
  it('has everyone on Earth dealing one a second for about 59.9 million years, less than since the dinosaurs', () => {
    expect(ALL / (PEOPLE * YEAR_SECONDS)).toBe(59_942_765n);
    expect(byId.everyone.figure).toBe('59.9 million years');
    expect(byId.everyone.text).toContain('they would have finished about 6.06 million years ago.');
  });
  it('deals one a second since the Big Bang and gets 1 in 35.6 million', () => {
    expect(byId['big-bang'].figure).toBe('1 in 35.6 million');
  });
  it('counts ants, sand and stars as the estimates they are', () => {
    expect(byId.ants.figure).toBe('776 million');
    expect(byId.sand.figure).toBe('2.07 million');
    expect(byId.stars.figure).toBe('15.5 to 1,550');
  });
  it('piles the paper past the width of the Milky Way, and weighs it at about one Moon', () => {
    const pile = ALL * SHEET_NM;
    expect(pile > MILKY_WAY_LY * LIGHT_YEAR_M * 1_000_000_000n).toBe(true);
    expect(byId.stack.figure).toBe('164,000 light years');
    expect(byId.stack.text).toContain('taller than the Milky Way is wide');
    expect((ALL * SHEET_MG) / MOON_MG).toBe(1n);
    expect(byId.moon.figure).toBe('1.05 Moons');
  });
  it('lets the sea and the reader win', () => {
    expect(OCEAN_ML * 20n > ALL).toBe(true);
    expect(byId.oceans.figure).toBe('1.73 drops');
    expect(BODY_ATOMS > ALL).toBe(true);
    expect(byId.you.figure).toBe('451 times');
  });
  it('leaves out a claim that is not true for a smaller board', () => {
    const small = Object.fromEntries(references(boardCount(4)).map((r) => [r.id, r]));
    expect(small.stack.text).not.toContain('Milky Way');
  });
});
