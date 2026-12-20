// "At this rate": when the index would be finished. Two estimates, each set against the age of the universe and the time
// the Sun has left. Shown only when there is a full day of data (shared/estimate.ts decides).
import { type Estimate, type Horizon, RANDOM_FACTOR } from '../shared/estimate';
import { grouped, inWords, writtenText } from '../shared/figures';

function Years({ title, horizon }: { title: string; horizon: Horizon }) {
  return (
    <div>
      <dt>{title}</dt>
      <dd>
        about <b className="years">{inWords(horizon.years)}</b> years
      </dd>
      <dd className="hint">
        {inWords(horizon.universe)} times the age of the universe, and {inWords(horizon.sun)} times
        the time the Sun has left.
      </dd>
    </div>
  );
}

export function BoardsRate({ estimate, different }: { estimate: Estimate; different: bigint }) {
  const days = writtenText(estimate.days) === '1' ? 'day' : 'days';
  return (
    <section className="card" aria-labelledby="rate-title">
      <h2 id="rate-title">At this rate</h2>
      <p>
        {grouped(different)} different {different === 1n ? 'board' : 'boards'} in{' '}
        {inWords(estimate.days)} {days}: about {inWords(estimate.perDay)} a day.
      </p>
      <dl className="counts">
        <Years title="If no board ever came up twice" horizon={estimate.noRepeats} />
        <Years
          title={`Dealing at random, as the game does (about ${RANDOM_FACTOR} times longer)`}
          horizon={estimate.atRandom}
        />
      </dl>
    </section>
  );
}
