// /boards and /boards/NUMBER: the board index. Every board has a number, and every board the server deals is written down
// under it. This page shows how far that has got out of all of them, what 15.5 septillion is like, takes a number and
// shows its board, and keeps a straight face about the rest. The figures come from `GET /api/boards`
// (worker/boards-route.ts); what does not need them (the ladder and the comparisons) shows even when it cannot be had.
import { useEffect, useState } from 'react';
import type { BoardsReply } from '../shared/boards-reply';
import { SHOWN_SIZE } from '../shared/boards-reply';
import { readBoardNumber } from '../shared/board-number';
import { finishEstimate } from '../shared/estimate';
import { grouped } from '../shared/figures';
import { boardCount } from '../shared/rank';
import { BoardsComputer } from './BoardsComputer';
import { BoardsCount } from './BoardsCount';
import { BoardsFirst } from './BoardsFirst';
import { BoardsHero } from './BoardsHero';
import { BoardsLadder } from './BoardsLadder';
import { BoardsLine } from './BoardsLine';
import { LookupCard } from './BoardsLookup';
import { BoardsMilestones } from './BoardsMilestones';
import { BoardsPatterns } from './BoardsPatterns';
import { BoardsRace } from './BoardsRace';
import { BoardsRate } from './BoardsRate';
import { BoardsReferences } from './BoardsReferences';
import { BoardsRepeats } from './BoardsRepeats';
import { BoardsSample, BoardsYours } from './BoardsYours';
import { fetchBoards, lastBoardRank, randomRank } from './boards';
import { LoadProblem } from './LoadProblem';
import './boards.css';
import './boards-more.css';

type Load = { reply: BoardsReply } | 'failed' | 'loading';

/** The page. `rank` is the text after /boards/ in the address, or null for /boards. */
export function BoardsPage({ rank }: { rank: string | null }) {
  const entry = rank === null ? null : readBoardNumber(rank, SHOWN_SIZE);
  const key = entry?.ok ? entry.key : null;
  const [load, setLoad] = useState<Load>('loading');
  const [now] = useState(Date.now);
  const [last] = useState(lastBoardRank);
  const [sample] = useState(() => randomRank());
  const [attempt, setAttempt] = useState(0);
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
  }, [key, attempt]);

  function tryAgain() {
    setLoad('loading');
    setAttempt((was) => was + 1);
  }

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
      onRetry={tryAgain}
      rank={rank}
      now={now}
      last={last}
      sample={sample}
    />
  );
}

/** The figures from the index, in the order the page shows them. */
function Figures({
  reply,
  now,
  last,
  sample,
}: {
  reply: BoardsReply;
  now: number;
  last: bigint | null;
  sample: bigint;
}) {
  const possible = BigInt(reply.possible);
  const { server } = reply;
  const different = BigInt(server.distinct);
  const estimate = server.first
    ? finishEstimate({ different, possible, firstDay: server.first.at, now })
    : null;
  const chance = server.line.reduce((sum, count) => sum + count, 0);
  return (
    <>
      <BoardsHero totals={server} possible={possible} />
      <BoardsCount totals={server} n={reply.n} />
      <BoardsLadder possible={possible} />
      <BoardsReferences possible={possible} />
      <BoardsRace possible={possible} />
      <BoardsRate
        estimate={estimate}
        different={different}
        possible={possible}
        firstDay={server.first?.at ?? null}
        now={now}
      />
      <BoardsMilestones different={different} possible={possible} />
      <div className="span-all board-row">
        {last !== null && <BoardsYours last={last} possible={possible} />}
        <BoardsSample first={sample} different={different} possible={possible} />
        {server.first && <BoardsFirst first={server.first} n={reply.n} />}
      </div>
      {server.seen > 0 && <BoardsPatterns totals={server} n={reply.n} />}
      {chance > 0 && <BoardsLine line={server.line} />}
      {server.seen > 0 && <BoardsRepeats totals={server} possible={possible} />}
      <BoardsComputer totals={reply.browser} />
    </>
  );
}

/**
 * The page for what is known: `reply` is null while it is loading or when it could not be had (`failed`). Takes
 * everything as properties so each state can be drawn in a test.
 */
export function BoardsView({
  reply,
  failed,
  onRetry,
  rank,
  now,
  last,
  sample,
}: {
  reply: BoardsReply | null;
  failed: boolean;
  onRetry: () => void;
  rank: string | null;
  now: number;
  last: bigint | null;
  sample: bigint;
}) {
  const finding = <LookupCard rank={rank} lookup={reply?.lookup ?? null} failed={failed} />;
  const possible = boardCount(SHOWN_SIZE);
  return (
    <div className="home boards-page">
      <header className="intro span-all">
        <p className="eyebrow">Every board has a number</p>
        <h1>The board index</h1>
        <p className="lead">
          Every board this server deals is given its number and written down. This is how far that
          has got.
        </p>
      </header>
      {rank !== null && finding}
      {reply ? (
        <Figures reply={reply} now={now} last={last} sample={sample} />
      ) : (
        <>
          {failed ? (
            <LoadProblem className="span-all" onRetry={onRetry}>
              The index could not be reached just now. Please try again in a moment.
            </LoadProblem>
          ) : (
            <p className="status span-all">Loading…</p>
          )}
          <BoardsLadder possible={possible} />
          <BoardsReferences possible={possible} />
        </>
      )}
      {rank === null && finding}
    </div>
  );
}
