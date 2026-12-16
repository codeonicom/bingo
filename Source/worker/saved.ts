// What a room keeps in storage, and how it is read back. Kept apart from
// room.ts so it can be tested without Cloudflare.
import type { Game } from '../shared/game';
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
  /** When the room tries the oldest pending record again; null until a write has failed. */
  retryAt?: number | null;
  retries?: number;
}

export function newSaved(game: Game, origin: string, now: number): Saved {
  return { game, origin, lastActive: now, uid: crypto.randomUUID() };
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
    if (record.reason === 'abandoned' && pending[same]!.reason !== 'abandoned') return;
    pending[same] = record;
    return;
  }
  if (pending.length === 0) {
    saved.retryAt = null;
    saved.retries = 0;
  }
  pending.push(record);
}

/** The database has the record; forget it. With none left the back-off starts afresh. */
export function recordWritten(saved: Saved, id: string): void {
  saved.pending = (saved.pending ?? []).filter((waiting) => waiting.id !== id);
  if (saved.pending.length === 0) {
    saved.retryAt = null;
    saved.retries = 0;
  }
}

/** A write failed: try again after 10 s, then 20 s, 40 s and so on, never more than an hour apart. */
export function recordFailed(saved: Saved, now: number): void {
  saved.retries = (saved.retries ?? 0) + 1;
  saved.retryAt = now + Math.min(RETRY_FIRST_MS * 2 ** (saved.retries - 1), RETRY_MAX_MS);
}

const waiting = (saved: Saved): boolean => (saved.pending?.length ?? 0) > 0;

/**
 * The one alarm serves every purpose, so it is set to the earliest of: the end of the turn, the
 * next retry, and the day the room is cleared. While a record waits the clean-up time is left out:
 * the room cannot be cleared yet, and a time already past would wake it again and again. A record
 * queued but never tried (the room was stopped in between) is tried 10 s after it was saved.
 */
export function nextAlarmAt(saved: Saved): number {
  const times = [saved.game.deadline ?? Infinity];
  if (waiting(saved)) times.push(saved.retryAt ?? saved.lastActive + RETRY_FIRST_MS);
  else times.push(saved.lastActive + DAY);
  return Math.min(...times);
}

/** A room may delete itself a day after its last activity, but never while a game record waits. */
export function mayDelete(saved: Saved, now: number): boolean {
  return now >= saved.lastActive + DAY && !waiting(saved);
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
