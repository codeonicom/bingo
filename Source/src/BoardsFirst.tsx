// The first board the server ever dealt, which the page keeps for as long as the index does.
import type { PlaceTotals } from '../shared/boards-reply';
import { boardAt } from '../shared/rank';
import { BoardPicture } from './BoardPicture';
import { addressOfBoard, dayLabel } from './boards';
import { Digits } from './Digits';
import { Link } from './Link';

export function BoardsFirst({ first, n }: { first: NonNullable<PlaceTotals['first']>; n: number }) {
  const rank = BigInt(first.rank);
  const board = boardAt(rank, n);
  if (!board) return null;
  return (
    <section className="card board-card" aria-labelledby="first-title">
      <h2 id="first-title">The first board</h2>
      <div>
        <BoardPicture board={board} caption={`The first board, number ${rank}`} />
        <div className="about">
          <p>
            Board no. <Digits value={rank} />, first dealt on {dayLabel(first.at)}.
          </p>
          <p className="links">
            <Link href={addressOfBoard(rank)}>Look it up</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
