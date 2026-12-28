// A small picture of a finished board for the grid of games: plain squares, tinted on the ones that were called. It is
// far lighter than the drawn Board, so a page of cards stays quick.
import type { Board } from '../shared/rules';

export function MiniBoard({ board, called }: { board: Board | null; called: number[] }) {
  // Without a kept board the card keeps its shape with a quiet five-by-five.
  const n = board ? Math.round(Math.sqrt(board.length)) : 5;
  const marked = new Set(called);
  const said = board
    ? `Your board: ${board.filter((number) => marked.has(number)).length} of ${n * n} numbers called.`
    : 'Board not kept.';
  return (
    <span
      className={'mini' + (board ? '' : ' none')}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      role="img"
      aria-label={said}
    >
      {board
        ? board.map((number, i) => (
            <span key={i} className={marked.has(number) ? 'on' : undefined} />
          ))
        : Array.from({ length: n * n }, (_, i) => <span key={i} />)}
    </span>
  );
}
