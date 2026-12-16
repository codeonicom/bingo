// What a room keeps in storage, and how it is read back. Kept apart from
// room.ts so it can be tested without Cloudflare.
import type { Game } from '../shared/game';

export interface Saved {
  game: Game;
  /** The address the room was made from, such as https://bingo.codeoni.com. */
  origin: string;
  lastActive: number;
  /** Random id of this room; codes are reused, this never is. A game's id will be `uid + ':' + round`. */
  uid: string;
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
