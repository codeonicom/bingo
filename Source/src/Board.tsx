// A board, drawn as if on paper: the numbers, a pencil grid, a pen cross on
// every number you called and a loop on every number they called, each in the
// colour of whoever called it, and one stroke through each finished line. When it is the player's turn the numbers not
// yet called are buttons.
//
// Only the call named in `fresh` is drawn stroke by stroke, with any line it finishes.
// Everything else is simply there, as it would be on the page, so a board that is
// shown again never replays an old call.
//
// The numbers are ordinary buttons. Everything drawn by hand is an SVG laid
// under them, 100 units to a square, so a number can be read through any mark.
// The drawing itself comes from the look (themes/paper.tsx).
import { type CSSProperties, type KeyboardEvent, useRef, useState } from 'react';
import { type Board as Numbers, completedLines } from '../shared/rules';
import { paper as look } from './themes/paper';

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
  /** The number just called, drawn stroke by stroke. Nothing is drawn live without it. */
  fresh?: number;
  /** A number to point out quietly: the other player's last call. */
  latest?: number;
  /** A number to circle in pencil: the one that was all you needed. */
  ring?: number;
  /** A number both players called on the same turn; both marks are drawn on it. */
  both?: number;
  /** Strikes the finished lines in the other player's colour. */
  theirs?: boolean;
  /**
   * The board being played: one tab stop, the arrow keys move between squares, and a square that cannot be called
   * is `aria-disabled` rather than `disabled`, so the place is kept while the other player moves.
   */
  live?: boolean;
  /** For a board that is only for show to a mouse or a finger: the squares are left out of the tab order. */
  pointerOnly?: boolean;
}

export function Board({
  n,
  board,
  calls,
  onCall,
  fresh,
  latest,
  ring,
  both,
  theirs,
  live,
  pointerOnly,
}: Props) {
  const size = n * 100;
  const called = calls.map((call) => call.number);
  const isCalled = new Set(called);
  const column = (position: number) => (position % n) * 100;
  const row = (position: number) => Math.floor(position / n) * 100;
  const newest = fresh === undefined ? -1 : board.indexOf(fresh);
  // The square that holds the tab stop, and so the place in the board.
  const [at, setAt] = useState(0);
  const grid = useRef<HTMLDivElement>(null);

  function arrow(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    if (!live || !step || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const x = Math.min(n - 1, Math.max(0, (at % n) + step[0]));
    const y = Math.min(n - 1, Math.max(0, Math.floor(at / n) + step[1]));
    setAt(y * n + x);
    grid.current!.querySelectorAll<HTMLElement>('.sq')[y * n + x].focus();
  }

  return (
    <div
      className={'grid' + (onCall ? ' open' : '')}
      style={{ '--n': n } as CSSProperties}
      ref={grid}
      onKeyDown={arrow}
    >
      {board.map((number, position) => {
        const marked = isCalled.has(number);
        const closed = marked || !onCall;
        return (
          <button
            key={number}
            className={'sq' + (marked ? ' called' : '')}
            disabled={live ? undefined : closed}
            aria-disabled={live ? closed : undefined}
            tabIndex={pointerOnly ? -1 : live ? (position === at ? 0 : -1) : undefined}
            onClick={() => !closed && onCall?.(number)}
            onFocus={() => live && setAt(position)}
            aria-label={number + (marked ? ', called' : '')}
          >
            {number}
          </button>
        );
      })}

      <svg className="marks" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {latest !== undefined && board.includes(latest) && (
          <rect
            className="latest"
            x={column(board.indexOf(latest)) + 10}
            y={row(board.indexOf(latest)) + 14}
            width="80"
            height="72"
            rx="14"
            transform={`rotate(-2 ${column(board.indexOf(latest)) + 50} ${row(board.indexOf(latest)) + 50})`}
          />
        )}

        {look.grid(n)}

        {calls.map(({ number, mine }) => {
          const position = board.indexOf(number);
          const x = column(position);
          const y = row(position);
          return (
            <g
              key={number}
              className={
                'pen ' + (mine ? 'mine' : 'theirs') + (position === newest ? ' drawn' : '')
              }
            >
              {look.mark(mine, x + 50, y + 50, number)}
              {number === both && (
                <g className={mine ? 'theirs' : 'mine'}>
                  {look.mark(!mine, x + 50, y + 50, number)}
                </g>
              )}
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
            <g
              key={line.join()}
              className={
                'strike ' + (theirs ? 'theirs' : 'mine') + (line.includes(newest) ? ' drawn' : '')
              }
            >
              {look.line(
                column(from) + 50 - overX,
                row(from) + 50 - overY,
                column(to) + 50 + overX,
                row(to) + 50 + overY,
                from * 7 + to
              )}
            </g>
          );
        })}

        {ring !== undefined && board.includes(ring) && (
          <g className="ring drawn">
            {look.ring(column(board.indexOf(ring)) + 50, row(board.indexOf(ring)) + 50)}
          </g>
        )}
      </svg>
    </div>
  );
}
