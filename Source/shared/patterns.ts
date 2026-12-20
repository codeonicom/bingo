// Named patterns: boards a player can start from, each a plain function of the size.
//
// Every pattern says which sizes it is offered for, within the sizes the game plays (MIN_SIZE to MAX_SIZE).
// Nothing here knows about rooms, players or the network.

import { type Board, isValidBoard, MAX_SIZE, MIN_SIZE } from './rules';

export type Pattern = {
  id: string;
  name: string;
  /** One short line saying how the numbers are laid out. */
  description: string;
};

/** The most moves the knight's tour search may try before it gives up on a size. */
const TOUR_SEARCH_LIMIT = 200_000;

/** A knight's moves, in the order they are tried when two have the same number of moves after them. */
const KNIGHT_MOVES: readonly (readonly [number, number])[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

const isOdd = (n: number) => n % 2 === 1;

/** The cells of an n by n grid as [row, column], in reading order. */
function cells(n: number): [number, number][] {
  return Array.from({ length: n * n }, (_, cell): [number, number] => [
    Math.floor(cell / n),
    cell % n,
  ]);
}

/** A board where the cell at each position in the list gets 1, 2, 3, ... in turn. */
function numberedAlong(n: number, order: readonly (readonly [number, number])[]): Board {
  const board: Board = new Array(n * n);
  order.forEach(([row, column], step) => (board[row * n + column] = step + 1));
  return board;
}

/** The cells in a spiral from the top left corner inwards, clockwise. */
function spiral(n: number): [number, number][] {
  const order: [number, number][] = [];
  const direction = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ];
  const seen = new Set<number>();
  let [row, column, turn] = [0, 0, 0];
  while (order.length < n * n) {
    order.push([row, column]);
    seen.add(row * n + column);
    const [down, across] = direction[turn];
    const [nextRow, nextColumn] = [row + down, column + across];
    const open =
      nextRow >= 0 &&
      nextRow < n &&
      nextColumn >= 0 &&
      nextColumn < n &&
      !seen.has(nextRow * n + nextColumn);
    if (!open) turn = (turn + 1) % 4;
    row += direction[turn][0];
    column += direction[turn][1];
  }
  return order;
}

/** A magic square by the Siamese method: 1 in the top middle, step up and right (wrapping), step down when taken. */
function siamese(n: number): Board {
  const board: Board = new Array(n * n).fill(0);
  let [row, column] = [0, (n - 1) / 2];
  for (let number = 1; number <= n * n; number++) {
    board[row * n + column] = number;
    const [nextRow, nextColumn] = [(row + n - 1) % n, (column + 1) % n];
    [row, column] =
      board[nextRow * n + nextColumn] === 0 ? [nextRow, nextColumn] : [(row + 1) % n, column];
  }
  return board;
}

/** A magic square for a side divisible by 4: in reading order, with the numbers on the 4 by 4 diagonals reversed. */
function doublyEven(n: number): Board {
  return cells(n).map(([row, column]) => {
    const number = row * n + column + 1;
    const onDiagonal = row % 4 === column % 4 || (row % 4) + (column % 4) === 3;
    return onDiagonal ? n * n + 1 - number : number;
  });
}

/** The cells a knight can step to from here that are still free. */
function freeMoves(
  n: number,
  taken: ReadonlySet<number>,
  row: number,
  column: number
): [number, number][] {
  return KNIGHT_MOVES.map(([down, across]): [number, number] => [
    row + down,
    column + across,
  ]).filter(
    ([nextRow, nextColumn]) =>
      nextRow >= 0 &&
      nextRow < n &&
      nextColumn >= 0 &&
      nextColumn < n &&
      !taken.has(nextRow * n + nextColumn)
  );
}

/**
 * A knight's tour from the top left corner, by depth first search that tries the move with the fewest moves
 * after it first (Warnsdorff's rule), ties in the order of KNIGHT_MOVES. Null when none is found within the limit.
 */
