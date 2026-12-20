// Fair random choices from the platform's cryptographic generator, which Workers, browsers and Node all have.

import type { Random } from './rules';

/** Fills the list with random 32-bit numbers. Tests pass their own. */
export type FillRandom = (words: Uint32Array) => unknown;

const WORD_VALUES = 2 ** 32;

const cryptoFill: FillRandom = (words) => crypto.getRandomValues(words);

/**
 * A whole number from 0 up to, not including, n (1 up to 2^32), every one equally likely.
 * Draws that land in the uneven tail at the top are thrown away, so there is no modulo bias.
 */
export function randomBelow(n: number, fill: FillRandom = cryptoFill): number {
  const limit = WORD_VALUES - (WORD_VALUES % n);
  const word = new Uint32Array(1);
  do fill(word);
  while (word[0] >= limit);
  return word[0] % n;
}

/**
 * A whole number from 0 up to, not including, n, from the given source, or from the cryptographic
 * generator when there is none. The rules call this so a test can still pass a seeded source.
 */
export function below(random: Random | undefined, n: number): number {
  return random ? Math.floor(random() * n) : randomBelow(n);
}
