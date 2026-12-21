// What 25! boards is like, for someone who does not do sums: the ladder from a thousand to a septillion, and things to
// set the number beside. Every figure is worked out here in whole numbers (bigint) from a named constant, and every
// constant says where it comes from. A figure that is an estimate in its source is marked as one. Pure.
import { UNIVERSE_YEARS } from './estimate';
import { grouped, inWords, type Scientific, scientific, writtenText } from './figures';

/** Seconds in a year of 365.2425 days, the calendar's average. */
export const YEAR_SECONDS = 31_556_952n;
/** People on Earth: about 8.2 billion in 2025 (United Nations, World Population Prospects 2024). */
export const PEOPLE = 8_200_000_000n;
/** The last dinosaurs died out about 66 million years ago (International Chronostratigraphic Chart: end of the Cretaceous, 66.0 Ma). */
export const DINOSAURS_YEARS = 66_000_000n;
/** Grains of sand on all the world's beaches: about 7.5 × 10^18, an estimate (University of Hawaii, widely quoted). */
export const SAND_GRAINS = 75n * 10n ** 17n;
/** Ants on Earth: about 20 quadrillion, an estimate (Schultheiss et al., PNAS 2022). */
export const ANTS = 20n * 10n ** 15n;
/** Stars in the observable universe: estimates run from about 10^22 to 10^24 (European Space Agency). */
export const STARS_FEWEST = 10n ** 22n;
export const STARS_MOST = 10n ** 24n;
/** Water in the oceans: about 1.338 billion cubic kilometres (USGS Water Science School), in millilitres (10^15 to a km³). */
export const OCEAN_ML = 1_338_000_000n * 10n ** 15n;
/** A drop is 0.05 millilitres, 20 to the millilitre (the metric drop used in medicine). */
export const DROPS_PER_ML = 20n;
/** Atoms in a grown-up's body: about 7 × 10^27, an estimate for 70 kg (Freitas, Nanomedicine, vol. I, 1999). */
export const BODY_ATOMS = 7n * 10n ** 27n;
/** A sheet of ordinary 80 g/m² office paper is about 0.1 mm thick: in nanometres. */
export const SHEET_NM = 100_000n;
/** An A4 sheet is 0.0623725 m², so at 80 g/m² it weighs 4.99 g: in milligrams. */
export const SHEET_MG = 4_990n;
/** A light year in metres, exactly (International Astronomical Union). */
export const LIGHT_YEAR_M = 9_460_730_472_580_800n;
/** The Milky Way is about 100,000 light years across, an estimate (NASA). */
export const MILKY_WAY_LY = 100_000n;
/** The Moon's mass: 7.346 × 10^22 kg (NASA Moon Fact Sheet), in milligrams. */
export const MOON_MG = 7_346n * 10n ** 19n * 1_000_000n;

/** A thing to set the number beside: a figure in words, one plain sentence, and the sum behind it. */
export interface Reference {
  id: string;
  /** The figure in words, short enough for a tile: "1.89 quadrillion". */
  figure: string;
  /** What the figure is of: "boards for every person on Earth". */
  label: string;
  /** One sentence a ten-year-old can read. */
  text: string;
  /** The sum, written out for anyone who wants it. */
  maths: string;
  /** True when a constant is an estimate in its source. */
  estimate: boolean;
}

/** n/d in words, three significant figures: 1.89 quadrillion. Below a million it is digits: 1,550. */
export const wordsOf = (n: bigint, d: bigint): string => words(scientific(n, d)!);

/** A count in full while it is small enough to read at a glance, in words after that: 15,512, then 15.5 million. */
export const countWords = (value: bigint): string =>
  value < 1_000_000n ? grouped(value) : wordsOf(value, 1n);

/** A value in words, as wordsOf, without zeros that only pad it: 91, not 91.0. */
export function words(value: Scientific): string {
  const text = value.exp >= 3 && value.exp < 6 ? grouped(writtenText(value)) : inWords(value);
  return text.replace(/\.(\d*?)0+\b/, (_, kept: string) => (kept ? '.' + kept : ''));
}

/** A number in words with "a" for one of a name: "a thousand", "15.5 septillion". */
export function spoken(value: Scientific): string {
  const text = inWords(value);
  return /^1 [a-z]/.test(text) ? 'a' + text.slice(1) : text;
}

