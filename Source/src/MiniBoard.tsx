// A small picture of a finished board for the grid of games: plain squares with the number in each, and
// a tint on the ones that were called. It is far lighter than the drawn Board, so a page of cards stays quick.
import type { Board } from '../shared/rules';

export function MiniBoard({ board, called }: { board: Board | null; called: number[] }) {
  // Without a kept board the card keeps its shape with a quiet five-by-five.
  const n = board ? Math.round(Math.sqrt(board.length)) : 5;
  const marked = new Set(called);
  return (
    <span
      className={'mini' + (board ? '' : ' none')}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      aria-hidden="true"
    >
      {board
        ? board.map((number, i) => (
            <span key={i} className={marked.has(number) ? 'on' : undefined}>
              {number}
            </span>
          ))
        : Array.from({ length: n * n }, (_, i) => <span key={i} />)}
    </span>
  );
}
