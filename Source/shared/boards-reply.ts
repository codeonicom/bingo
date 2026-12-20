// What `GET /api/boards` answers (worker/boards-route.ts) and the page reads (src/BoardsPage.tsx). Nothing here
// names an account, a game or a room. Big numbers are decimal text, because JSON has no big integers. Times are
// days only (the start of a UTC day, in milliseconds), which is all the index keeps.
import type { BoardHow } from './board-log';
import { boardCount } from './rank';

/** The number line is shown in this many equal parts of the range, from board 0 to the last board. */
export const LINE_PARTS = 100;
/** The size the page shows. The API answers any size from 4 to 8. */
export const SHOWN_SIZE = 5;

export interface PlaceTotals {
  /** Boards dealt or accepted, counting every time. */
  seen: number;
  /** Different boards. */
  distinct: number;
  /** Different shapes: boards that are the same when turned or mirrored count once. */
  shapes: number;
  /** Boards of a game that counted. */
  played: number;
  how: Record<BoardHow, number>;
  patterns: Record<string, number>;
  /** LINE_PARTS counts, from the start of the range to its end: boards made by chance only. */
  line: number[];
  first: { rank: string; at: number } | null;
}

export interface BoardLookup {
  rank: string;
  serverTimes: number;
  browserTimes: number;
  /** The UTC day it was first seen, as YYYY-MM-DD, or null when it never has been. */
  firstDay: string | null;
  /** How many boards of its shape have been seen, itself included. */
  shapeSeen: number;
}

export interface BoardsReply {
  n: number;
  /** boardCount(n), as text. */
  possible: string;
  /** Boards the server dealt or accepted in a room. */
  server: PlaceTotals;
  /** Boards a game against the computer reported, kept apart: they are never added to the server's. */
  browser: PlaceTotals;
  lookup?: BoardLookup;
}

export const HOWS: readonly BoardHow[] = ['dealt', 'jumbled', 'pattern', 'edited', 'placed'];

export function emptyTotals(): PlaceTotals {
  return {
    seen: 0,
    distinct: 0,
    shapes: 0,
    played: 0,
    how: Object.fromEntries(HOWS.map((how) => [how, 0])) as Record<BoardHow, number>,
    patterns: {},
    line: new Array<number>(LINE_PARTS).fill(0),
    first: null,
  };
}

/** The reply for an index with nothing in it, which is also what a copy with no database gives. */
export function emptyReply(n: number): BoardsReply {
  return {
    n,
    possible: boardCount(n).toString(),
    server: emptyTotals(),
    browser: emptyTotals(),
  };
}
