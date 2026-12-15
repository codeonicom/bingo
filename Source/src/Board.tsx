// A board: N×N numbers. Called numbers are marked, and the cells of a finished
// line are shown stronger. When it is the player's turn the numbers not yet
// called are buttons.
import type { CSSProperties } from 'react';
import { type Board as Numbers, completedLines } from '../shared/rules';

interface Props {
  n: number;
  board: Numbers;
  called: readonly number[];
  /** Given when the player may call a number now. */
  onCall?: (number: number) => void;
  /** Draws the board in the other player's colour. */
  theirs?: boolean;
}

export function Board({ n, board, called, onCall, theirs }: Props) {
  const isCalled = new Set(called);
  const inLine = new Set(completedLines(board, called, n).flat());
  const last = called[called.length - 1];

  return (
    <div className={'board' + (theirs ? ' theirs' : '') + (onCall ? ' open' : '')} style={{ '--n': n } as CSSProperties}>
      {board.map((number, position) => {
        const marked = isCalled.has(number);
        const className = 'cell' + (marked ? ' called' : '') + (inLine.has(position) ? ' line' : '') + (number === last ? ' last' : '');
        return (
          <button key={number} className={className} disabled={marked || !onCall} onClick={() => onCall?.(number)} aria-label={number + (marked ? ', called' : '')}>
            {number}
          </button>
        );
      })}
    </div>
  );
}
