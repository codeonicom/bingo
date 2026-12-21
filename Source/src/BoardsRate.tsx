// "When will it be done?": the year the last board turns up, at the pace so far, dealing at random as the game does,
// and set against the age of the universe. Shown once there is a full day of data (shared/estimate.ts decides).
import { type Estimate, RANDOM_FACTOR } from '../shared/estimate';
import { writtenText } from '../shared/figures';
import { finishYear } from '../shared/progress';
import { words } from '../shared/references';

export function BoardsRate({
  estimate,
  different,
  possible,
  firstDay,
  now,
}: {
  estimate: Estimate | null;
  different: bigint;
  possible: bigint;
  firstDay: number | null;
  now: number;
}) {
  const year =
    estimate && firstDay !== null
      ? finishYear({
          different,
          possible,
          elapsed: BigInt(Math.floor(now - firstDay)),
          year: new Date(now).getUTCFullYear(),
        })
      : null;
  return (
    <section className="card rate" aria-labelledby="rate-title">
      <h2 id="rate-title">When will it be done?</h2>
      {estimate && year ? (
        <>
          <p className="label">At today&rsquo;s pace, the last board turns up in about the year</p>
          <p className="huge">{words(year)}</p>
          <p>
            That is about {words(estimate.atRandom.universe)} times the age of the universe from
            now. The pace so far: about {words(estimate.perDay)} new boards a day, over{' '}
            {words(estimate.days)} {writtenText(estimate.days) === '1' ? 'day' : 'days'}.
          </p>
          <p className="muted">
            The game deals at random, so near the end it mostly deals boards it has seen, which
            takes about {RANDOM_FACTOR.toString()} times longer. If no board ever came up twice, it
            would still take about {words(estimate.noRepeats.years)} years.
          </p>
        </>
      ) : different === 0n ? (
        <>
          <p className="huge">Never</p>
          <p>It has not started. That is one way never to finish.</p>
        </>
      ) : (
        <>
          <p className="huge">Ask tomorrow</p>
          <p>The estimate needs a full day of boards.</p>
        </>
      )}
    </section>
  );
}
