// Every number called so far, in order, each in the colour of the player who called it.
import type { Call } from './Board';

export function Calls({ calls, theirName }: { calls: readonly Call[]; theirName: string }) {
  return (
    <div className="calls">
      <div className="calls-top">
        <span>Called so far</span>
        <span className="key">
          <span className="mine">you</span>
          <span className="theirs">
            <bdi>{theirName}</bdi>
          </span>
        </span>
      </div>
      {calls.length === 0 ? (
        <p className="none">Nothing yet.</p>
      ) : (
        <ol>
          {calls.map(({ number, mine }) => (
            <li
              key={number}
              className={mine ? 'mine' : 'theirs'}
              aria-label={number + ', called by ' + (mine ? 'you' : theirName)}
            >
              {number}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
