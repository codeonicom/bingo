// The top of the board index page: how many different boards out of all of them, the bar that shows how far that is,
// the share written out with every zero, and the counts. Every figure is worked out in whole numbers (shared/figures.ts).
import type { PlaceTotals } from '../shared/boards-reply';
import { grouped, percentOf } from '../shared/figures';
import { symmetries } from '../shared/shape';
import { Digits } from './Digits';

export function BoardsCount({
  totals,
  possible,
  n,
}: {
  totals: PlaceTotals;
  possible: bigint;
  n: number;
}) {
  const different = BigInt(totals.distinct);
  const share = percentOf(different, possible);
  const about = share.exact ? '' : 'about ';
  const meaning = `${about}${share.text} percent done: ${grouped(different)} of ${grouped(possible)} boards`;
  return (
    <>
      <section className="card hero" aria-labelledby="hero-title">
        <h2 id="hero-title" className="sr">
          How far along
        </h2>
        <p className="of">
          <b className="big">
            <Digits value={different} />
          </b>{' '}
          of{' '}
          <span className="big total">
            <Digits value={possible} />
          </span>{' '}
          boards
        </p>
        {totals.seen === 0 && <p className="muted">No boards yet.</p>}
        <div
          className="meter"
          role="progressbar"
          aria-label="Different boards seen, as a share of all boards"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
          aria-valuetext={meaning}
        >
          <span className="fill" style={{ width: share.text + '%' }} />
        </div>
        <p className="share">
          <span className="about">{share.exact ? 'Done' : 'Done, about'}</span>
          <span className="figure">
            <span className="zeros">{share.lead}</span>
            <span className="sig">{share.rest}</span>
          </span>{' '}
          %
        </p>
        <p className="muted">The bar is to scale.</p>
      </section>

      <section className="card" aria-labelledby="count-title">
        <h2 id="count-title">The count</h2>
        <dl className="counts">
          <div>
            <dt>Boards dealt by this server</dt>
            <dd>
              <Digits value={totals.seen} />
            </dd>
          </div>
          <div>
            <dt>Different boards</dt>
            <dd>
              <Digits value={totals.distinct} />
            </dd>
          </div>
          <div>
            <dt>Different shapes</dt>
            <dd>
              <Digits value={totals.shapes} />
            </dd>
            <dd className="hint">
              A shape is a board and its turned or mirrored copies: {symmetries(n).length} versions
              of each on {n} by {n}.
            </dd>
          </div>
          <div>
            <dt>Boards there could be</dt>
            <dd>
              <Digits value={possible} />
            </dd>
            <dd className="hint">
              {n * n}! = {n * n} × {n * n - 1} × {n * n - 2} × … × 2 × 1
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
}
