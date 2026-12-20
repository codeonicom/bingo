// Placing your own numbers. Tap an empty square to put the next number there,
// starting from 1. The rest can be filled at random at any point.
import { type CSSProperties, useState } from 'react';
import { randomBelow } from '../shared/random';
import type { Board } from '../shared/rules';

export function PlaceBoard({ n, onDone }: { n: number; onDone: (board: Board) => void }) {
  // Position by position: the number placed there, or 0 while it is empty.
  const [cells, setCells] = useState<number[]>(() => Array(n * n).fill(0));
  const placed = cells.filter(Boolean).length;
  const next = placed + 1;
  const full = placed === n * n;

  function put(position: number) {
    if (cells[position] || full) return;
    setCells(cells.map((value, index) => (index === position ? next : value)));
  }

  function undo() {
    setCells(cells.map((value) => (value === placed ? 0 : value)));
  }

  function fillTheRest() {
    const empty = cells.flatMap((value, index) => (value ? [] : [index]));
    for (let last = empty.length - 1; last > 0; last--) {
      const other = randomBelow(last + 1);
      [empty[last], empty[other]] = [empty[other], empty[last]];
    }
    const filled = [...cells];
    empty.forEach((position, order) => (filled[position] = next + order));
    setCells(filled);
  }

  return (
    <div className="place">
      <p className="status">
        {full ? 'Your board is full.' : 'Tap a square to place ' + next + '.'}
      </p>
      <div className="board open" style={{ '--n': n } as CSSProperties}>
        {cells.map((value, position) => (
          <button
            key={position}
            className={'cell' + (value ? '' : ' blank')}
            disabled={Boolean(value) || full}
            onClick={() => put(position)}
            aria-label={value ? String(value) : 'Empty square'}
          >
            {value || ''}
          </button>
        ))}
      </div>
      <div className="actions">
        <button className="button primary" disabled={!full} onClick={() => onDone(cells)}>
          Use this board
        </button>
        <button className="button" disabled={full} onClick={fillTheRest}>
          Fill the rest at random
        </button>
        <button className="button" disabled={placed === 0} onClick={undo}>
          Undo
        </button>
      </div>
    </div>
  );
}
