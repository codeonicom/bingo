// Who is charged an abandon when a game is abandoned. The owner's rule: only the player who stopped responding, never
// the one left waiting; and when nobody can be shown to have stopped responding, nobody. The game is always waiting
// on exactly one player (the one whose turn it is or, while placing, the one not yet placed), so that is who is
// charged, even if the other has gone too. Pure and kept apart from game.ts, which takes its answers from here.
import type { Game, Seat } from './game';

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** Who made each call is known for this round. A room saved before `calledBy` existed has none, and cannot be told. */
const knowsMoves = (game: Game): boolean => (game.calledBy?.length ?? 0) === game.called.length;

const hasMoved = (game: Game, seat: Seat): boolean => (game.calledBy ?? []).includes(seat);

/** The first-move clock of a person ran out: the player whose first move it was. */
export function chargedForFirstMove(game: Game): Seat | null {
  return knowsMoves(game) && !hasMoved(game, game.turn) ? game.turn : null;
}

/**
 * "Call this game off?" before both players have moved. When the caller was left waiting on a player who has not
 * moved and is to move, that player is charged. In any other case (the caller is the one to move, or the other has moved)
 * the caller walked away from a player who was there, and is charged. A game against the computer charges nobody.
 */
export function chargedForCallOff(game: Game, caller: Seat): Seat | null {
  if (game.solo || !knowsMoves(game)) return null;
  const waitedOn = other(caller);
  return game.turn === waitedOn && !hasMoved(game, waitedOn) ? waitedOn : caller;
}

/**
 * The room is cleared a day after its last change with the round unfinished. While placing, the player who has not
 * placed, when exactly one has; with neither placed, nobody was left waiting by someone else. While playing, the
 * player whose turn it was, unless the game was paused (the pause ends by itself, so this is not expected) or
 * who made each call is not known.
 */
export function chargedForClear(game: Game): Seat | null {
  if (game.phase === 'placing') {
    const [first, second] = game.players;
    if (!first || !second || !first.board === !second.board) return null;
    return first.board ? 1 : 0;
  }
  if (game.phase === 'playing') return game.pause || !knowsMoves(game) ? null : game.turn;
  return null;
}
