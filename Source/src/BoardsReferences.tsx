// "Put another way": 15.5 septillion set beside things a person knows, each one a figure, a sentence and the sum behind
// it, one tap away. The figures are worked out in shared/references.ts, where each constant says where it comes from.
import { references } from '../shared/references';

export function BoardsReferences({ possible }: { possible: bigint }) {
  return (
    <section className="span-all references" aria-labelledby="references-title">
      <h2 id="references-title">Put another way</h2>
      <ul className="reference-list">
        {references(possible).map((reference) => (
          <li key={reference.id} className={'card reference ' + reference.id}>
            <p className="figure">
              <b>{reference.figure}</b> <span>{reference.label}</span>
            </p>
            <p>{reference.text}</p>
            <details>
              <summary>The sum{reference.estimate && ', from an estimate'}</summary>
              <p>{reference.maths}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
