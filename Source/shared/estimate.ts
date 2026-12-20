// When the index would be finished, at the rate it has gone so far. Whole numbers throughout (bigint): the boards there
// could be have 26 digits. Pure.
import { type Scientific, scientific } from './figures';

const DAY_MS = 86_400_000n;
/** A year of 365.2425 days, the calendar's average. */
const YEAR_MS = 31_556_952_000n;
/** About how old the universe is, and about how long the Sun has left, in years. */
export const UNIVERSE_YEARS = 13_800_000_000n;
export const SUN_YEARS = 5_000_000_000n;
/**
 * Seeing every board by dealing at random takes about N × ln N deals (the coupon collector's problem), which for
 * N = 25! is about 58 × N: ln 25! is 58.0.
 */
export const RANDOM_FACTOR = 58n;

/** A length of time, and how it compares with the age of the universe and the time the Sun has left. */
export interface Horizon {
  years: Scientific;
  universe: Scientific;
  sun: Scientific;
}

export interface Estimate {
  /** Days from the first board's day to now, at least 1. */
  days: Scientific;
  /** Different boards a day, so far. */
  perDay: Scientific;
  /** Time left if no board ever came up twice. */
  noRepeats: Horizon;
  /** Time left dealing at random, as the game does. */
  atRandom: Horizon;
}

/** years = numerator / denominator, set against the universe and the Sun. */
function horizon(numerator: bigint, denominator: bigint): Horizon {
  return {
    years: scientific(numerator, denominator)!,
    universe: scientific(numerator, denominator * UNIVERSE_YEARS)!,
    sun: scientific(numerator, denominator * SUN_YEARS)!,
  };
}

/**
 * The estimate from the different boards seen so far, out of all the boards there could be, over the time since the
 * first board's day (both in milliseconds). Null while there is no full day of data, no board, or nothing left to see.
 */
export function finishEstimate(input: {
  different: bigint;
  possible: bigint;
  firstDay: number;
  now: number;
}): Estimate | null {
  const { different, possible } = input;
  const elapsed = BigInt(Math.floor(input.now - input.firstDay));
  if (elapsed < DAY_MS || different <= 0n || different >= possible) return null;
  const rate = different * YEAR_MS; // boards a year, over `elapsed`
  return {
    days: scientific(elapsed, DAY_MS)!,
    perDay: scientific(different * DAY_MS, elapsed)!,
    noRepeats: horizon((possible - different) * elapsed, rate),
    atRandom: horizon(RANDOM_FACTOR * possible * elapsed, rate),
  };
}

/** The whole part of the square root, by Newton's method. */
function isqrt(value: bigint): bigint {
  if (value < 2n) return value;
  let guess = 1n << BigInt(Math.ceil(value.toString(2).length / 2));
  for (;;) {
    const next = (guess + value / guess) >> 1n;
    if (next >= guess) return guess;
    guess = next;
  }
}

/**
 * How many boards dealt at random it takes for an even chance that two of them are the same (the birthday problem):
 * about 1.1774 × the square root of the boards there could be, which for 25! is about 4.64 trillion.
 */
export function birthdayDeals(possible: bigint): Scientific | null {
  return scientific(isqrt(possible) * 11774n, 10_000n);
}
