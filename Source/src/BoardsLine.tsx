// The number line: every board has a number from 0 to the last board, and this shows where the boards dealt by chance
// fall, in 100 equal parts of that range. Dealt fairly they spread evenly. It is a picture, so it is described in
// words for a screen reader, with the same figures.
import { grouped } from '../shared/figures';
import { Digits } from './Digits';

export function BoardsLine({ line, possible }: { line: number[]; possible: bigint }) {
  const most = Math.max(...line);
  const used = line.filter((count) => count > 0).length;
  const total = line.reduce((sum, count) => sum + count, 0);
  const description =
    `Boards dealt by chance, in ${line.length} equal parts of the range from board 0 to the last board. ` +
    `${grouped(total)} ${total === 1 ? 'board falls' : 'boards fall'} in ${used} of the ${line.length} parts. ` +
    `The busiest part holds ${grouped(most)}.`;
  return (
    <section className="card" aria-labelledby="line-title">
      <h2 id="line-title">Where the boards fall</h2>
      <p className="muted">
        Boards dealt by chance, counted in {line.length} equal parts of the range from board 0 to
        the last board. Dealt fairly, they spread evenly.
      </p>
      <div className="line" role="img" aria-label={description}>
        {line.map((count, part) => (
          <span
            key={part}
            className={count > 0 ? 'on' : undefined}
            style={count > 0 ? { height: `${Math.max(14, (count / most) * 100)}%` } : undefined}
            title={count > 0 ? `Part ${part + 1}: ${grouped(count)}` : undefined}
          />
        ))}
      </div>
      <p className="axis">
        <span>Board 0</span>
        <span>
          Board <Digits value={possible - 1n} />
        </span>
      </p>
    </section>
  );
}
