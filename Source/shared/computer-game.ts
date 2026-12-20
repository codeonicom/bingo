// A game against the computer starts like a Build room, with one difference: nobody is waiting, so there is no setup
// clock, and the computer puts its dealt board down at once. The player then builds theirs in the same builder a room
// uses. Boards are made here, in the browser, by the rules' own functions with the platform's cryptographic generator.
import { settleLog } from './board-log';
import { draftOf } from './builder';
import { computerReportFor } from './computer-report';
import { type Game, join, newGame, place, type Seat } from './game';
import type { ComputerReport } from './messages';
import type { Random } from './rules';

export const PLAYER: Seat = 0;
export const COMPUTER: Seat = 1;

/** The computer uses the board it was dealt (its log entry is reused, so the round logs one board for it). */
export function computerPlaces(game: Game, now: number, random?: Random): void {
  const dealt = draftOf(game, COMPUTER);
  if (dealt) place(game, COMPUTER, dealt.board, now, random);
}

/** A new game against the computer, waiting for the player to use a board. */
export function startComputerGame(name: string, now: number, random?: Random): Game {
  // 30 seconds, always: the timer would fire again and again with no deadline.
  const game = newGame('solo', {
    word: 'BINGO',
    fill: 'manual',
    starts: 'random',
    turnSeconds: 30,
  });
  game.solo = true; // before the players join: no setup clock, and the first turn has no 15-second limit
  join(game, 'me', name, now, random);
  join(game, 'computer', 'Computer', now, random);
  computerPlaces(game, now, random);
  return game;
}

/**
 * A round is over: the report to send, or null for a game called off, which is never reported (and so leaves no
 * boards). Either way the round's log is settled and the room's cap on boards started afresh, because each round
 * here is reported on its own.
 */
export function endRound(game: Game, id: string, startedAt: number): ComputerReport | null {
  const report =
    game.result?.reason === 'abandoned' ? null : computerReportFor(game, id, startedAt);
  settleLog(game);
  game.boardsLogged = 0;
  return report;
}
