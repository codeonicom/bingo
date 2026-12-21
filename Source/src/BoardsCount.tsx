// The count, as four tiles: boards dealt, different boards, different shapes and boards that came up again. Small
// numbers, so they are written out in full.
import type { PlaceTotals } from '../shared/boards-reply';
import { symmetries } from '../shared/shape';
import { Digits } from './Digits';

function Tile({ title, value, hint }: { title: string; value: number; hint: string }) {
  return (
    <div className="tile">
      <dt>{title}</dt>
      <dd className="value">
        <Digits value={value} />
      </dd>
      <dd className="hint">{hint}</dd>
    </div>
  );
}

export function BoardsCount({ totals, n }: { totals: PlaceTotals; n: number }) {
  return (
    <section className="span-all" aria-labelledby="count-title">
      <h2 id="count-title" className="sr">
        The count
      </h2>
      <dl className="tiles">
        <Tile
          title="Boards dealt by this server"
          value={totals.seen}
          hint="Every board handed out, counting each time."
        />
        <Tile title="Different boards" value={totals.distinct} hint="Each board counted once." />
        <Tile
          title="Different shapes"
          value={totals.shapes}
          hint={`A board and its turned or mirrored copies: ${symmetries(n).length} versions of each.`}
        />
        <Tile
          title="Times a board came up again"
          value={totals.seen - totals.distinct}
          hint="The same board, dealt again."
        />
      </dl>
    </section>
  );
}
