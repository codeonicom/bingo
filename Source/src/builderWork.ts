// A board being built is kept in the browser's session storage, so a refresh, or a connection that drops and comes
// back, does not lose swaps that were not sent yet (nothing is sent until the board is used). It is only kept for the
// board the room gave to start from: when the room gives another (a jumble, a pattern), what was kept is let go.
import { type Cells, type Work } from './builderBoard';

const PREFIX = 'bingo-building-';

interface Kept {
  base: number[] | null;
  cells: Cells;
  empty: boolean;
}

/** The session storage, or null where there is none (a private window that refuses it, or no browser at all). */
export function sessionStore(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

const sameList = (a: readonly number[] | null, b: readonly number[] | null): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((value, index) => value === b[index]));

/** Cells that could be a board in the making for this size: whole numbers from 0 to n*n, none but 0 twice. */
function plausible(cells: unknown, n: number): cells is Cells {
  if (!Array.isArray(cells) || cells.length !== n * n) return false;
  const seen = new Set<number>();
  for (const value of cells) {
    if (!Number.isInteger(value) || value < 0 || value > n * n) return false;
    if (value !== 0) seen.add(value);
  }
  return seen.size === cells.filter((value) => value !== 0).length;
}

export function saveWork(
  store: Pick<Storage, 'setItem'> | null,
  room: string,
  base: number[] | null,
  work: Work
): void {
  try {
    store?.setItem(PREFIX + room, JSON.stringify({ base, ...work } satisfies Kept));
  } catch {
    // Storage full or refused: the swaps are only not kept.
  }
}

/** The work kept for this room if it began from the same board the room gave, else null. */
export function loadWork(
  store: Pick<Storage, 'getItem'> | null,
  room: string,
  base: number[] | null,
  n: number
): Work | null {
  try {
    const kept = JSON.parse(store?.getItem(PREFIX + room) ?? 'null') as Kept | null;
    if (!kept || !sameList(kept.base, base) || !plausible(kept.cells, n)) return null;
    return { cells: kept.cells, empty: kept.empty === true };
  } catch {
    return null;
  }
}

export function clearWork(store: Pick<Storage, 'removeItem'> | null, room: string): void {
  try {
    store?.removeItem(PREFIX + room);
  } catch {
    // Nothing to do: it is only left behind.
  }
}
