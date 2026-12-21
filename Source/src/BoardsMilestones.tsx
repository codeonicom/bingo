// Milestones: one board in every septillion, every sextillion and so on down to all of them. The first few come quickly;
// then they stop coming. Each says how many different boards it needs, and the next one how many are still to go.
import { milestones } from '../shared/progress';
import { countWords as count } from '../shared/references';

export function BoardsMilestones({ different, possible }: { different: bigint; possible: bigint }) {
  const steps = milestones(different, possible);
  const next = steps.findIndex((step) => !step.reached);
  return (
    <section className="card span-all milestones" aria-labelledby="milestones-title">
      <h2 id="milestones-title">Milestones</h2>
      <ol className="badges">
        {steps.map((step, index) => (
          <li
            key={step.name}
            className={step.reached ? 'reached' : index === next ? 'next' : 'later'}
          >
            <span className="what">
              {step.name === 'all' ? 'Every board' : `1 in every ${step.name}`}
            </span>
            <span className="need">{count(step.need)} boards</span>
            <span className="state">
              {step.reached
                ? 'Reached'
                : index === next
                  ? `${count(step.need - different)} to go`
                  : 'Not yet'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