/** The things to set the boards beside, for `possible` boards (25! on 5 by 5). */
export function references(possible: bigint): Reference[] {
  const all = wordsOf(possible, 1n);
  const everyoneYears = scientific(possible, PEOPLE * YEAR_SECONDS)!;
  const everyoneWhole = possible / (PEOPLE * YEAR_SECONDS);
  const spare = DINOSAURS_YEARS - everyoneWhole;
  const stackNm = possible * SHEET_NM;
  const lightYearNm = LIGHT_YEAR_M * 1_000_000_000n;
  return [
    {
      id: 'people',
      figure: wordsOf(possible, PEOPLE),
      label: 'boards for every person on Earth',
      text: `Share them out and each of the ${wordsOf(PEOPLE, 1n)} people on Earth gets about ${wordsOf(possible, PEOPLE)} boards.`,
      maths: `${all} ÷ ${wordsOf(PEOPLE, 1n)} people`,
      estimate: false,
    },
    {
      id: 'everyone',
      figure: `${words(everyoneYears)} years`,
      label: 'for everyone on Earth to deal them, one a second each',
      text:
        `If every person on Earth dealt one board a second, day and night, it would take them about ${words(everyoneYears)} years.` +
        (spare > 0n
          ? ` Starting when the dinosaurs died out, they would have finished about ${wordsOf(spare, 1n)} years ago.`
          : ''),
      maths: `${all} ÷ (${wordsOf(PEOPLE, 1n)} × ${wordsOf(YEAR_SECONDS, 1n)} seconds a year)`,
      estimate: false,
    },
    {
      id: 'big-bang',
      figure: `1 in ${wordsOf(possible, UNIVERSE_YEARS * YEAR_SECONDS)}`,
      label: 'dealt, at one a second since the universe began',
      text: `Deal one board a second since the universe began and you would have dealt about 1 in every ${wordsOf(possible, UNIVERSE_YEARS * YEAR_SECONDS)} of them.`,
      maths: `${all} ÷ (${wordsOf(UNIVERSE_YEARS, 1n)} years × ${wordsOf(YEAR_SECONDS, 1n)} seconds)`,
      estimate: false,
    },
    {
      id: 'ants',
      figure: wordsOf(possible, ANTS),
      label: 'boards for every ant on Earth',
      text: `There are about ${wordsOf(ANTS, 1n)} ants on Earth. Each one would get about ${wordsOf(possible, ANTS)} boards.`,
      maths: `${all} ÷ ${wordsOf(ANTS, 1n)} ants`,
      estimate: true,
    },
    {
      id: 'sand',
      figure: wordsOf(possible, SAND_GRAINS),
      label: 'boards for every grain of sand on every beach',
      text: `Give every grain of sand on every beach its own pile, and each pile holds about ${wordsOf(possible, SAND_GRAINS)} boards.`,
      maths: `${all} ÷ ${wordsOf(SAND_GRAINS, 1n)} grains`,
      estimate: true,
    },
    {
      id: 'stars',
      figure: `${wordsOf(possible, STARS_MOST)} to ${wordsOf(possible, STARS_FEWEST)}`,
      label: 'boards for every star in the universe',
      text: `Every star in the universe could have somewhere between ${wordsOf(possible, STARS_MOST)} and ${wordsOf(possible, STARS_FEWEST)} boards. Nobody has counted the stars.`,
      maths: `${all} ÷ between ${wordsOf(STARS_FEWEST, 1n)} and ${wordsOf(STARS_MOST, 1n)} stars`,
      estimate: true,
    },
    {
      id: 'stack',
      figure: `${wordsOf(possible * SHEET_NM, lightYearNm)} light years`,
      label: 'tall, printed one to a sheet of paper',
      text:
        `Print each board on a sheet of paper and the pile would be about ${wordsOf(stackNm, lightYearNm)} light years tall.` +
        (stackNm > MILKY_WAY_LY * lightYearNm ? ' That is taller than the Milky Way is wide.' : ''),
      maths: `${all} sheets × 0.1 mm, in light years`,
      estimate: false,
    },
    {
      id: 'moon',
      figure: `${wordsOf(possible * SHEET_MG, MOON_MG)} Moons`,
      label: 'is what all that paper would weigh',
      text: `All that paper, one A4 sheet a board, would weigh about as much as ${wordsOf(possible * SHEET_MG, MOON_MG)} Moons.`,
      maths: `${all} sheets × 4.99 g ÷ the Moon's ${wordsOf(MOON_MG / 1_000_000n, 1n)} kg`,
      estimate: false,
    },
    {
      id: 'oceans',
      figure: `${wordsOf(OCEAN_ML * DROPS_PER_ML, possible)} drops`,
      label: 'of sea water for every board',
      text: `The sea wins. It holds more drops of water than there are boards: about ${wordsOf(OCEAN_ML * DROPS_PER_ML, possible)} for each one.`,
      maths: `${wordsOf(OCEAN_ML, 10n ** 15n)} km³ of sea × 20 drops a millilitre ÷ ${all}`,
      estimate: false,
    },
    {
      id: 'you',
      figure: `${wordsOf(BODY_ATOMS, possible)} times`,
      label: 'more atoms in you than there are boards',
      text: `You win too. A grown-up is made of about ${wordsOf(BODY_ATOMS, possible)} times more atoms than there are boards.`,
      maths: `${wordsOf(BODY_ATOMS, 1n)} atoms ÷ ${all}`,
      estimate: true,
    },
  ];
}

/** One step of the ladder from a thousand up: its name, its size and how long counting to it takes. */
export interface Rung {
  name: string;
  /** The number itself. */
  value: bigint;
  /** How long counting to it takes at one a second, in words: "11.6 days". */
  counting: string;
}

/** A length of time in seconds, in the unit a person would use: 16.7 minutes, 11.6 days, 31.7 thousand years. */
export function duration(seconds: bigint): string {
  if (seconds < 3_600n) return `${wordsOf(seconds, 60n)} minutes`;
  if (seconds < 172_800n) return `${wordsOf(seconds, 3_600n)} hours`;
  if (seconds < YEAR_SECONDS) return `${wordsOf(seconds, 86_400n)} days`;
  return `${wordsOf(seconds, YEAR_SECONDS)} years`;
}

export const RUNG_NAMES = [
  'thousand',
  'million',
  'billion',
  'trillion',
  'quadrillion',
  'quintillion',
  'sextillion',
  'septillion',
] as const;

/** A thousand, a million and on up to a septillion: each a thousand of the one before. */
export function ladder(): Rung[] {
  return RUNG_NAMES.map((name, step) => {
    const value = 1000n ** BigInt(step + 1);
    return { name, value, counting: duration(value) };
  });
}
