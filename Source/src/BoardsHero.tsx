// The top of the board index: how many different boards so far, out of 15.5 septillion, and a bar to scale that can be
// zoomed in a thousand times at a go until the orange part shows, if it ever does. The only place the page writes all
// 26 digits of 25! is "The exact numbers", one tap away. Every figure is worked out in whole numbers.
import { useState } from 'react';
import type { PlaceTotals } from '../shared/boards-reply';
import { grouped, percentOf, scientific } from '../shared/figures';
import { MOST_ZOOMS, SEEN_AT, sunLine, zoomedFill } from '../shared/progress';
import { countWords, spoken, words, wordsOf } from '../shared/references';
import { Digits } from './Digits';

/** What the zoom has shown so far, in a sentence. */
function zoomText(zooms: number, fill: bigint, different: bigint): string {
  if (zooms === 0) return 'The bar is to scale.';
  const times = `Zoomed in ${spoken(scientific(1000n ** BigInt(zooms), 1n)!)} times.`;
  if (fill >= SEEN_AT) return `${times} There it is.`;
  if (zooms === MOST_ZOOMS)
    return `${times} Still nothing.${different === 0n ? ' Nothing has been dealt yet.' : ''}`;
  return `${times} Still nothing to see.`;
}

function Bar({ different, possible }: { different: bigint; possible: bigint }) {
  const [zooms, setZooms] = useState(0);
  const fill = zoomedFill(different, possible, zooms);
  const share = percentOf(different, possible);
  const meaning = `${share.exact ? '' : 'about '}${share.text} percent done: ${grouped(different)} of ${words(scientific(possible, 1n)!)} boards`;
  const done = fill >= SEEN_AT || zooms === MOST_ZOOMS;
  const shown = possible / 1000n ** BigInt(zooms);
  return (
    <div className="zoom">
      <div
        key={zooms}
        className={'meter' + (zooms > 0 ? ' zoomed' : '')}
        role="progressbar"
        aria-label="Different boards seen, as a share of all boards"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        aria-valuetext={meaning}
      >
        <span className="fill" style={{ width: `${Number(fill) / 100}%` }} />
      </div>
      <p className="ends" aria-hidden="true">
        <span>0</span>
        <span>{shown > 0n ? countWords(shown) : '1'}</span>
      </p>
      <div className="zoom-row">
        <p className="muted" aria-live="polite">
          {zoomText(zooms, fill, different)}
        </p>
        {done ? (
          <button type="button" className="button" onClick={() => setZooms(0)}>
            Back to the start
          </button>
        ) : (
          <button type="button" className="button" onClick={() => setZooms(zooms + 1)}>
            Zoom in a thousand times
          </button>
        )}
      </div>
    </div>
  );
}

export function BoardsHero({ totals, possible }: { totals: PlaceTotals; possible: bigint }) {
  const different = BigInt(totals.distinct);
  const share = percentOf(different, possible);
  return (
    <section className="card hero span-all" aria-labelledby="hero-title">
      <h2 id="hero-title" className="sr">
        How far along
      </h2>
      <div className="hero-figures">
        <p className="so-far">
          <span className="label">Different boards dealt so far</span>
          <b className="big">
            <Digits value={different} />
          </b>
        </p>
        <p className="out-of">
          <span className="label">out of</span>
          <b className="huge">{wordsOf(possible, 1n)}</b>
          <span className="label">boards there could be</span>
        </p>
      </div>
      {totals.seen === 0 && <p className="muted">No boards yet.</p>}
      <Bar different={different} possible={possible} />
      <p className="sun">{sunLine(different, possible)}</p>
      <details className="exact">
        <summary>The exact numbers</summary>
        <dl className="counts">
          <div>
            <dt>Boards there could be</dt>
            <dd>
              <Digits value={possible} />
            </dd>
            <dd className="hint">
              25! = 25 × 24 × 23 × … × 2 × 1: every way to put 1 to 25 on 25 squares.
            </dd>
          </div>
          <div>
            <dt>{share.exact ? 'Done' : 'Done, about'}</dt>
            <dd className="share">
              <span className="zeros">{share.lead}</span>
              <span className="sig">{share.rest}</span> %
            </dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
