// The named patterns and how many of the server's boards were exactly one of them, the most used first, each with a
// small picture of the pattern (faint where the numbers are low, solid where they are high).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PlaceTotals } from '../shared/boards-reply';
import { PATTERNS, patternBoard } from '../shared/patterns';
import { rankOf } from '../shared/rank';
import type { Board } from '../shared/rules';
import { BoardPicture } from './BoardPicture';
import { addressOfBoard } from './boards';
import { Digits } from './Digits';
import { Link } from './Link';
import { PatternPreview } from './PatternPicker';

/** The patterns that exist for this size, most used first; patterns with the same count keep the order the builder shows them in. */
export function patternsByUse(totals: PlaceTotals, n: number) {
  return PATTERNS.flatMap((pattern, order) => {
    const board = patternBoard(pattern.id, n);
    return board ? [{ ...pattern, board, order, count: totals.patterns[pattern.id] ?? 0 }] : [];
  }).sort((a, b) => b.count - a.count || a.order - b.order);
}

/** What a screen reader gets for the drawn board: every row, left to right. */
export function rowsText(board: Board, n: number): string {
  return Array.from(
    { length: n },
    (_, row) => `Row ${row + 1}: ${board.slice(row * n, row * n + n).join(', ')}.`
  ).join(' ');
}

const EDGE = 8;

type Named = ReturnType<typeof patternsByUse>[number];

/** The larger picture of one pattern, kept inside the window: centred on its card, then pushed in from the edges, and
 *  above the card when there is no room below. It floats, so the other cards never move. */
function Preview({ pattern, n, id }: { pattern: Named; n: number; id: string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const card = el?.parentElement;
    if (!el || !card) return;
    const place = () => {
      const wide = document.documentElement.clientWidth;
      const high = document.documentElement.clientHeight;
      const at = card.getBoundingClientRect();
      const width = el.offsetWidth;
      const left = Math.max(
        EDGE,
        Math.min(at.left + at.width / 2 - width / 2, wide - width - EDGE)
      );
      el.style.left = `${left - at.left}px`;
      const above = at.top > high - at.bottom && high - at.bottom < el.offsetHeight + EDGE;
      el.style.top = above ? 'auto' : '100%';
      el.style.bottom = above ? '100%' : 'auto';
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []);
  const rank = rankOf(pattern.board);
  return (
    <div
      className="pattern-pop"
      id={id}
      ref={box}
      role="group"
      aria-label={`${pattern.name}, drawn as a board`}
    >
      <div className="pop-body">
        <BoardPicture
          board={pattern.board}
          caption={`${pattern.name}. ${rowsText(pattern.board, n)}`}
        />
        <p>{pattern.description}</p>
        {rank !== null && (
          <p>
            Board no. <Digits value={rank} />
          </p>
        )}
        {rank !== null && (
          <p className="links">
            <Link href={addressOfBoard(rank)}>Look it up</Link>
          </p>
        )}
      </div>
    </div>
  );
}

export function BoardsPatterns({ totals, n }: { totals: PlaceTotals; n: number }) {
  const named = patternsByUse(totals, n);
  const among = named.reduce((sum, pattern) => sum + pattern.count, 0);
  const [open, setOpen] = useState<string | null>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());
  const pointer = useRef('');
  /** Set while Escape hands the focus back to a card, which must not open it again. */
  const handing = useRef(false);
  useEffect(() => {
    if (open === null) return;
    const away = (event: PointerEvent) => {
      if (!(event.target as Element).closest('.pattern-cards li.open')) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(null);
      handing.current = true;
      cards.current.get(open)?.querySelector('button')?.focus();
      handing.current = false;
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const most = Math.max(1, ...named.map((pattern) => pattern.count));
  return (
    <section className="card span-all" aria-labelledby="patterns-title">
      <h2 id="patterns-title">Named patterns</h2>
      <p>
        {named.length === 9 ? 'Nine' : named.length} boards have names. <Digits value={among} /> of
        the <Digits value={totals.seen} /> dealt were one of them.
      </p>
      <ol
        className="pattern-cards"
        aria-label="Boards that were exactly each named pattern, most used first"
      >
        {named.map((pattern) => (
          <li
            key={pattern.id}
            className={open === pattern.id ? 'open' : undefined}
            ref={(el) => {
              if (el) cards.current.set(pattern.id, el);
              else cards.current.delete(pattern.id);
            }}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setOpen(pattern.id);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse')
                setOpen((was) => (was === pattern.id ? null : was));
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setOpen((was) => (was === pattern.id ? null : was));
            }}
          >
            <button
              type="button"
              className="face"
              aria-expanded={open === pattern.id}
              aria-controls={open === pattern.id ? `pattern-${pattern.id}` : undefined}
              onPointerDown={(event) => (pointer.current = event.pointerType)}
              onFocus={(event) => {
                if (!handing.current && event.currentTarget.matches(':focus-visible'))
                  setOpen(pattern.id);
              }}
              onClick={() =>
                setOpen((was) =>
                  pointer.current === 'mouse' || was !== pattern.id ? pattern.id : null
                )
              }
              onKeyDown={() => (pointer.current = 'key')}
            >
              <PatternPreview board={pattern.board} n={n} />
              <span className="name">{pattern.name}</span>
              <span className="count">
                <Digits value={pattern.count} />
                <span className="sr">{pattern.count === 1 ? ' board' : ' boards'}</span>
              </span>
              <span className="use" aria-hidden="true">
                <span style={{ width: `${(pattern.count / most) * 100}%` }} />
              </span>
            </button>
            {open === pattern.id && (
              <Preview pattern={pattern} n={n} id={`pattern-${pattern.id}`} />
            )}
          </li>
        ))}
      </ol>
      <p className="muted">
        Typewriter, Countdown and Rainfall are one shape: the same board turned over, or on its
        side. A famous pattern is a board anyone can guess.
      </p>
    </section>
  );
}
