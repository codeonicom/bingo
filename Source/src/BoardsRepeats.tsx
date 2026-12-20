// Repeats: boards that came up more than once. By chance that should never happen, so each one was somebody's choice.
// The figures are the server's alone: the computer's boards have a section of their own.
import type { PlaceTotals } from '../shared/boards-reply';
import { birthdayDeals } from '../shared/estimate';
import { inWords } from '../shared/figures';
import { Digits } from './Digits';

export function BoardsRepeats({ totals, possible }: { totals: PlaceTotals; possible: bigint }) {
  const again = totals.seen - totals.distinct;
  const turned = totals.distinct - totals.shapes;
  const byChance = totals.how.dealt + totals.how.jumbled;
  const even = birthdayDeals(possible);
  return (
    <section className="card" aria-labelledby="repeats-title">
      <h2 id="repeats-title">Repeats</h2>
      <dl className="counts">
        <div>
          <dt>Times a board came up again</dt>
          <dd>
            <Digits value={again} />
          </dd>
          <dd className="hint">The same board, dealt again.</dd>
        </div>
        <div>
          <dt>Turned or mirrored copies</dt>
          <dd>
            <Digits value={turned} />
          </dd>
          <dd className="hint">
            Different boards that are a copy of one already seen, turned over or mirrored.
          </dd>
        </div>
      </dl>
      <p>
        Nobody should see a board twice by chance. An even chance of one repeat takes about{' '}
        {even && inWords(even)} random boards, and this server has dealt <Digits value={byChance} />{' '}
        by chance.{' '}
        {again === 0
          ? 'So far, nobody has.'
          : 'Every repeat here was somebody\u2019s choice: a pattern, or a board built by hand.'}
      </p>
    </section>
  );
}
