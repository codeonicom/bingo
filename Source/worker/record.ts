// What a game leaves behind once it is over (or given up): one plain record that
// the history store can write. Pure, so it can be tested without a room.
import type { Fill, Game, PlayerAccount, Seat } from '../shared/game';
import type { Mode, Reason, SeatOutcome } from '../shared/history';
import type { Board } from '../shared/rules';

export interface SeatRecord {
  account: PlayerAccount | null;
  name: string;
  outcome: SeatOutcome;
  board: Board | null;
}

export interface GameRecord {
  id: string;
  startedAt: number | null;
  finishedAt: number;
  mode: Mode;
  word: string;
  fill: Fill;
  reason: Reason;
  winnerSeat: Seat | null;
  called: number[];
  seats: [SeatRecord, SeatRecord];
}

/**
 * Describes the game as it stands, or null when it is not worth keeping: fewer than
 * two players, or no account in either seat, or a game still waiting to start, or a finished
 * game that has no result. `uid` names the room for good, so the
 * id stays the same however often the same round is offered.
 */
export function gameRecord(game: Game, uid: string, now: number): GameRecord | null {
  const [first, second] = game.players;
  if (!first || !second || !(first.account || second.account)) return null;

  let reason: Reason;
  let winnerSeat: Seat | null = null;
  if (game.phase === 'finished' && game.result) {
    reason = game.result.reason;
    winnerSeat = game.result.winner;
  } else if (game.phase === 'placing' || game.phase === 'playing') {
    reason = 'abandoned';
  } else {
    return null;
  }

  const outcomeOf = (seat: Seat): SeatOutcome => {
    if (reason === 'abandoned') return 'abandoned';
    if (winnerSeat === null) return 'draw';
    return winnerSeat === seat ? 'win' : 'loss';
  };
  const seatRecord = (player: typeof first, seat: Seat): SeatRecord => ({
    account: player.account ?? null,
    name: player.name,
    outcome: outcomeOf(seat),
    board: player.board ? [...player.board] : null,
  });

  return {
    id: uid + ':' + game.round,
    startedAt: game.startedAt ?? null,
    finishedAt: now,
    mode: 'link',
    word: game.word,
    fill: game.fill,
    reason,
    winnerSeat,
    called: [...game.called],
    seats: [seatRecord(first, 0), seatRecord(second, 1)],
  };
}
