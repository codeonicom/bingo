// How long each call of a round took, kept as the game goes so a finished game can be replayed and studied.
// A move is [seat, ran_ms, flags]: ran_ms is the time the turn's clock was really running before the call,
// by the room's clock, not counting pauses (so it can run a little over the turn's length for a call the clock
// made, which flag 1 says). It is kept apart from `turnStartedAt`, which the screen uses and which a pause moves.
import type { Game, Seat } from './game';

export type MoveEntry = [seat: Seat, ranMs: number, flags: number];

export const MOVE_BY_CLOCK = 1;
export const MOVE_AFTER_PAUSE = 2;

/** A turn begins: the clock starts running from nothing. */
export function beginRun(game: Game, now: number): void {
  game.turnRunFrom = now;
  game.turnRanMs = 0;
  game.turnPaused = false;
}

/** The time the clock has run in this turn. A room saved before this was kept reads the turn as just begun. */
export function turnRunMs(game: Game, now: number): number {
  return (game.turnRanMs ?? 0) + Math.max(0, now - (game.turnRunFrom ?? game.turnStartedAt ?? now));
}

/** The turn is paused: what ran so far is kept. Call it before the pause is set. */
export function pauseRun(game: Game, now: number): void {
  game.turnRanMs = turnRunMs(game, now);
  game.turnPaused = true;
}

/** The pause ended and the clock runs again. */
export function resumeRun(game: Game, now: number): void {
  game.turnRunFrom = now;
}

/** Keeps the call just made by `seat`, in the order of `called`. */
export function noteMove(game: Game, seat: Seat, now: number, byClock: boolean): void {
  (game.moves ??= []).push([
    seat,
    turnRunMs(game, now),
    (byClock ? MOVE_BY_CLOCK : 0) | (game.turnPaused ? MOVE_AFTER_PAUSE : 0),
  ]);
}
