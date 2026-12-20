// The boards of games against the computer, apart from the server's. They are made in the player's browser, where the
// server cannot see how, so no figure here is ever added to the ones above.
import type { PlaceTotals } from '../shared/boards-reply';
import { Digits } from './Digits';

export function BoardsComputer({ totals }: { totals: PlaceTotals }) {
  const named = Object.values(totals.patterns).reduce((sum, count) => sum + count, 0);
  return (
    <section className="card" aria-labelledby="computer-title">
      <h2 id="computer-title">From games against the computer</h2>
      <p className="muted">
        These boards are made in the player&rsquo;s browser, where the server cannot watch, so they
        are counted apart and never added to the figures above. A game is counted when it ends and
        is reported, which takes a ticket and is limited to 60 an hour. A game called off, or lost
        on the way, leaves none.
      </p>
      {totals.seen === 0 ? (
        <p>None yet.</p>
      ) : (
        <dl className="counts">
          <div>
            <dt>Boards reported</dt>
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
          </div>
          <div>
            <dt>Times a board came up again</dt>
            <dd>
              <Digits value={totals.seen - totals.distinct} />
            </dd>
          </div>
          <div>
            <dt>Boards that were a named pattern</dt>
            <dd>
              <Digits value={named} />
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
