// What a game leaves behind once it is over (or given up): one plain record that
// the history store can write. Pure, so it can be tested without a room.
import {
  type BoardHow,
  type Fill,
  type Game,
  type PlayerAccount,
  RULES_VERSION,
  type Seat,
  type Starts,
  TURN_SECONDS,
  type TurnSeconds,
} from '../shared/game';
import type { Mode, Reason, SeatOutcome } from '../shared/history';
import { rankKey, rankOf } from '../shared/rank';
import type { Board } from '../shared/rules';
import type { MoveEntry } from '../shared/turn-timing';

/** One board a seat went through in the round: its number as text, how it was made, and the pattern if any. */
export type BoardStep = [rank: string, how: BoardHow, pattern: string | null];

export interface SeatRecord {
  account: PlayerAccount | null;
  name: string;
  outcome: SeatOutcome;
  board: Board | null;
  /** How the board played was made, from the round's log; null when it is not there (a room saved before the log). */
  boardHow?: BoardHow | null;
  boardPattern?: string | null;
  /** Every board this seat went through in the round, in order; the last is the board played. */
  boardPath?: BoardStep[] | null;
  /** Cells that differ from the last board the server gave this seat; 0 for a board as it was dealt. */
  edited?: number | null;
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
  // What a replay needs. Left out of a game reported by a browser, which is stored with none of them.
  rules?: number;
  starts?: Starts;
  turnSeconds?: TurnSeconds;
  /** Who made the first call; null when the round never started playing. */
  firstSeat?: Seat | null;
  /** One entry per call, in the order of `called`; null when the round began before they were kept. */
  moves?: MoveEntry[] | null;
  dealtIn?: 'server' | 'browser';
}

/**
 * Describes the finished game, or null when it is not worth keeping: fewer than two players, or no account
 * in either seat, or a game not finished, or a game called off. A game called off is not a game: it leaves no
 * record, only an abandon for the one player charged (worker/abandon-queue.ts). `uid` names the room for good, so
 * the id stays the same however often the same round is offered.
 */
export function gameRecord(game: Game, uid: string, now: number): GameRecord | null {
  const [first, second] = game.players;
  if (!first || !second || !(first.account || second.account)) return null;

  if (game.phase !== 'finished' || !game.result || game.result.reason === 'abandoned') return null;
  const { reason, winner: winnerSeat } = game.result;

  const outcomeOf = (seat: Seat): SeatOutcome => {
    if (winnerSeat === null) return 'draw';
    return winnerSeat === seat ? 'win' : 'loss';
  };
  const seatRecord = (player: typeof first, seat: Seat): SeatRecord => ({
    account: player.account ?? null,
    name: player.name,
    outcome: outcomeOf(seat),
    board: player.board ? [...player.board] : null,
    ...boardDetails(game, seat),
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
    rules: RULES_VERSION,
    starts: game.starts,
    turnSeconds: game.turnSeconds ?? TURN_SECONDS,
    firstSeat: first.board && second.board ? game.firstTurn : null,
    moves: game.moves && game.moves.length === game.called.length ? game.moves : null,
    dealtIn: 'server',
  };
}

/**
 * How this seat's board was made and the boards it went through, from the round's log (see shared/board-log.ts).
 * The log holds each board once, so a board the seat came back to (a pattern chosen again) is put at the end of the
 * path again: the last step is always the board played.
 */
function boardDetails(game: Game, seat: Seat): Partial<SeatRecord> {
  const path: BoardStep[] = [];
  const board = game.players[seat]?.board;
  let played: BoardStep | null = null;
  let how: BoardHow | null = null;
  for (const entry of game.boardLog ?? []) {
    const rank = entry.seat === seat && entry.round === game.round ? rankOf(entry.board) : null;
    const key = rank === null ? null : rankKey(rank, game.n);
    if (key === null) continue;
    path.push([key, entry.how, entry.pattern]);
    if (board && entry.board.every((number, index) => number === board[index])) {
      played = [key, entry.how, entry.pattern];
      how = entry.how;
    }
  }
  if (played && path.at(-1)![0] !== played[0]) path.push(played);
  return {
    boardHow: how,
    boardPattern: played?.[2] ?? null,
    boardPath: path.length ? path : null,
    edited: game.edits?.[seat] ?? (how === 'dealt' ? 0 : null),
  };
}
