// "A million a second": a machine dealing a million boards every second while this card is on screen, beside what is
// left, which does not move. The count is written straight into the page each frame, not through React. It runs only
// on screen with the tab in front, can be paused, and with reduced motion is a still sum for one minute instead.
import { type RefObject, useEffect, useRef, useState } from 'react';
import { UNIVERSE_YEARS } from '../shared/estimate';
import { grouped } from '../shared/figures';
import { yearsAt } from '../shared/progress';
import { words, wordsOf, YEAR_SECONDS } from '../shared/references';
import { useOnScreen, useReducedMotion, useTabInFront } from './motion';

/** The machine's speed, in boards a second. */
export const PER_SECOND = 1_000_000n;

function useRace(running: boolean, out: RefObject<HTMLElement | null>) {
  const total = useRef(0);
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      total.current += now - last;
      last = now;
      const dealt = BigInt(Math.floor(total.current)) * (PER_SECOND / 1000n);
      if (out.current) out.current.textContent = grouped(dealt);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, out]);
}

export function BoardsRace({ possible }: { possible: bigint }) {
  const card = useRef<HTMLElement>(null);
  const count = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const onScreen = useOnScreen(card);
  const front = useTabInFront();
  const [paused, setPaused] = useState(false);
  useRace(!still && !paused && onScreen && front, count);
  const universes = wordsOf(possible, PER_SECOND * YEAR_SECONDS * UNIVERSE_YEARS);
  return (
    <section className="card race" ref={card} aria-labelledby="race-title">
      <h2 id="race-title">A million a second</h2>
      <p>Suppose a machine dealt a million boards every second, starting now.</p>
      <dl className="counts">
        <div>
          <dt>{still ? 'Dealt in the first minute' : 'Dealt while you watched'}</dt>
          <dd className="racing">
            {still ? (
              grouped(PER_SECOND * 60n)
            ) : (
              <>
                <b ref={count} aria-hidden="true">
                  0
                </b>
                <span className="sr">A million more every second.</span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Still to deal</dt>
          <dd>{wordsOf(possible, 1n)}</dd>
        </div>
        <div>
          <dt>Time it needs</dt>
          <dd>about {words(yearsAt(possible, PER_SECOND))} years</dd>
          <dd className="hint">About {universes} times the age of the universe.</dd>
        </div>
      </dl>
      {!still && (
        <button type="button" className="link-button" onClick={() => setPaused(!paused)}>
          {paused ? 'Start the machine' : 'Stop the machine'}
        </button>
      )}
    </section>
  );
}
