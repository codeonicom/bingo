// Two boards to look at: the last board this browser played, and where it sits on the line from the first board to the
// last; and a board picked at random here, with the chance it has ever been dealt. Both are worked out in the browser
// from their numbers, and neither is sent anywhere.
import { useState } from 'react';
import { placeOnLine } from '../shared/progress';
import { boardAt } from '../shared/rank';
import { wordsOf } from '../shared/references';
import { BoardPicture } from './BoardPicture';
import { addressOfBoard, randomRank } from './boards';
import { Digits } from './Digits';
import { Link } from './Link';

/** Where a board sits on the line from board 0 to the last board, as a picture with its words beside it. */
function Place({ rank, possible }: { rank: bigint; possible: bigint }) {
  const percent = placeOnLine(rank, possible);
  return (
    <div className="place">
      <span className="track" aria-hidden="true">
        <span className="spot" style={{ left: `${percent}%` }} />
      </span>
      <p className="muted">
        It sits {percent === 0 ? 'right at the start' : `about ${percent}% of the way`} from the
        first board to the last.
      </p>
    </div>
  );
}

export function BoardsYours({ last, possible }: { last: bigint; possible: bigint }) {
  const board = boardAt(last, 5);
  if (!board) return null;
  return (
    <section className="card board-card" aria-labelledby="last-title">
      <h2 id="last-title">Your last board</h2>
      <div>
        <BoardPicture board={board} caption={`Your last board, number ${last}`} />
        <div className="about">
          <p>
            Your last board was no. <Digits value={last} />.
          </p>
          <Place rank={last} possible={possible} />
          <p>The chance of being dealt it again: 1 in {wordsOf(possible, 1n)}.</p>
          <p className="links">
            <Link href={addressOfBoard(last)}>Look it up</Link>
          </p>
        </div>
      </div>
    </section>
  );
}

export function BoardsSample({
  first,
  different,
  possible,
}: {
  first: bigint;
  different: bigint;
  possible: bigint;
}) {
  const [rank, setRank] = useState(first);
  const board = boardAt(rank, 5)!;
  return (
    <section className="card board-card" aria-labelledby="sample-title">
      <h2 id="sample-title">A board picked at random</h2>
      <div>
        <BoardPicture board={board} caption={`Board number ${rank}`} />
        <div className="about" aria-live="polite">
          <p>
            Board no. <Digits value={rank} />.
          </p>
          <Place rank={rank} possible={possible} />
          <p>
            {different === 0n
              ? 'Nobody has been dealt it. Nobody has been dealt any.'
              : `The chance it has ever been dealt here: about 1 in ${wordsOf(possible, different)}.`}
          </p>
          <p className="links">
            <button type="button" className="link-button" onClick={() => setRank(randomRank())}>
              Pick another
            </button>
            <Link href={addressOfBoard(rank)}>Look it up</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
