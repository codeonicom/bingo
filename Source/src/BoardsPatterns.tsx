// The named patterns and how many of the server's boards were exactly one of them, the most used first.
import type { PlaceTotals } from '../shared/boards-reply';
import { PATTERNS, patternBoard } from '../shared/patterns';
import { Digits } from './Digits';

/** The patterns that exist for this size, most used first; patterns with the same count keep the order the builder shows them in. */
export function patternsByUse(totals: PlaceTotals, n: number) {
  return PATTERNS.filter((pattern) => patternBoard(pattern.id, n) !== null)
    .map((pattern, order) => ({ ...pattern, order, count: totals.patterns[pattern.id] ?? 0 }))
    .sort((a, b) => b.count - a.count || a.order - b.order);
}

export function BoardsPatterns({ totals, n }: { totals: PlaceTotals; n: number }) {
  const named = patternsByUse(totals, n);
  const among = named.reduce((sum, pattern) => sum + pattern.count, 0);
  return (
    <section className="card" aria-labelledby="patterns-title">
      <h2 id="patterns-title">Named patterns</h2>
      <p>
        {named.length === 9 ? 'Nine' : named.length} boards have names. <Digits value={among} /> of
        the <Digits value={totals.seen} /> dealt were one of them.
      </p>
      <table className="patterns">
        <caption className="sr">
          Boards that were exactly each named pattern, most used first
        </caption>
        <thead className="sr">
          <tr>
            <th scope="col">Pattern</th>
            <th scope="col">Boards</th>
          </tr>
        </thead>
        <tbody>
          {named.map((pattern) => (
            <tr key={pattern.id}>
              <th scope="row">{pattern.name}</th>
              <td>
                <Digits value={pattern.count} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        Typewriter, Countdown and Rainfall are one shape: the same board turned over, or on its
        side. A famous pattern is a board anyone can guess.
      </p>
    </section>
  );
}
