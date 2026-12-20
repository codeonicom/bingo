// The boards of a game against the computer. They were dealt, jumbled and built in the player's browser, so the server
// takes nothing on trust that it can work out for itself: a board's pattern is whatever `patternOf` says it is, a board
// that is a named pattern was not dealt by chance, the logs are held to the builder's own caps, and the played board is
// the last of its seat's log. A log that fails any of that refuses the whole report, as any other bad report is. What
// cannot be checked (whether a board was really dealt at random, in a browser) is why these boards are kept apart, as
// `browser`, in every figure the index gives.
import { JUMBLES_PER_ROUND } from '../shared/builder';
import { type BoardHow, type BoardLogEntry, SEAT_BOARD_CAP } from '../shared/board-log';
import type { BoardLogged } from '../shared/messages';
import { PATTERNS, patternOf } from '../shared/patterns';
import { boardAt, keyWidth, rankFromKey, rankKey, rankOf } from '../shared/rank';
import type { Board } from '../shared/rules';
import { type BoardBatch, wholeBatch } from './board-batch';
import type { BoardStep } from './record';

const SIZE = 5;
const HOWS: readonly string[] = ['dealt', 'jumbled', 'pattern', 'edited', 'placed'];
/** The player's log can hold this many boards, the computer's one: the builder's caps for a round. */
const LOG_CAPS = [SEAT_BOARD_CAP, 1] as const;
/** The most of each kind the builder can log in a round. A board built by hand is one entry whether it was edited or placed. */
const MOST_OF: Record<BoardHow, number> = {
  dealt: 1,
  jumbled: JUMBLES_PER_ROUND,
  pattern: PATTERNS.length,
  edited: 1,
  placed: 1,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The step for one logged board, as the server will keep it, or null when it cannot be one. */
function stepOf(item: unknown): { step: BoardStep; board: Board } | null {
  if (!isObject(item)) return null;
  const { rank, how, pattern } = item;
  if (typeof rank !== 'string' || rank.length !== keyWidth(SIZE)) return null;
  if (typeof how !== 'string' || !HOWS.includes(how)) return null;
  if (pattern !== null && typeof pattern !== 'string') return null;
  const number = rankFromKey(rank);
  const board = number === null ? null : boardAt(number, SIZE);
  if (!board) return null;
  // The label is the server's: the browser may only say what the server finds true.
  const named = patternOf(board);
  if (pattern !== named) return null;
  const chance = how === 'dealt' || how === 'jumbled';
  // A named pattern is never dealt by chance, and a board labelled a pattern must be one.
  if ((how === 'pattern' && named === null) || (chance && named !== null)) return null;
  return { step: [rank, how as BoardHow, named], board };
}

/** One seat's steps, or null when the log is not one a round could have made. */
function stepsOf(log: unknown, cap: number, played: Board): BoardStep[] | null {
  if (!Array.isArray(log) || log.length < 1 || log.length > cap) return null;
  const steps: BoardStep[] = [];
  const kinds = new Map<string, number>();
  for (const item of log) {
    const read = stepOf(item);
    if (!read) return null;
    const [rank, how] = read.step;
    // A board is logged once a round, so a repeat is a lie about how many were made.
    if (steps.some((step) => step[0] === rank)) return null;
    const kind = how === 'placed' ? 'edited' : how;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    if (kinds.get(kind)! > MOST_OF[kind as BoardHow]) return null;
    steps.push(read.step);
  }
  return steps.at(-1)![0] === rankKey(rankOf(played)!, SIZE) ? steps : null;
}

/** The computer is dealt one board and uses it: nothing else. */
const computersOwn = (steps: BoardStep[]): boolean =>
  steps.length === 1 && steps[0]![1] === 'dealt';

/** What a tab with no builder reports: each played board, as dealt. */
export const dealtLogs = (boards: [Board, Board]): [BoardLogged[], BoardLogged[]] =>
  boards.map((board) => [
    { rank: rankKey(rankOf(board)!, SIZE)!, how: 'dealt' as const, pattern: patternOf(board) },
  ]) as [BoardLogged[], BoardLogged[]];

/** The two seats' steps, kept in the record, or null to refuse the report. */
export function checkBoardLogs(
  logs: unknown,
  boards: [Board, Board]
): [BoardStep[], BoardStep[]] | null {
  if (!Array.isArray(logs) || logs.length !== 2) return null;
  const mine = stepsOf(logs[0], LOG_CAPS[0], boards[0]);
  const computers = stepsOf(logs[1], LOG_CAPS[1], boards[1]);
  return mine && computers && computersOwn(computers) ? [mine, computers] : null;
}

/** The board batch of a checked report, under the report's own id: every board once, the last of each seat played. Its day is the server's, never the browser's. */
export function computerBatch(
  id: string,
  steps: readonly [BoardStep[], BoardStep[]],
  now: number
): BoardBatch {
  const entries: BoardLogEntry[] = steps.flatMap((seatSteps, seat) =>
    seatSteps.map(([rank, how, pattern], index) => ({
      seat: seat as 0 | 1,
      round: 1,
      board: boardAt(rankFromKey(rank)!, SIZE)!,
      how,
      pattern,
      at: now,
      played: index === seatSteps.length - 1,
    }))
  );
  return wholeBatch(id, entries, SIZE, now, 'browser');
}
