// Who is charged an abandon when a game is abandoned. The owner's rule: only the player who stopped responding, never
// the one left waiting; and when nobody can be shown to have stopped responding, nobody. The game is always waiting
// on exactly one player (the one whose turn it is or, while placing, the one not yet placed), so that is who is
// charged, even if the other has gone too. Pure and kept apart from game.ts, which takes its answers from here.
import { FIRST_MOVE_SECONDS, type Game, type Seat } from './game';
import { turnRunMs } from './turn-timing';

const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** Who made each call is known for this round. A room saved before `calledBy` existed has none, and cannot be told. */
const knowsMoves = (game: Game): boolean => (game.calledBy?.length ?? 0) === game.called.length;

const hasMoved = (game: Game, seat: Seat): boolean => (game.calledBy ?? []).includes(seat);

/**
 * The first-move clock of a person ran out. The player to move is charged only when they began the round (their
 * join, last board or rematch started play, so they were there and then did not move). A player who had been
 * waiting when the round began is not charged, and neither is anyone in a room saved before `startedBy` was kept.
 */
export function chargedForFirstMove(game: Game): Seat | null {
  return knowsMoves(game) && !hasMoved(game, game.turn) && game.startedBy === game.turn
    ? game.turn
    : null;
}

/** Who has an open connection right now, and the room's clock, for a call-off. Without it nobody can be shown to have stopped responding. */
export interface Presence {
  connected: readonly [boolean, boolean];
  now: number;
}

/**
 * "Call this game off?" before both players have moved. Nobody is charged when the other player has no open
 * connection (the caller is the one who stayed), nor when it is the other player's first move and it has run for
 * less than the first-move time (the caller cannot hold a player to account for a move that was barely due), nor in a game
 * against the computer or a room where who moved cannot be told. The other player is charged only when it is their first
 * move and it has run for at least that long. In any other case (the caller is to move, or the other has moved) the
 * caller walked away from a player who was there, and is charged.
 */
export function chargedForCallOff(game: Game, caller: Seat, presence?: Presence): Seat | null {
  if (game.solo || !knowsMoves(game)) return null;
  const waitedOn = other(caller);
  if (presence && !presence.connected[waitedOn]) return null;
  if (game.turn === waitedOn && !hasMoved(game, waitedOn))
    return presence && turnRunMs(game, presence.now) >= FIRST_MOVE_SECONDS * 1000 ? waitedOn : null;
  return caller;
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
