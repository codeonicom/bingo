// Boards waiting for the database. When a round ends, the room turns the boards its game logged into batches of at
// most BATCH_SIZE, each holding the rank as text (not the board), which keeps what the room stores small. Pure,
// so it can be tested without a room or a database.
import type { BoardHow, BoardLogEntry } from '../shared/game';
import { boardCount, rankKey, rankOf } from '../shared/rank';
import { shapeOf } from '../shared/shape';
import { DAY } from './saved';

export const BATCH_SIZE = 10;
/** The number line is shown in this many parts, from 0 to the number of boards there are. */
export const LINE_BUCKETS = 100;

/**
 * Every time in the index is the start of its UTC day, in milliseconds. A sighting that carried the moment would
 * match a board to the game that dealt it by the time of day; the day does not.
 */
export const dayOf = (at: number): number => at - (at % DAY);

export type DealtIn = 'server' | 'browser';

export interface BoardDeal {
  rank: string;
  shape: string;
  /** Which hundredth of the number line the rank falls in; null for a board not made by chance. */
  line: number | null;
  /** The start of the UTC day it was seen. */
  at: number;
  how: BoardHow;
  pattern: string | null;
  played: boolean;
}

export interface BoardBatch {
  /** Random, and kept with the batch: a retry writes under the same id, so it counts once. */
  id: string;
  /** When the batch was made, in milliseconds, to know how old it is; the index gets only its day. */
  at: number;
  n: number;
  dealtIn: DealtIn;
  deals: BoardDeal[];
}

/** Only boards made by chance say anything about how the dealing spreads over the line. */
const byChance = (how: BoardHow): boolean => how === 'dealt' || how === 'jumbled';

function dealOf(entry: BoardLogEntry, n: number): BoardDeal | null {
  const rank = rankOf(entry.board);
  const shape = shapeOf(entry.board);
  const key = rank === null ? null : rankKey(rank, n);
  const shapeKey = shape === null ? null : rankKey(shape, n);
  if (rank === null || key === null || shapeKey === null) return null;
  return {
    rank: key,
    shape: shapeKey,
    line: byChance(entry.how) ? Number((rank * BigInt(LINE_BUCKETS)) / boardCount(n)) : null,
    at: dayOf(entry.at),
    how: entry.how,
    pattern: entry.pattern,
    played: entry.played,
  };
}

/** One batch holding every board of the log under the id given: a computer game's boards, written in the same transaction as its record. */
export function wholeBatch(
  id: string,
  entries: readonly BoardLogEntry[],
  n: number,
  now: number,
  dealtIn: DealtIn
): BoardBatch {
  return { id, at: now, n, dealtIn, deals: entries.flatMap((entry) => dealOf(entry, n) ?? []) };
}

/** The batches for a settled log. An entry that is not a board of this size is left out; it cannot be indexed. */
export function batchesOf(
  entries: readonly BoardLogEntry[],
  n: number,
  now: number,
  dealtIn: DealtIn = 'server'
): BoardBatch[] {
  const deals = entries.flatMap((entry) => dealOf(entry, n) ?? []);
  const batches: BoardBatch[] = [];
  for (let from = 0; from < deals.length; from += BATCH_SIZE)
    batches.push({
      id: crypto.randomUUID(),
      at: now,
      n,
      dealtIn,
      deals: deals.slice(from, from + BATCH_SIZE),
    });
  return batches;
}
