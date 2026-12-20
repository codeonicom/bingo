// The board being made in the builder, and every change to it: the squares, what can be undone, the square picked up,
// what was just said, and which squares are moving. It starts from the board the room gave (or an empty one), starts
// again whenever the room gives another, and keeps the work in session storage for a refresh.
import { useEffect, useState } from 'react';
import type { BoardHow } from '../shared/board-log';
import type { Board } from '../shared/rules';
import {
  draftSaid,
  emptyCells,
  fillRest,
  isFull,
  type Said,
  say,
  sameCells,
  swapCells,
  swapSaid,
  tapOn,
  type Work,
} from './builderBoard';
import { clearWork, loadWork, saveWork, sessionStore } from './builderWork';

/** How long a swapped pair of squares, or a new board, moves for; the stylesheet has the same figure. */
const MOTION_MS = 450;

/** Which squares are moving, and how: a swap pops the two squares, a new board is dealt in. */
export type Pulse = { cells: number[]; kind: 'swap' | 'deal' } | null;

export interface BuilderInput {
  n: number;
  draft: { board: Board; how: BoardHow; pattern: string | null } | null;
  jumblesLeft: number;
  storeKey?: string;
}

const startOf = (n: number, base: Board | null): Work => ({
  cells: base ? [...base] : emptyCells(n),
  empty: !base,
});

export function useBuilderWork({ n, draft, jumblesLeft, storeKey }: BuilderInput) {
  const base = draft ? draft.board : null;
  const baseKey = base ? base.join(',') : 'none';
  // What was kept for this room, if it began from the board the room still gives.
  const [first] = useState(() => {
    const kept = storeKey ? loadWork(sessionStore(), storeKey, base, n) : null;
    return { kept: kept !== null, work: kept ?? startOf(n, base) };
  });
  const [work, setWork] = useState<Work>(first.work);
  const [history, setHistory] = useState<Work[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [said, setSaid] = useState<Said>(() =>
    first.kept && !(base && sameCells(first.work.cells, base))
      ? say('Your board is back as you left it.')
      : draftSaid(draft, jumblesLeft)
  );
  const [pulse, setPulse] = useState<Pulse>(null);
  const [seen, setSeen] = useState(baseKey);

  // The room gave a new board to start from: it replaces whatever was on the screen.
  if (seen !== baseKey) {
    setSeen(baseKey);
    setWork(startOf(n, base));
    setHistory([]);
    setPicked(null);
    setSaid(draftSaid(draft, jumblesLeft));
    setPulse({ cells: [], kind: 'deal' });
  }

  useEffect(() => {
    if (storeKey) saveWork(sessionStore(), storeKey, base, work);
  }, [storeKey, base, work]);
  useEffect(() => {
    if (!pulse) return;
    const done = setTimeout(() => setPulse(null), MOTION_MS);
    return () => clearTimeout(done);
  }, [pulse]);

  /** Makes `next` the board on screen, keeping the one before for Undo. */
  function change(next: Work, words: Said, moved: number[]) {
    setHistory([...history, work]);
    setWork(next);
    setSaid(words);
    setPicked(null);
    setPulse({ cells: moved, kind: 'swap' });
  }
  function swap(a: number, b: number) {
    change({ ...work, cells: swapCells(work.cells, a, b) }, swapSaid(work.cells, a, b, n), [a, b]);
  }
  function putBack() {
    setPicked(null);
    setSaid(say('Put back.'));
  }
  function tap(position: number) {
    const result = tapOn(work.cells, picked, position, n);
    if (!result) return;
    if (result.kind === 'swap') swap(result.from, position);
    else if (result.kind === 'place')
      change({ ...work, cells: result.cells }, result.said, [position]);
    else if (result.kind === 'put-back') putBack();
    else {
      setPicked(position);
      setSaid(result.said);
    }
  }

  return {
    work,
    picked,
    said,
    pulse,
    canUndo: history.length > 0,
    tap,
    swap,
    putBack,
    undo() {
      const before = history.at(-1);
      if (!before) return;
      setHistory(history.slice(0, -1));
      setWork(before);
      setPicked(null);
      setSaid(say('Undone.'));
    },
    /** The room's own board comes back on screen (a pattern pressed that is already the draft). */
    restore(words: Said) {
      setHistory([...history, work]);
      setWork(startOf(n, base));
      setSaid(words);
      setPicked(null);
      setPulse({ cells: [], kind: 'deal' });
    },
    clear: () =>
      change({ cells: emptyCells(n), empty: true }, say('Cleared. Tap a square to place 1.'), []),
    rest: () =>
      change({ ...work, cells: fillRest(work.cells) }, say('The rest are placed at random.'), []),
    /** The board to hand in; a half-placed board has the rest filled at random when the clock hands it in. */
    toUse(byTimer: boolean): Work & { completed: boolean } {
      if (storeKey) clearWork(sessionStore(), storeKey);
      const completed = work.empty && byTimer && !isFull(work.cells);
      return { ...work, cells: completed ? fillRest(work.cells) : work.cells, completed };
    },
  };
}
