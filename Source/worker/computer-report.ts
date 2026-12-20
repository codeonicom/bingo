// Checks a browser's report of a game against the computer, which was played entirely in that browser.
import type { PlayerAccount, Result, Seat } from '../shared/game';
import { isValidBoard, outcome, score } from '../shared/rules';
import { checkBoardLogs, dealtLogs } from './computer-boards';
import type { BoardStep, GameRecord, SeatRecord } from './record';

export const COMPUTER_GAMES_PER_HOUR = 60;

const SIZE = 5;
const byHand = (how: string): boolean => how === 'edited' || how === 'placed';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SIX_HOURS = 6 * 3_600_000;
const CANNOT_READ = 'That game report could not be read.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** True when the calls make a legal game ending as `result` says: it is not over before the last call. */
function fitsCalls(boards: [number[], number[]], called: number[], result: Result): boolean {
  const ends = (count: number) => {
    const soFar = called.slice(0, count);
    return outcome([score(boards[0], soFar, SIZE), score(boards[1], soFar, SIZE)], SIZE);
  };
  for (let count = 1; count < called.length; count++) if (ends(count)) return false;
  if (result.reason === 'forfeit' || result.reason === 'resign')
    return result.winner === 1 && !ends(called.length);
  const last = ends(called.length);
  return last !== null && last.winner === result.winner && last.reason === result.reason;
}

/**
 * The record to keep, or a message when the report is not a game that could have been played.
 * Computer games are trusted only for counting. These checks stop a typo, not a determined cheat,
 * and that cheat only moves their own computer line.
 */
export function checkComputerReport(
  input: unknown,
  player: { account: PlayerAccount; name: string },
  now: number
): GameRecord | string {
  if (!isRecord(input)) return CANNOT_READ;
  const { id, startedAt, word, boards, called, result } = input;
  if (typeof id !== 'string' || !UUID.test(id) || word !== 'BINGO') return CANNOT_READ;
  if (
    !Array.isArray(boards) ||
    boards.length !== 2 ||
    !isValidBoard(boards[0], SIZE) ||
    !isValidBoard(boards[1], SIZE)
  )
    return CANNOT_READ;
  if (
    !Array.isArray(called) ||
    called.length > SIZE * SIZE ||
    !called.every((n) => Number.isInteger(n) && n >= 1 && n <= SIZE * SIZE) ||
    new Set(called).size !== called.length
  )
    return CANNOT_READ;
  if (!isRecord(result) || (result.winner !== 0 && result.winner !== 1 && result.winner !== null))
    return CANNOT_READ;
  const reason = result.reason;
  if (reason !== 'win' && reason !== 'draw' && reason !== 'forfeit' && reason !== 'resign')
    return CANNOT_READ;
  const claimed: Result = { winner: result.winner, reason };
  if (!fitsCalls([boards[0], boards[1]], called as number[], claimed)) return CANNOT_READ;

  // A tab opened before the builder reached the computer game sends no log: its two boards were dealt.
  const steps = checkBoardLogs(
    input.boardLogs === undefined ? dealtLogs([boards[0], boards[1]]) : input.boardLogs,
    [boards[0], boards[1]]
  );
  if (!steps) return CANNOT_READ;

  const seat = (seatNumber: Seat, account: PlayerAccount | null, name: string): SeatRecord => {
    const path: BoardStep[] = steps[seatNumber];
    const [, how, pattern] = path.at(-1)!;
    return {
      account,
      name,
      outcome: claimed.winner === null ? 'draw' : claimed.winner === seatNumber ? 'win' : 'loss',
      board: boards[seatNumber] as number[],
      boardHow: how,
      boardPattern: pattern,
      boardPath: path,
      edited: byHand(how) ? null : 0, // as a room records it: 0 for a board as the game gave it; unknown for one built by hand
    };
  };
  return {
    id: 'c:' + id,
    mode: 'computer',
    fill: byHand(steps[0].at(-1)![1]) ? 'manual' : 'random', // 'manual' only for a board the player made by hand, so the figures on boards placed by hand keep their meaning
    word: 'BINGO',
    called: called as number[],
    reason: claimed.reason,
    winnerSeat: claimed.winner,
    finishedAt: now,
    startedAt:
      typeof startedAt === 'number' &&
      Number.isFinite(startedAt) &&
      startedAt >= now - SIX_HOURS &&
      startedAt <= now
        ? startedAt
        : null,
    seats: [seat(0, player.account, player.name), seat(1, null, 'Computer')],
    dealtIn: 'browser',
  };
}
