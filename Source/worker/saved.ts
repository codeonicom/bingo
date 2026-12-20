// What a room keeps in storage, and how it is read back. Kept apart from
// room.ts so it can be tested without Cloudflare.
import { SETUP_GRACE_MS } from '../shared/builder';
import type { Game } from '../shared/game';
import type { AbandonNote } from './abandons-db';
import type { BoardBatch } from './board-batch';
import { FIRST_EPOCH } from './epoch';
import { type GameRecord, gameRecord } from './record';

/** A room is cleared this long after its last activity. */
export const DAY = 86_400_000;
/** The wait before the first retry of a record the database did not take; it doubles up to the maximum. */
export const RETRY_FIRST_MS = 10_000;
export const RETRY_MAX_MS = 3_600_000;

export interface Saved {
  game: Game;
  /** The address the room was made from, such as https://bingo.codeoni.com. */
  origin: string;
  lastActive: number;
  /** Random id of this room; codes are reused, this never is. A game's id will be `uid + ':' + round`. */
  uid: string;
  /**
   * Finished games not yet written to the database. A room saved before records existed has none of
   * these three fields, and reads as waiting for nothing.
   */
  pending?: GameRecord[];
  /**
   * Abandoned games not yet written: the one player charged for each (worker/abandon-queue.ts). They wait and retry
   * together with the records, on the same `retryAt` and `retries`. A room saved before has none.
   */
  abandons?: AbandonNote[];
  /** When the room tries the oldest pending record again; null until a write has failed. */
  retryAt?: number | null;
  retries?: number;
  /** The data generation the room was made under (worker/epoch.ts); a room saved before it reads as the first. */
  epoch?: number | null;
  /**
   * Boards of finished rounds not yet written, in batches (worker/board-batch.ts), with a retry state of their own
   * so neither the records nor these ever wait for the other. A room saved before has none of these three fields.
   */
  boardBatches?: BoardBatch[];
  boardRetryAt?: number | null;
  /** How many times in a row the oldest batch has failed to be written. */
  boardRetries?: number;
}

export function newSaved(
  game: Game,
  origin: string,
  now: number,
  epoch: number | null = FIRST_EPOCH
): Saved {
  return { game, origin, lastActive: now, uid: crypto.randomUUID(), epoch };
}

/**
 * Reads what storage returned. Null means nothing is stored. A room saved
 * before ids existed is given one, and `changed` says it must be written back.
 */
export function readSaved(raw: unknown): { saved: Saved; changed: boolean } | null {
  if (!raw) return null;
  const saved = raw as Saved;
  if (saved.uid) return { saved, changed: false };
  saved.uid = crypto.randomUUID();
  return { saved, changed: true };
}

/**
 * Keeps a record to be written. A record already waiting for the same game is replaced, in its place
 * in the queue: a game given up while the database was down and then finished is a finished game.
 * A record of a game given up never replaces one of a game that finished.
 */
export function queueRecord(saved: Saved, record: GameRecord): void {
  const pending = (saved.pending ??= []);
  const same = pending.findIndex((waiting) => waiting.id === record.id);
  if (same !== -1) {
    // The first record of a game given up stays: it has the boards of the round, which the log gave up with it.
    if (record.reason === 'abandoned') return;
    pending[same] = record;
    return;
  }
  if (!waiting(saved)) {
    saved.retryAt = null;
    saved.retries = 0;
  }
  pending.push(record);
}

/** The database has the record; forget it. With none left the back-off starts afresh. */
export function recordWritten(saved: Saved, id: string): void {
  saved.pending = (saved.pending ?? []).filter((waiting) => waiting.id !== id);
  settleBackoff(saved);
}

/** With nothing left to write, the back-off starts afresh. */
export function settleBackoff(saved: Saved): void {
  if (!waiting(saved)) {
    saved.retryAt = null;
    saved.retries = 0;
  }
}

/** A write failed: try again after 10 s, then 20 s, 40 s and so on, never more than an hour apart. */
export function recordFailed(saved: Saved, now: number): void {
  saved.retries = (saved.retries ?? 0) + 1;
  saved.retryAt = now + retryDelay(saved.retries);
}

/** The wait after the given number of failures in a row. */
export const retryDelay = (failures: number): number =>
  Math.min(RETRY_FIRST_MS * 2 ** (failures - 1), RETRY_MAX_MS);

/** A record or an abandoned game waits for the database; they share one retry state. */
export const waiting = (saved: Saved): boolean =>
  (saved.pending?.length ?? 0) > 0 || (saved.abandons?.length ?? 0) > 0;
const boardsWaiting = (saved: Saved): boolean => (saved.boardBatches?.length ?? 0) > 0;

/**
 * The one alarm serves every purpose, so it is set to the earliest of: the end of the turn, the
 * next retries, and the day the room is cleared. While a record or a batch waits the clean-up time is left out:
 * the room cannot be cleared yet, and a time already past would wake it again and again. A record
 * queued but never tried (the room was stopped in between) is tried 10 s after it was saved.
 */
export function nextAlarmAt(saved: Saved): number {
  // A Build room's setup clock is acted on a little after the deadline the players see (shared/builder.ts).
  const grace = saved.game.phase === 'placing' ? SETUP_GRACE_MS : 0;
  const times = [(saved.game.deadline ?? Infinity) + grace];
  if (waiting(saved)) times.push(saved.retryAt ?? saved.lastActive + RETRY_FIRST_MS);
  if (boardsWaiting(saved)) {
    const retry = saved.boardRetryAt ?? saved.lastActive + RETRY_FIRST_MS;
    // While a game is being played the batches wait for the round to end, or for the room to be idle a day.
    times.push(saved.game.phase === 'playing' ? Math.max(retry, saved.lastActive + DAY) : retry);
  }
  if (!waiting(saved) && !boardsWaiting(saved)) times.push(saved.lastActive + DAY);
  return Math.min(...times);
}

/** A room may delete itself a day after its last activity, but never while a game record or a batch of boards waits. */
export function mayDelete(saved: Saved, now: number): boolean {
  return now >= saved.lastActive + DAY && !waiting(saved) && !boardsWaiting(saved);
}

/**
 * Keeps the record of the game as it stands (finished, or given up), to be stored with the game. With
 * no database (a preview) nothing is kept: a record nobody can write would wait for ever, and the
 * room could never delete itself.
 */
export function keepRecord(saved: Saved, now: number, hasDatabase: boolean): void {
  if (!hasDatabase) return;
  const record = gameRecord(saved.game, saved.uid, now);
  if (record) queueRecord(saved, record);
}
