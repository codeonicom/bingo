// What the browser tells the server about a finished game against the computer. It lives here, not in
// src/report.ts, so the server's tests can build one without pulling in browser-only code; src/report.ts re-exports it.
import type { BoardLogEntry } from './board-log';
import type { Game, Seat } from './game';
import type { BoardLogged, ComputerReport } from './messages';
import { patternOf } from './patterns';
import { rankKey, rankOf } from './rank';
import type { Board } from './rules';

const sameBoard = (a: Board, b: Board): boolean => a.every((number, index) => number === b[index]);

/** One seat's log as the report carries it: each board once, the board that was played last. */
function loggedFor(game: Game, seat: Seat): BoardLogged[] {
  const played = game.players[seat]!.board!;
  const mine = (game.boardLog ?? []).filter(
    (entry: BoardLogEntry) => entry.seat === seat && entry.round === game.round
  );
  const final = mine.find((entry) => sameBoard(entry.board, played));
  const order = final
    ? [...mine.filter((entry) => entry !== final), final]
    : [...mine, { board: played, how: 'placed' as const, pattern: patternOf(played) }];
  return order.map((entry) => ({
    rank: rankKey(rankOf(entry.board)!, game.n)!,
    how: entry.how,
    pattern: entry.pattern,
  }));
}

export function computerReportFor(game: Game, id: string, startedAt: number): ComputerReport {
  return {
    id,
    startedAt,
    word: game.word,
    boards: [game.players[0]!.board!, game.players[1]!.board!],
    called: game.called,
    result: game.result!,
    boardLogs: [loggedFor(game, 0), loggedFor(game, 1)],
  };
}
