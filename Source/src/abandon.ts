// What a game called off means for the player looking at it. Only the one player who stopped responding is
// charged, and only when they have an account to count it on; the player who was left waiting is never blamed,
// and when nobody can be shown to have stopped responding the screen says nobody is charged.
import type { RoomState } from '../shared/messages';

export function abandonLine(state: RoomState): string {
  const by = state.result?.by;
  if (by !== 0 && by !== 1) return 'Nobody is charged for this game.';
  return by === state.you && state.players[state.you]?.account != null
    ? 'This counts as an abandoned game for you.'
    : 'This does not count against you.';
}
