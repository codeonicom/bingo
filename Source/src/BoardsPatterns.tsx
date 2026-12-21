// The named patterns and how many of the server's boards were exactly one of them, the most used first, each with a
// small picture of the pattern (faint where the numbers are low, solid where they are high).
import type { PlaceTotals } from '../shared/boards-reply';
import { PATTERNS, patternBoard } from '../shared/patterns';
import { Digits } from './Digits';
import { PatternPreview } from './PatternPicker';

/** The patterns that exist for this size, most used first; patterns with the same count keep the order the builder shows them in. */
export function patternsByUse(totals: PlaceTotals, n: number) {
  return PATTERNS.flatMap((pattern, order) => {
    const board = patternBoard(pattern.id, n);
    return board ? [{ ...pattern, board, order, count: totals.patterns[pattern.id] ?? 0 }] : [];
  }).sort((a, b) => b.count - a.count || a.order - b.order);
}

export function BoardsPatterns({ totals, n }: { totals: PlaceTotals; n: number }) {
  const named = patternsByUse(totals, n);
  const among = named.reduce((sum, pattern) => sum + pattern.count, 0);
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
          <li key={pattern.id} title={pattern.description}>
            <PatternPreview board={pattern.board} n={n} />
            <span className="name">{pattern.name}</span>
            <span className="count">
              <Digits value={pattern.count} />
              <span className="sr">{pattern.count === 1 ? ' board' : ' boards'}</span>
            </span>
            <span className="use" aria-hidden="true">
              <span style={{ width: `${(pattern.count / most) * 100}%` }} />
            </span>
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
