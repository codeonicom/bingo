// Exact figures for numbers too big for floating point, such as 25! (26 digits). Every count and every share of
// 25! is worked out in whole numbers (bigint) and written as text; nothing here touches a floating point number.
// Pure: no network, no page.

/** A value written as d.dd × 10^exp, to a fixed number of significant digits. */
export interface Scientific {
  /** The significant digits, the first never 0. */
  digits: string;
  exp: number;
  /** False when the digits are a rounding of the value. */
  exact: boolean;
}

/** The digits in groups of three from the right, split on commas: 15,511,210. */
export function grouped(value: bigint | number | string): string {
  const text = value.toString();
  return text.replace(/\B(?=(\d{3})+$)/g, ',');
}

/** n/d to `sig` significant digits (half rounded up); null for zero, which has no digits to give. */
export function scientific(n: bigint, d: bigint, sig = 3): Scientific | null {
  if (n <= 0n || d <= 0n) return null;
  const length = n.toString().length - d.toString().length;
  // n/d is between 10^(length-1) and 10^(length+1): which of the two decides the exponent.
  const power = (exp: number) => 10n ** BigInt(Math.abs(exp));
  const below = length >= 0 ? n < d * power(length) : n * power(length) < d;
  let exp = below ? length - 1 : length;
  const scale = sig - 1 - exp;
  const top = scale >= 0 ? n * power(scale) : n;
  const bottom = scale >= 0 ? d : d * power(scale);
  let rounded = (2n * top + bottom) / (2n * bottom);
  const exact = rounded * bottom === top;
  if (rounded.toString().length > sig) {
    rounded /= 10n;
    exp += 1;
  }
  return { digits: rounded.toString(), exp, exact };
}

/** The digits of an exact value without the zeros that only pad it. */
const trimmed = (value: Scientific): string =>
  value.exact ? value.digits.replace(/0+$/, '') || '0' : value.digits;

/** The value in full with every zero, split where the zeros end: 0.00000000000000000000645 is lead "0.00000000000000000000" and rest "645". */
export function written(value: Scientific): { lead: string; rest: string } {
  const digits = trimmed(value);
  if (value.exp < 0) return { lead: '0.' + '0'.repeat(-value.exp - 1), rest: digits };
  const whole = digits.padEnd(value.exp + 1, '0');
  const point = value.exp + 1;
  return {
    lead: '',
    rest: whole.slice(0, point) + (whole.length > point ? '.' + whole.slice(point) : ''),
  };
}

/** The value in full, as one piece of text. */
export function writtenText(value: Scientific): string {
  const { lead, rest } = written(value);
  return lead + rest;
}

const NAMES = [
  '',
  'thousand',
  'million',
  'billion',
  'trillion',
  'quadrillion',
  'quintillion',
  'sextillion',
  'septillion',
  'octillion',
  'nonillion',
  'decillion',
];

/** "4.25 × 10^19", for a size beyond the names above. */
export const scientificText = (value: Scientific): string =>
  `${value.digits[0]}${value.digits.length > 1 ? '.' + value.digits.slice(1) : ''} × 10^${value.exp}`;

/** A size in words: 425, 42.5 thousand, 42.5 quintillion. Beyond the names it is scientific, 4.25 × 10^40. */
export function inWords(value: Scientific): string {
  if (value.exp < 3) return writtenText(value);
  const name = NAMES[Math.floor(value.exp / 3)];
  if (name === undefined) return scientificText(value);
  const digits = trimmed(value);
  const point = (value.exp % 3) + 1;
  const whole = digits.padEnd(point, '0');
  return `${whole.slice(0, point)}${whole.length > point ? '.' + whole.slice(point) : ''} ${name}`;
}

/** count out of total, as a percentage to three significant digits with all its zeros. Zero is "0" and the whole is "100". */
export function percentOf(
  count: bigint,
  total: bigint
): { lead: string; rest: string; text: string; exact: boolean } {
  const value = scientific(count * 100n, total);
  if (value === null) return { lead: '', rest: '0', text: '0', exact: true };
  const { lead, rest } = written(value);
  return { lead, rest, text: lead + rest, exact: value.exact };
}
