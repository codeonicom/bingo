// Every number called so far, in order, each in the colour of the player who called it and with that player's own
// mark, so the two are told apart without colour.
import type { Call } from './Board';
import { useDrawing } from './themes';

/** The mark a player's calls leave on the board, small. */
function Mark({ mine }: { mine: boolean }) {
  const look = useDrawing();
  return (
    <svg className="callmark" viewBox="0 0 100 100" aria-hidden="true">
      <g className={mine ? 'mine' : 'theirs'}>{look.mark(mine, 50, 50, mine ? 3 : 7)}</g>
    </svg>
  );
}

export function Calls({
  calls,
  theirName,
  over,
}: {
  calls: readonly Call[];
  theirName: string;
  /** The game is finished: these are the numbers called, not "so far". */
  over?: boolean;
}) {
  return (
    <div className="calls">
      <div className="calls-top">
        <span>{over ? 'Numbers called' : 'Called so far'}</span>
        <span className="key">
          <span className="mine">
            <Mark mine />
            you
          </span>
          <span className="theirs">
            <Mark mine={false} />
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
              <Mark mine={mine} />
              {number}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
