// "How big is 15.5 septillion?": a ladder from a thousand to a septillion, each step a thousand of the one before. The
// picture is a thousand dots; zooming out shrinks the whole picture into the first dot of the next one. The same facts
// are a list beside it, so nothing is only in the picture. With reduced motion the picture changes without moving.
import { useState } from 'react';
import { grouped } from '../shared/figures';
import { duration, ladder, wordsOf } from '../shared/references';

/** The picture is 40 by 25 dots: a thousand. */
const ACROSS = 40;
const DOWN = 25;
const CELL = 10;
/** The last picture drawn inside the first dot: 8 units wide where the picture is 400, so 1/50 of it (boards.css zooms by 50). */
const SHRUNK = 8 / (ACROSS * CELL);

function Dots({ step }: { step: number }) {
  return (
    <svg
      className="dots"
      viewBox={`0 0 ${ACROSS * CELL} ${DOWN * CELL}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id="dot" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
          <rect x="1" y="1" width="8" height="8" rx="2" />
        </pattern>
        <pattern
          id="dot-small"
          width={CELL}
          height={CELL}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(1 1) scale(${SHRUNK})`}
        >
          <rect x="1" y="1" width="8" height="8" rx="2" className="small" />
        </pattern>
      </defs>
      <g key={step} className={step > 0 ? 'out' : undefined}>
        <rect
          x="0"
          y="0"
          width={ACROSS * CELL}
          height={DOWN * CELL}
          fill="url(#dot)"
          className="all"
        />
        {step > 0 && (
          <>
            <rect x="0.5" y="0.5" width="9" height="9" className="blank" />
            <rect x="1" y="1" width="8" height="5" fill="url(#dot-small)" className="last" />
            <rect x="1" y="1" width="8" height="5" className="frame" />
          </>
        )}
      </g>
    </svg>
  );
}

export function BoardsLadder({ possible }: { possible: bigint }) {
  const rungs = ladder();
  const [step, setStep] = useState(0);
  const rung = rungs[step];
  const all = wordsOf(possible, 1n);
  const each =
    step === 0
      ? 'Each dot is one.'
      : `Each dot is ${step === 1 ? 'a thousand' : 'a ' + rungs[step - 1].name}. The orange one is the whole last picture.`;
  return (
    <section className="card ladder span-all" aria-labelledby="ladder-title">
      <h2 id="ladder-title">How big is {all}?</h2>
      <p className="lead">
        A thousand dots, then a thousand of those, and so on. Counting at one a second, without
        sleeping.
      </p>
      <div className="ladder-body">
        <figure className="picture">
          <Dots step={step} />
          <figcaption aria-live="polite">
            <b>A {rung.name}</b> is a thousand {step === 0 ? 'ones' : rungs[step - 1].name + 's'}.{' '}
            {each}
          </figcaption>
          <div className="zoom-row">
            {step < rungs.length - 1 ? (
              <button type="button" className="button primary" onClick={() => setStep(step + 1)}>
                Zoom out a thousand times
              </button>
            ) : (
              <button type="button" className="button" onClick={() => setStep(0)}>
                Start again
              </button>
            )}
          </div>
        </figure>
        <ol className="rungs">
          {rungs.map((item, index) => (
            <li
              key={item.name}
              className={index === step ? 'here' : index < step ? 'past' : undefined}
            >
              <span className="name">A {item.name}</span>
              <span className="zeros">1 and {grouped(item.value.toString().length - 1)} zeros</span>
              <span className="time">Counting to it: {item.counting}</span>
            </li>
          ))}
          <li className="boards">
            <span className="name">{all} boards</span>
            <span className="zeros">{wordsOf(possible, 10n ** 24n)} times a septillion</span>
            <span className="time">Counting to it: {duration(possible)}</span>
          </li>
        </ol>
      </div>
    </section>
  );
}
