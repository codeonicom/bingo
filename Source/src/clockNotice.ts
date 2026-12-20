// What a player is told, at the start of a game, when the setup clock ran out while they were building. It says what
// the room did (RoomState.boardByClock: it played its own draft) together with what this browser tried to send at the
// end, and is tied to the round it happened in so it never comes back in a later one.
import type { RoomState } from '../shared/messages';

/** What the builder sent when the clock was about to run out, and in which round. */
export interface LastSecond {
  round: number;
  /** The board on screen was not the board the room had (so the room's draft would have lost the changes). */
  differed: boolean;
  /** A half-placed board was completed at random before it was sent. */
  completed: boolean;
}

export function clockNotice(
  state: Pick<RoomState, 'phase' | 'round' | 'called' | 'boardByClock'>,
  sent: LastSecond | null
): string | null {
  if (state.phase !== 'playing' || state.called.length > 0) return null;
  const mine = sent && sent.round === state.round ? sent : null;
  if (state.boardByClock) {
    if (!mine) return 'Time ran out, so you are playing the board the room had for you.';
    return mine.differed
      ? 'Time ran out before your last changes reached the room, so you are playing the board it had for you.'
      : 'Time ran out, so you are playing the board you had on screen.';
  }
  if (!mine) return null;
  return mine.completed
    ? 'Time ran out, so the rest of your board was filled at random.'
    : 'Time ran out, so you are playing the board you had on screen.';
}
