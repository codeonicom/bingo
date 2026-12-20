// Reading a board's number from text: the address's `/boards/NUMBER`, what a visitor types or pastes, and the
// `rank` the API is asked for. Pure; a number that does not read is refused with a reason, never an exception.
import { boardAt, boardCount, keyWidth, rankFromKey, rankKey } from './rank';

/** Why text is not a board number. */
export type Refusal = 'empty' | 'negative' | 'fraction' | 'letters' | 'too-big';

export type NumberRead = { ok: true; rank: bigint; key: string } | { ok: false; why: Refusal };

/** Longer than this cannot be a number of any board size (the longest has 90 digits), so it is not read as one. */
const MAX_DIGITS = 100;

/**
 * The number in these digits, with or without leading zeros, on an n by n grid; null when it is not digits or
 * is past the last board. This is the strict reading the API uses.
 */
export function rankFromDigits(digits: string, n: number): bigint | null {
  if (typeof digits !== 'string' || !/^[0-9]+$/.test(digits) || digits.length > MAX_DIGITS)
    return null;
  const bare = digits.replace(/^0+(?=[0-9])/, '');
  if (bare.length > keyWidth(n)) return null;
  const rank = rankFromKey(bare.padStart(keyWidth(n), '0'));
  return rank !== null && boardAt(rank, n) !== null ? rank : null;
}

/** Thousands separators people paste in: commas, spaces of every kind, underscores and apostrophes. */
const SEPARATORS = /[\s,_'\u2019\u00a0\u202f\u2009]/g;

/**
 * What a visitor typed or pasted. Thousands separators (commas, spaces, underscores, apostrophes, and dots in groups
 * of three) and leading zeros are fine; anything else that is not a whole number from 0 to the last board is refused
 * with the reason, so the page can say what to do.
 */
export function readBoardNumber(text: string, n: number): NumberRead {
  let cleaned = text.replace(SEPARATORS, '');
  if (cleaned === '') return { ok: false, why: 'empty' };
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) cleaned = cleaned.replaceAll('.', '');
  if (/^[-\u2212]\d/.test(cleaned)) return { ok: false, why: 'negative' };
  if (/^\d*\.\d+$/.test(cleaned)) return { ok: false, why: 'fraction' };
  if (!/^\d+$/.test(cleaned)) return { ok: false, why: 'letters' };
  const bare = cleaned.replace(/^0+(?=\d)/, '');
  if (bare.length > MAX_DIGITS || BigInt(bare) >= boardCount(n))
    return { ok: false, why: 'too-big' };
  const rank = BigInt(bare);
  return { ok: true, rank, key: rankKey(rank, n)! };
}
