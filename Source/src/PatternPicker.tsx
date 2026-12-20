// The named patterns a player can start from, each with a tiny picture of where its numbers go: the squares are
// faint where the numbers are low and solid where they are high, so the path of 1, 2, 3 shows at a glance.
// The names and the one-line descriptions come from shared/patterns.ts, and a pattern is offered only for a size it exists for.
import { PATTERNS, patternBoard, patternOf } from '../shared/patterns';
import type { Board } from '../shared/rules';

/** The picture of one pattern: n by n squares, their fill growing from 1 to the last number. */
export function PatternPreview({ board, n }: { board: Board; n: number }) {
  const last = n * n;
  return (
    <svg
      className="preview"
      viewBox={`0 0 ${n * 10} ${n * 10}`}
      aria-hidden="true"
      focusable="false"
    >
      {board.map((number, position) => (
        <rect
          key={position}
          x={(position % n) * 10 + 0.8}
          y={Math.floor(position / n) * 10 + 0.8}
          width={8.4}
          height={8.4}
          rx={1.6}
          fillOpacity={0.1 + (0.9 * (number - 1)) / (last - 1)}
        />
      ))}
    </svg>
  );
}

export function PatternPicker({
  n,
  current,
  onPick,
}: {
  n: number;
  /** The board on screen: the pattern it is exactly, if any, is shown as chosen. */
  current: readonly number[];
  onPick: (id: string) => void;
}) {
  const chosen = patternOf([...current]);
  return (
    <fieldset className="patterns">
      <legend>Start from a pattern</legend>
      <div className="choices">
        {PATTERNS.map((pattern) => {
          const board = patternBoard(pattern.id, n);
          if (!board) return null;
          return (
            <button
              key={pattern.id}
              type="button"
              className="pattern"
              aria-pressed={chosen === pattern.id}
              title={pattern.description}
              onClick={() => onPick(pattern.id)}
            >
              <PatternPreview board={board} n={n} />
              <span className="name">{pattern.name}</span>
              <span className="sr">. {pattern.description}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
