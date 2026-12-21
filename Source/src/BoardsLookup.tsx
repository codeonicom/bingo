// "Look up a board": type or paste a number, or pick one, and see that board, what it is called if it has a name, its
// shape, and whether the server has ever dealt it. The board is worked out here from the number, so it shows even
// when the index cannot be reached; only what the index knows (dealt or not, and when) comes from the server.
import { type FormEvent, useState } from 'react';
import { type BoardLookup, SHOWN_SIZE } from '../shared/boards-reply';
import { type NumberRead, readBoardNumber, type Refusal } from '../shared/board-number';
import { PATTERNS, patternOf } from '../shared/patterns';
import { boardAt, boardCount } from '../shared/rank';
import { wordsOf } from '../shared/references';
import { shapeOf, symmetries } from '../shared/shape';
import { BoardPicture } from './BoardPicture';
import { addressOfBoard, dayLabel, go, randomRank, timesText } from './boards';
import { Digits } from './Digits';
import { Link } from './Link';

/** What to say to a number that is not a board: kind, and what to do instead. */
export function RefusalText({ why, n }: { why: Refusal; n: number }) {
  const total = boardCount(n);
  switch (why) {
    case 'empty':
      return <>Type a number first. 0 is a good place to start.</>;
    case 'negative':
      return <>Boards start at 0, so there is nothing below it.</>;
    case 'fraction':
      return <>Boards come whole. Try a number without a decimal point.</>;
    case 'letters':
      return <>That is not a number. Digits only; commas and spaces are fine.</>;
    case 'too-big':
      return (
        <>
          That is past the last board. There are {wordsOf(total, 1n)} boards, numbered 0 to{' '}
          <Digits value={total - 1n} />.
        </>
      );
  }
}

/** What the index says about the board, in a sentence or two. */
function Seen({ lookup }: { lookup: BoardLookup }) {
  const { serverTimes, browserTimes, firstDay } = lookup;
  if (serverTimes === 0 && browserTimes === 0) return <p>Not dealt yet. Almost none have been.</p>;
  return (
    <p>
      {serverTimes > 0
        ? `Dealt by this server ${timesText(serverTimes)}.`
        : 'Never dealt by this server.'}
      {browserTimes > 0 && ` Games against the computer reported it ${timesText(browserTimes)}.`}
      {firstDay && ` First seen on ${dayLabel(firstDay)}.`}
    </p>
  );
}

/** The board with this number and what is known about it. `lookup` is null while the index is asked, and `failed` when it could not be. */
function Found({
  rank,
  n,
  lookup,
  failed,
}: {
  rank: bigint;
  n: number;
  lookup: BoardLookup | null;
  failed: boolean;
}) {
  const board = boardAt(rank, n)!;
  const name = PATTERNS.find((pattern) => pattern.id === patternOf(board))?.name;
  const versions = symmetries(n).length;
  const shape = shapeOf(board)!;
  return (
    <div className="found">
      <BoardPicture board={board} caption={`Board number ${rank}`} />
      <div className="facts">
        <h3>
          Board no. <Digits value={rank} />
        </h3>
        {name && <p>This is the {name} board.</p>}
        {lookup ? (
          <Seen lookup={lookup} />
        ) : (
          <p className="muted">
            {failed
              ? 'The index could not be reached to say whether it was dealt.'
              : 'Asking the index…'}
          </p>
        )}
        <p className="muted">
          Shape no. <Digits value={shape} />, shared by {versions} boards on {n} by {n}.
          {lookup &&
            (lookup.shapeSeen === 0
              ? ' None of them has been dealt.'
              : ` ${lookup.shapeSeen} of them ${lookup.shapeSeen === 1 ? 'has' : 'have'} been dealt.`)}
        </p>
      </div>
    </div>
  );
}

/** The result of a lookup, or the way to start one. */
export function LookupResult({
  entry,
  lookup,
  failed,
  n,
}: {
  entry: NumberRead | null;
  lookup: BoardLookup | null;
  failed: boolean;
  n: number;
}) {
  if (entry === null) return null;
  if (!entry.ok)
    return (
      <p className="problem">
        <RefusalText why={entry.why} n={n} />
      </p>
    );
  return <Found rank={entry.rank} n={n} lookup={lookup} failed={failed} />;
}

/** The box for a number, and the buttons. It keeps what is typed until the address changes. */
export function LookupForm({ initial, n }: { initial: string; n: number }) {
  const [text, setText] = useState(initial);
  const [empty, setEmpty] = useState(false);

  function look(event: FormEvent) {
    event.preventDefault();
    const read = readBoardNumber(text, n);
    if (read.ok) go(addressOfBoard(read.rank));
    else if (read.why === 'empty') setEmpty(true);
    // A number that is not a board goes to its address too, so the page says why there, and the link can be shared.
    else go('/boards/' + encodeURIComponent(text.trim()));
  }

  const last = boardCount(n) - 1n;
  return (
    <form onSubmit={look} className="lookup-form">
      <label htmlFor="board-number">Board number</label>
      <div className="row">
        <input
          id="board-number"
          className="code"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setEmpty(false);
          }}
          inputMode="numeric"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="A number, such as 0"
        />
        <button className="button primary">Show board</button>
      </div>
      {empty && (
        <p className="problem">
          <RefusalText why="empty" n={n} />
        </p>
      )}
      <p className="links">
        <Link href={addressOfBoard(0n)}>First board</Link>
        <Link href={addressOfBoard(last)}>Last board</Link>
        <button
          type="button"
          className="link-button"
          onClick={() => go(addressOfBoard(randomRank(n)))}
        >
          Pick one at random
        </button>
      </p>
    </form>
  );
}

/** The whole card: the box for a number and what it found. `lookup` is the index's answer, which counts only if it is for this number. */
export function LookupCard({
  rank,
  lookup,
  failed,
}: {
  rank: string | null;
  lookup: BoardLookup | null;
  failed: boolean;
}) {
  const entry = rank === null ? null : readBoardNumber(rank, SHOWN_SIZE);
  const answer = lookup && entry?.ok && lookup.rank === entry.key ? lookup : null;
  return (
    <section className="card lookup" aria-labelledby="lookup-title">
      <h2 id="lookup-title">Look up a board</h2>
      <LookupForm key={rank ?? ''} initial={rank ?? ''} n={SHOWN_SIZE} />
      <div className="lookup-result" aria-live="polite">
        <LookupResult entry={entry} lookup={answer} failed={failed} n={SHOWN_SIZE} />
      </div>
    </section>
  );
}
