// A board, drawn as if on paper: the numbers, a pencil grid, a pen cross on
// every called number in the colour of whoever called it, and one stroke
// through each finished line. When it is the player's turn the numbers not
// yet called are buttons.
//
// Only the newest call is drawn stroke by stroke, with any line it finishes.
// Everything older is simply there, as it would be on the page.
//
// The numbers are ordinary buttons. Everything drawn by hand is an SVG laid
// over them, 100 units to a square.
import type { CSSProperties } from 'react';
import { type Board as Numbers, completedLines } from '../shared/rules';

export interface Call {
  number: number;
  /** False for the other player's calls. */
  mine: boolean;
}

interface Props {
  n: number;
  board: Numbers;
  calls: readonly Call[];
  /** Given when the player may call a number now. */
  onCall?: (number: number) => void;
  /** A number to point out quietly: the other player's last call. */
  latest?: number;
  /** Strikes the finished lines in the other player's colour. */
  theirs?: boolean;
}

/** A steady "random" amount between -0.5 and 0.5, so a stroke wobbles the same way every time it is drawn. */
function wobble(seed: number, turn: number): number {
  const x = Math.sin(seed * 127.1 + turn * 311.7) * 43758.5453;
  return x - Math.floor(x) - 0.5;
}

/** One pen stroke between two points: nearly straight, as a hand would draw it. */
function stroke(x1: number, y1: number, x2: number, y2: number, seed: number, bend = 6): string {
  const middleX = (x1 + x2) / 2 + wobble(seed, 1) * bend;
  const middleY = (y1 + y2) / 2 + wobble(seed, 2) * bend;
  return `M${x1 + wobble(seed, 3) * 3} ${y1 + wobble(seed, 4) * 3} Q${middleX} ${middleY} ${x2 + wobble(seed, 5) * 3} ${y2 + wobble(seed, 6) * 3}`;
}

export function Board({ n, board, calls, onCall, latest, theirs }: Props) {
  const size = n * 100;
  const called = calls.map((call) => call.number);
  const isCalled = new Set(called);
  const column = (position: number) => (position % n) * 100;
  const row = (position: number) => Math.floor(position / n) * 100;
  const newest = board.indexOf(called[called.length - 1]);
  const rules = Array.from({ length: n + 1 }, (_, index) => Math.min(Math.max(index * 100, 3), size - 3));

  return (
    <div className={'grid' + (onCall ? ' open' : '')} style={{ '--n': n } as CSSProperties}>
      {board.map((number) => {
        const marked = isCalled.has(number);
        return (
          <button key={number} className={'sq' + (marked ? ' called' : '')} disabled={marked || !onCall} onClick={() => onCall?.(number)} aria-label={number + (marked ? ', called' : '')}>
            {number}
          </button>
        );
      })}

      <svg className="marks" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {latest !== undefined && board.includes(latest) && (
          <rect className="latest" x={column(board.indexOf(latest)) + 10} y={row(board.indexOf(latest)) + 14} width="80" height="72" rx="14" transform={`rotate(-2 ${column(board.indexOf(latest)) + 50} ${row(board.indexOf(latest)) + 50})`} />
        )}

        {rules.map((at, index) => (
          <g key={index} className="pencil">
            <path d={stroke(at, 2, at, size - 2, index + 1, 5)} />
            <path d={stroke(2, at, size - 2, at, index + 20, 5)} />
          </g>
        ))}

        {calls.map(({ number, mine }) => {
          const position = board.indexOf(number);
          const x = column(position);
          const y = row(position);
          return (
            <g key={number} className={'pen ' + (mine ? 'mine' : 'theirs') + (position === newest ? ' drawn' : '')}>
              <path pathLength={1} d={stroke(x + 24, y + 24, x + 76, y + 76, number)} />
              <path className="second" pathLength={1} d={stroke(x + 76, y + 24, x + 24, y + 76, number + 50)} />
            </g>
          );
        })}

        {completedLines(board, called, n).map((line) => {
          const from = line[0];
          const to = line[line.length - 1];
          // The stroke runs a little past the first and last square.
          const overX = Math.sign(column(to) - column(from)) * 34;
          const overY = Math.sign(row(to) - row(from)) * 34;
          return (
            <path
              key={line.join()}
              className={'strike ' + (theirs ? 'theirs' : 'mine') + (line.includes(newest) ? ' drawn' : '')}
              pathLength={1}
              d={stroke(column(from) + 50 - overX, row(from) + 50 - overY, column(to) + 50 + overX, row(to) + 50 + overY, from * 7 + to, 10)}
            />
          );
        })}
      </svg>
    </div>
  );
}
