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
// The drawing itself comes from the theme in use (themes/).
import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { type Board as Numbers, completedLines } from '../shared/rules';
import { useDrawing } from './themes';

/** How long the newest call takes to be drawn, in milliseconds, with a little to spare: after it the call is part of the rest. */
const SETTLE = 1500;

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
  /** Only a picture: the squares are not buttons at all. */
  picture?: boolean;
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
  picture,
}: Props) {
  const look = useDrawing();
  const size = n * 100;
  const called = calls.map((call) => call.number);
  const isCalled = new Set(called);
  const column = (position: number) => (position % n) * 100;
  const row = (position: number) => Math.floor(position / n) * 100;
  // The newest call is drawn on a layer of its own until it is finished, and then joins the rest, so what moves
  // never makes the rest be painted again (a theme may give the rest a texture that is costly to paint).
  const [settled, setSettled] = useState<number>();
  useEffect(() => {
    if (fresh === undefined) return;
    const wait = setTimeout(
      () => setSettled(fresh),
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SETTLE
    );
    return () => clearTimeout(wait);
  }, [fresh]);
  const newest = fresh === undefined || settled === fresh ? -1 : board.indexOf(fresh);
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

  /** The marks for the calls. Only the one being drawn live is `drawn`. */
  const pens = (drawn: boolean) =>
    calls
      .filter(({ number }) => (board.indexOf(number) === newest) === drawn)
      .map(({ number, mine }) => {
        const position = board.indexOf(number);
        const x = column(position) + 50;
        const y = row(position) + 50;
        const apart = number === both ? (look.apart ?? 0) : 0;
        return (
          <g key={number} className={'pen ' + (mine ? 'mine' : 'theirs') + (drawn ? ' drawn' : '')}>
            {look.mark(mine, x - apart, y, number)}
            {number === both && (
              <g className={mine ? 'theirs' : 'mine'}>{look.mark(!mine, x + apart, y, number)}</g>
            )}
          </g>
        );
      });

  const strikes = (drawn: boolean) =>
    completedLines(board, called, n)
      .filter((line) => line.includes(newest) === drawn)
      .map((line) => {
        const from = line[0];
        const to = line[line.length - 1];
        // The stroke runs a little past the first and last square.
        const overX = Math.sign(column(to) - column(from)) * 34;
        const overY = Math.sign(row(to) - row(from)) * 34;
        return (
          <g
            key={line.join()}
            className={'strike ' + (theirs ? 'theirs' : 'mine') + (drawn ? ' drawn' : '')}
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
      });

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
        if (picture) {
          return (
            <div key={number} className={'sq' + (marked ? ' called' : '')}>
              {number}
            </div>
          );
        }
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

      {latest !== undefined && board.includes(latest) && (
        <svg className="marks" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <rect
            className="latest"
            x={column(board.indexOf(latest)) + 10}
            y={row(board.indexOf(latest)) + 14}
            width="80"
            height="72"
            rx="14"
            transform={`rotate(-2 ${column(board.indexOf(latest)) + 50} ${row(board.indexOf(latest)) + 50})`}
          />
        </svg>
      )}

      {/* What is already there is one group on a layer that is painted once, so a theme can give it a texture. */}
      <svg className="marks" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <g className="tex">
          <rect width={size} height={size} />
          {look.grid(n)}
          {pens(false)}
          {strikes(false)}
        </g>
      </svg>

      {/* What is being drawn is on a layer above it. */}
      <svg className="marks" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {pens(true)}
        {strikes(true)}

        {ring !== undefined && board.includes(ring) && (
          <g className="ring drawn">
            {look.ring(column(board.indexOf(ring)) + 50, row(board.indexOf(ring)) + 50)}
          </g>
        )}
      </svg>
    </div>
  );
}
