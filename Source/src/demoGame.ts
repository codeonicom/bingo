// The example game on the home page: two boards, played out call by call. "You" go first, the
// calls alternate, and the game ends on the last call with you winning. demoGame.test.ts checks it.
import { type Board, completedLines } from '../shared/rules';

export const DEMO_N = 5;
export const DEMO_WORD = 'BINGO';
export const DEMO_OPPONENT = 'Robin';

export const demoGame = {
  you: [
    24, 9, 10, 14, 18, 8, 5, 11, 17, 3, 6, 19, 23, 12, 16, 4, 20, 21, 1, 15, 22, 2, 13, 7, 25,
  ] as Board,
  them: [
    10, 3, 25, 17, 22, 2, 6, 23, 21, 8, 9, 18, 7, 12, 13, 1, 4, 24, 5, 20, 14, 15, 19, 11, 16,
  ] as Board,
  /** The numbers in the order they are called. Even places are yours, odd ones are theirs. */
  calls: [3, 17, 5, 10, 11, 21, 8, 12, 23, 6, 13, 2, 19, 7, 16, 22, 25, 14, 1],
};

/** How many lines a board has after the first `count` calls. */
export function linesAfter(board: Board, count: number): number {
  return completedLines(board, demoGame.calls.slice(0, count), DEMO_N).length;
}

/** The calls already made when the page opens: everything up to the one that finishes your first line. */
export function demoStart(): number {
  let count = 0;
  while (linesAfter(demoGame.you, count + 1) < 1) count++;
  return count;
}
