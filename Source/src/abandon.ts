// What a game called off means for the player looking at it. Only the one player who stopped responding is
// charged, and only when they have an account to count it on; the player who was left waiting is never blamed.
import type { RoomState } from '../shared/messages';

export function abandonLine(state: RoomState): string {
  const charged = state.result?.by === state.you && state.players[state.you]?.account != null;
  return charged ? 'This counts as an abandoned game for you.' : 'This does not count against you.';
}
