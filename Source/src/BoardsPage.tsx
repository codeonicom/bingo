// /boards and /boards/NUMBER: the board index. Every board has a number, and every board the server deals is written down
// under it. This page shows how far that has got out of all of them, takes a number and shows its board, and keeps a
// straight face about the rest. The figures come from `GET /api/boards` (worker/boards-route.ts).
import { useEffect, useState } from 'react';
import type { BoardsReply } from '../shared/boards-reply';
import { SHOWN_SIZE } from '../shared/boards-reply';
import { readBoardNumber } from '../shared/board-number';
import { finishEstimate } from '../shared/estimate';
import { grouped } from '../shared/figures';
import { BoardsComputer } from './BoardsComputer';
import { BoardsCount } from './BoardsCount';
import { BoardsFirst } from './BoardsFirst';
import { BoardsLine } from './BoardsLine';
import { LookupCard } from './BoardsLookup';
import { BoardsPatterns } from './BoardsPatterns';
import { BoardsRate } from './BoardsRate';
import { BoardsRepeats } from './BoardsRepeats';
import { addressOfBoard, fetchBoards, lastBoardRank } from './boards';
import { Digits } from './Digits';
import { Link } from './Link';
import './boards.css';

type Load = { reply: BoardsReply } | 'failed' | 'loading';

/** The page. `rank` is the text after /boards/ in the address, or null for /boards. */
export function BoardsPage({ rank }: { rank: string | null }) {
  const entry = rank === null ? null : readBoardNumber(rank, SHOWN_SIZE);
  const key = entry?.ok ? entry.key : null;
  const [load, setLoad] = useState<Load>('loading');
  const [now] = useState(Date.now);
  const [last] = useState(lastBoardRank);
  const title =
    entry?.ok === true ? `Board no. ${grouped(entry.rank)} - Bingo` : 'Board index - Bingo';

  useEffect(() => {
    let current = true;
    void fetchBoards(key).then((reply) => {
      if (current) setLoad(reply ? { reply } : 'failed');
    });
    return () => {
      current = false;
    };
  }, [key]);

  // A new number moves the lookup to the top of the page, and a visit starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [rank]);

  useEffect(() => {
    document.title = title;
    return () => {
      document.title = 'Bingo';
    };
  }, [title]);

  return (
    <BoardsView
      reply={typeof load === 'object' ? load.reply : null}
      failed={load === 'failed'}
      rank={rank}
      now={now}
      last={last}
    />
  );
}

/**
 * The page for what is known: `reply` is null while it is loading or when it could not be had (`failed`). Takes
 * everything as properties so each state can be drawn in a test.
 */
export function BoardsView({
  reply,
  failed,
  rank,
  now,
  last,
}: {
  reply: BoardsReply | null;
  failed: boolean;
  rank: string | null;
  now: number;
  last: bigint | null;
}) {
  const finding = <LookupCard rank={rank} lookup={reply?.lookup ?? null} failed={failed} />;

  const intro = (
    <header className="intro">
      <h1>The board index</h1>
      <p className="lead">
        Every board this server deals is given its number and written down. This is how far that has
        got.
      </p>
    </header>
  );

  if (!reply) {
    return (
      <div className="home boards-page">
        {intro}
        {finding}
        {failed ? (
          <p className="problem" role="alert">
            The index could not be reached just now. Please try again in a moment.
          </p>
        ) : (
          <p className="status">Loading…</p>
        )}
      </div>
    );
  }

  const possible = BigInt(reply.possible);
  const { server } = reply;
  const estimate = server.first
    ? finishEstimate({
        different: BigInt(server.distinct),
        possible,
        firstDay: server.first.at,
        now,
      })
    : null;
  const chance = server.line.reduce((sum, count) => sum + count, 0);
  return (
    <div className="home boards-page">
      {intro}
      {rank !== null && finding}
      <BoardsCount totals={server} possible={possible} n={reply.n} />
      {last !== null && (
        <section className="card" aria-labelledby="last-title">
          <h2 id="last-title">Your last board</h2>
          <p>
            Your last board was no. <Digits value={last} /> of <Digits value={possible} />.{' '}
            <Link href={addressOfBoard(last)}>Look it up</Link>
          </p>
        </section>
      )}
      {estimate && <BoardsRate estimate={estimate} different={BigInt(server.distinct)} />}
      {chance > 0 && <BoardsLine line={server.line} possible={possible} />}
      {server.seen > 0 && <BoardsRepeats totals={server} possible={possible} />}
      {server.seen > 0 && <BoardsPatterns totals={server} n={reply.n} />}
      {server.first && <BoardsFirst first={server.first} n={reply.n} />}
      <BoardsComputer totals={reply.browser} />
      {rank === null && finding}
    </div>
  );
}
