// How the computer chooses a number when you play against it.
//
// It looks at its own board only, as a person would: a number is worth more
// the closer it brings a line to being finished. It does not know your board.
import { type Board, allLines } from './rules';

type Random = () => number;

export function computerPick(
  board: Board,
  called: readonly number[],
  n: number,
  random: Random = Math.random
): number {
  const isCalled = new Set(called);
  const lines = allLines(n);
  let best: number[] = [];
  let bestWorth = -1;

  board.forEach((number, position) => {
    if (isCalled.has(number)) return;
    let worth = 0;
    for (const line of lines) {
      if (!line.includes(position)) continue;
      const done = line.filter((other) => isCalled.has(board[other])).length;
      worth += done * done; // a line that is nearly finished counts for much more
    }
    if (worth > bestWorth) {
      best = [number];
      bestWorth = worth;
    } else if (worth === bestWorth) {
      best.push(number);
    }
  });

  return best[Math.floor(random() * best.length)];
}
