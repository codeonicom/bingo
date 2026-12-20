// The rules for a nudge and a reaction. Plain functions with nothing from Cloudflare in them, so they can be
// tested alone. Neither is stored or changes the game; the room (room.ts) only passes them on.
//
// The limits are kept in the note on the socket of the player who receives the signal. A sleeping room forgets
// its memory but not that note, and the sender cannot get rid of it by reconnecting.
import { type Game, nudgeAt, onFirstMoveClock, type Seat, turnStart } from '../shared/game';
import { isReaction } from '../shared/reactions';

/**
 * What a socket remembers: whose seat it holds (none until it joins), the network address it connected from, kept
 * only to hold to the per-minute limits and never stored anywhere else, and what has been sent to that player lately.
 */
export interface SocketNote {
  seat: Seat | null;
  address?: string;
  nudges?: { turn: string; count: number; at: number };
  reactedAt?: number;
}

/** Nudges 10 seconds apart for the first three of a turn, then once a minute. */
const NUDGE_GAP_MS = 10_000;
const NUDGE_LATER_GAP_MS = 60_000;
const NUDGES_AT_THE_FIRST_GAP = 3;
/** One reaction from a sender in this long. */
export const REACTION_GAP_MS = 2000;

/**
 * Seat `from` nudges the other player, whose socket's note is `note`. Returns the new note for that socket and when
 * the next nudge is possible; a message to show the sender when it is refused; or null to drop it without a word, for
 * a game or a turn that has just gone by.
 */
export function nudge(
  game: Game,
  from: Seat,
  note: SocketNote,
  now: number
): { note: SocketNote; nextAt: number } | string | null {
  if (game.phase !== 'playing' || game.turn === from) return null;
  if (game.pause) return 'The game is paused.';
  const began = turnStart(game);
  if (began === null || now < nudgeAt(began, onFirstMoveClock(game)))
    return 'Give them a little longer.';
  const turn = game.round + ':' + game.called.length;
  const before = note.nudges?.turn === turn ? note.nudges : null;
  if (
    before &&
    now < before.at + (before.count < NUDGES_AT_THE_FIRST_GAP ? NUDGE_GAP_MS : NUDGE_LATER_GAP_MS)
  )
    return 'You can nudge again in a moment.';
  const count = (before?.count ?? 0) + 1;
  const wait = count < NUDGES_AT_THE_FIRST_GAP ? NUDGE_GAP_MS : NUDGE_LATER_GAP_MS;
  return { note: { ...note, nudges: { turn, count, at: now } }, nextAt: now + wait };
}

/** A reaction to the player whose socket's note is `note`. Returns the new note, or null to drop it: not in the list, or too soon. */
export function reaction(note: SocketNote, id: unknown, now: number): SocketNote | null {
  if (!isReaction(id)) return null;
  if (note.reactedAt !== undefined && now < note.reactedAt + REACTION_GAP_MS) return null;
  return { ...note, reactedAt: now };
}
