// What the browser tells the server about a finished game against the computer. It lives here, not in
// src/report.ts, so the server's tests can build one without pulling in browser-only code; src/report.ts re-exports it.
import type { Game } from './game';
import type { ComputerReport } from './messages';

export function computerReportFor(game: Game, id: string, startedAt: number): ComputerReport {
  return {
    id,
    startedAt,
    word: game.word,
    boards: [game.players[0]!.board!, game.players[1]!.board!],
    called: game.called,
    result: game.result!,
  };
}
