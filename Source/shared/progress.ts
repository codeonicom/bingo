// How far the index has got, in pictures a person can feel: the bar stretched to the Sun, the bar zoomed in a thousand
// times at a go, the milestones, the year it would be done and where a board sits on the line. Whole numbers (bigint)
// throughout, from the live counts; each works for 0, 1 and any count up to every board. Pure.
import { RANDOM_FACTOR } from './estimate';
import { type Scientific, scientific } from './figures';
import { RUNG_NAMES, words, wordsOf, YEAR_SECONDS } from './references';

/** From the Earth to the Sun: the astronomical unit, 149,597,870,700 m exactly (IAU 2012, Resolution B2), in picometres. */
export const SUN_PM = 149_597_870_700n * 10n ** 12n;
/** A hydrogen atom is about 106 picometres across: twice the Bohr radius, 52.9 pm (CODATA 2018). */
export const HYDROGEN_PM = 106n;
/** A bar's orange part counts as seen once it is this many hundredths of a percent of the bar: a quarter of one percent, a pixel or more on a phone. */
export const SEEN_AT = 25n;
/** The most a bar can be zoomed: a thousand times at a go, up to a septillion times. */
export const MOST_ZOOMS = RUNG_NAMES.length;

/**
 * With the bar stretched from the Earth to the Sun, how long the orange part would be, in hydrogen atoms laid side by
 * side. Null with no boards: there is no orange part.
 */
export const sunAtoms = (different: bigint, possible: bigint): Scientific | null =>
  scientific(different * SUN_PM, possible * HYDROGEN_PM);

/** The bar stretched from the Earth to the Sun, in one sentence: how long the orange part would be in hydrogen atoms. */
export function sunLine(different: bigint, possible: bigint): string {
  const boards = different > 0n ? different : 1n;
  const start = `Stretch this bar from here to the Sun and ${different > 0n ? 'the orange part' : 'one board'} would be`;
  const atoms = sunAtoms(boards, possible)!;
  if (atoms.exp >= 0) {
    const count = words(atoms);
    return `${start} about ${count} hydrogen ${count === '1' ? 'atom' : 'atoms'} long.`;
  }
  return `${start} about ${wordsOf(possible * HYDROGEN_PM, boards * SUN_PM)} times smaller than one hydrogen atom.`;
}

/** The share of the bar the orange part fills, in hundredths of a percent, zoomed in 1,000^zooms times: at most the whole bar. */
export function zoomedFill(different: bigint, possible: bigint, zooms: number): bigint {
  const fill = (different * 10_000n * 1000n ** BigInt(zooms)) / possible;
  return fill > 10_000n ? 10_000n : fill;
}

/** How many thousand-fold zooms make the orange part big enough to see; null when it never will be (no boards). */
export function zoomsToSee(different: bigint, possible: bigint): number | null {
  for (let zooms = 0; zooms <= MOST_ZOOMS; zooms++)
    if (zoomedFill(different, possible, zooms) >= SEEN_AT) return zooms;
  return null;
}

/** A milestone: one board in every thousand, million and so on, the boards it takes, and whether it is reached. */
export interface Milestone {
  /** "septillion": one board in every septillion of them. */
  name: string;
  need: bigint;
  reached: boolean;
}

/** The milestones from one in a septillion down to one in a thousand, then every board, the nearest first. */
export function milestones(different: bigint, possible: bigint): Milestone[] {
  const steps = RUNG_NAMES.map((name, step) => {
    const per = 1000n ** BigInt(step + 1);
    return { name, need: (possible + per - 1n) / per };
  }).reverse();
  return [...steps, { name: 'all', need: possible }].map((step) => ({
    ...step,
    reached: different >= step.need,
  }));
}

/** Seconds dealing every board takes at `perSecond`, as years. */
export const yearsAt = (possible: bigint, perSecond: bigint): Scientific =>
  scientific(possible, perSecond * YEAR_SECONDS)!;

/**
 * The year the last board turns up, dealing at random at the pace so far (`elapsed` milliseconds since the first
 * board's day), counted from `year`. Null with no boards or no time.
 */
export function finishYear(input: {
  different: bigint;
  possible: bigint;
  elapsed: bigint;
  year: number;
}): Scientific | null {
  const { different, possible, elapsed } = input;
  if (different <= 0n || elapsed <= 0n) return null;
  const yearMs = YEAR_SECONDS * 1000n;
  const years = (RANDOM_FACTOR * possible * elapsed) / (different * yearMs);
  return scientific(years + BigInt(input.year), 1n);
}

/** How far along the line from board 0 to the last board a board sits, in whole percent (0 to 99). */
export const placeOnLine = (rank: bigint, possible: bigint): number =>
  Number((rank * 100n) / possible);