function knightsTour(n: number): Board | null {
  const path: [number, number][] = [[0, 0]];
  const taken = new Set<number>([0]);
  let tries = 0;
  const extend = (): boolean => {
    if (path.length === n * n) return true;
    if (++tries > TOUR_SEARCH_LIMIT) return false;
    const [row, column] = path[path.length - 1];
    const options = freeMoves(n, taken, row, column)
      .map((move) => ({ move, onward: freeMoves(n, taken, move[0], move[1]).length }))
      .sort((a, b) => a.onward - b.onward);
    for (const { move } of options) {
      path.push(move);
      taken.add(move[0] * n + move[1]);
      if (extend()) return true;
      path.pop();
      taken.delete(move[0] * n + move[1]);
    }
    return false;
  };
  return extend() ? numberedAlong(n, path) : null;
}

/** The tours found, by size, so each size is searched once. */
const tours = new Map<number, Board | null>();

function tourFor(n: number): Board | null {
  if (!tours.has(n)) tours.set(n, knightsTour(n));
  return tours.get(n) ?? null;
}

/** How each pattern makes its board, or null for a size it is not offered for. */
const makers: Record<string, (n: number) => Board | null> = {
  typewriter: (n) => numberedAlong(n, cells(n)),
  countdown: (n) => numberedAlong(n, cells(n).reverse()),
  snake: (n) =>
    numberedAlong(
      n,
      cells(n).map(([row, column]): [number, number] => [
        row,
        row % 2 === 0 ? column : n - 1 - column,
      ])
    ),
  rainfall: (n) =>
    numberedAlong(
      n,
      cells(n).map(([row, column]): [number, number] => [column, row])
    ),
  whirlpool: (n) => numberedAlong(n, spiral(n)),
  'big-bang': (n) => (isOdd(n) ? numberedAlong(n, spiral(n).reverse()) : null),
  staircase: (n) =>
    numberedAlong(
      n,
      cells(n).sort(
        ([rowA, columnA], [rowB, columnB]) => rowA + columnA - (rowB + columnB) || rowA - rowB
      )
    ),
  abracadabra: (n) => (isOdd(n) ? siamese(n) : n % 4 === 0 ? doublyEven(n) : null),
  gallop: (n) => tourFor(n),
};

/** Every pattern, in the order to show them. */
export const PATTERNS: readonly Pattern[] = [
  {
    id: 'typewriter',
    name: 'Typewriter',
    description: '1 to the last number, row by row, left to right.',
  },
  { id: 'countdown', name: 'Countdown', description: 'The last number down to 1, row by row.' },
  {
    id: 'snake',
    name: 'Snake',
    description: 'Row by row, each row running the opposite way to the one above.',
  },
  {
    id: 'rainfall',
    name: 'Rainfall',
    description: '1 to the last number, column by column, top to bottom.',
  },
  {
    id: 'whirlpool',
    name: 'Whirlpool',
    description: 'A spiral from the top left corner inwards, clockwise.',
  },
  {
    id: 'big-bang',
    name: 'Big Bang',
    description: 'A spiral from the centre outwards. Odd sizes only.',
  },
  {
    id: 'staircase',
    name: 'Staircase',
    description: 'Diagonal stripes, filled one after another from the top left.',
  },
  {
    id: 'abracadabra',
    name: 'Abracadabra',
    description: 'A magic square: every row, column and main diagonal adds up the same.',
  },
  {
    id: 'gallop',
    name: 'Gallop',
    description: "A knight's tour: each number is a knight's move from the one before.",
  },
];

/** The board for this pattern on an n by n grid; null when there is no such pattern or it is not offered for this size. */
export function patternBoard(id: string, n: number): Board | null {
  if (!Number.isInteger(n) || n < MIN_SIZE || n > MAX_SIZE || !Object.hasOwn(makers, id))
    return null;
  const board = makers[id](n);
  return board !== null && isValidBoard(board, n) ? board : null;
}

/** The id of the pattern this board is exactly, or null when it is none of them. */
export function patternOf(board: Board): string | null {
  const n = Math.round(Math.sqrt(Array.isArray(board) ? board.length : 0));
  if (!isValidBoard(board, n)) return null;
  return (
    PATTERNS.find((pattern) =>
      patternBoard(pattern.id, n)?.every((number, cell) => number === board[cell])
    )?.id ?? null
  );
}
