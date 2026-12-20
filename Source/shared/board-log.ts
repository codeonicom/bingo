// The log of every board a game dealt or accepted in a round. The pure game writes it; the room reads it when
// the round ends (worker/board-batch.ts) and sends it on to the database. Nothing here knows about the network.
import type { Game, Seat } from './game';
import type { Board } from './rules';

export type BoardHow = 'dealt' | 'jumbled' | 'pattern' | 'edited' | 'placed';

/** The most boards one seat can have logged in a round: 1 dealt, 20 jumbles, 9 patterns and 1 final edit. */
export const SEAT_BOARD_CAP = 31;
/** The most boards one room can have logged, across all its rounds. */
export const ROOM_BOARD_CAP = 300;

export interface BoardLogEntry {
  seat: Seat;
  round: number;
  board: Board;
  how: BoardHow;
  /** Set for 'pattern', and for 'edited' when the base was a pattern. */
  pattern: string | null;
  at: number;
  /** Set when the round ends counted: this was the seat's board in a counted game. */
  played: boolean;
}

const sameBoard = (a: Board, b: Board): boolean => a.every((number, index) => number === b[index]);

/** The entry a seat already has this round for a board, if it has one. */
export function findLogged(game: Game, seat: Seat, board: Board): BoardLogEntry | undefined {
  return (game.boardLog ?? []).find(
    (entry) => entry.seat === seat && entry.round === game.round && sameBoard(entry.board, board)
  );
}

/**
 * Logs a board a seat was given or handed in, once per seat per round: a board equal to one already logged
 * for that seat in this round is the same entry, and nothing is added. Returns the entry, or null when a cap
 * says it is not logged. A cap only ever stops the logging; it never refuses the move that made the board.
 */
export function logBoard(
  game: Game,
  seat: Seat,
  board: Board,
  how: BoardHow,
  pattern: string | null,
  now: number
): BoardLogEntry | null {
  const log = (game.boardLog ??= []);
  const mine = log.filter((entry) => entry.seat === seat && entry.round === game.round);
  const same = findLogged(game, seat, board);
  if (same) return same;
  if (mine.length >= SEAT_BOARD_CAP || (game.boardsLogged ?? 0) >= ROOM_BOARD_CAP) return null;
  const entry: BoardLogEntry = {
    seat,
    round: game.round,
    board: [...board],
    how,
    pattern,
    at: now,
    played: false,
  };
  log.push(entry);
  game.boardsLogged = (game.boardsLogged ?? 0) + 1;
  return entry;
}

/**
 * Ends the round's log: when the game finished counted (a win, a draw, a resignation or a forfeit), each seat's
 * final board is marked as played; a game called off, or one that never started, marks none. Returns the
 * entries and empties the log, so a round is settled once however often this is called.
 */
export function settleLog(game: Game): BoardLogEntry[] {
  const entries = game.boardLog ?? [];
  game.boardLog = [];
  const counted = game.phase === 'finished' && game.result && game.result.reason !== 'abandoned';
  if (counted)
    for (const seat of [0, 1] as const) {
      const board = game.players[seat]?.board;
      const final = entries.find(
        (entry) => entry.seat === seat && board && sameBoard(entry.board, board)
      );
      if (final) final.played = true;
    }
  return entries;
}
