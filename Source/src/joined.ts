// When to tell a player that the other one has arrived.
import type { RoomState } from '../shared/messages';

/**
 * True for the player who was in the room alone and now sees the other seat filled: the state before
 * has nobody there, the state after has. Not for a first state (nothing to compare with), and not
 * for the player who joined, who never saw the seat empty.
 */
export function otherJoined(before: RoomState | null, after: RoomState): boolean {
  if (!before || before.code !== after.code || before.you !== after.you) return false;
  const other = after.you === 0 ? 1 : 0;
  return before.players[other] === null && after.players[other] !== null;
}
