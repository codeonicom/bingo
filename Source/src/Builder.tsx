// The board builder: where a player in a Build room makes the board they will play. They start from a board the room
// dealt, and can jumble it, start from a named pattern, swap two squares (tap one, then another; drag one onto
// another; or with the keyboard), or clear it and place 1, 2, 3 themselves. Nothing is sent until "Use this board":
// the room checks and labels the board it gets. The jumble and pattern buttons only ask; the room answers with a new
// board to start from. So the builder does not know where the board goes, and can be used wherever a board is made.
import { useEffect, useId, useRef } from 'react';
import type { BoardHow } from '../shared/board-log';
import { SETUP_SECONDS } from '../shared/builder';
import { boardCount, rankOf } from '../shared/rank';
import type { Board } from '../shared/rules';
import { isDraftPattern, isFull, patternSaid, sameCells } from './builderBoard';
import { BuilderSquares } from './BuilderSquares';
import { Digits } from './Digits';
import { clockText } from './labels';
import { PatternPicker } from './PatternPicker';
import { useBuilderWork } from './useBuilderWork';
import { useCountdown } from './useCountdown';
import './builder.css';

export interface UseInfo {
  fromEmpty: boolean;
  byTimer: boolean;
  completed: boolean;
  differed: boolean;
}

export interface BuilderProps {
  n: number;
  /** The board the room gave to start from, or null when there is none (a room that began before the builder). */
  draft: { board: Board; how: BoardHow; pattern: string | null } | null;
  jumblesLeft: number;
  /** When the setup clock runs out, by the room's clock, and how far that is ahead of this device's; null deadline when no clock runs. */
  deadline: number | null;
  clockAhead: number;
  /** One player is waiting alone, so the clock has not started yet (and there is one to start). */
  clockWaits: boolean;
  /** The other player, once they are in: their name, whether they have used their board, and whether they are connected. */
  other: { name: string; ready: boolean; here: boolean } | null;
  /** The words on the button that hands the board in; "Use this board" when left out. */
  useLabel?: string;
  /** A refusal from the room, such as "No jumbles left", to show where the player is looking. */
  problem: string;
  /** Where to keep a board in the making so a refresh does not lose it; none keeps nothing. */
  storeKey?: string;
  onJumble: () => void;
  onPattern: (id: string) => void;
  /**
   * The player uses this board. `fromEmpty` is true when they cleared it and placed the numbers themselves, and
   * `byTimer` when the builder sent it itself because the setup clock was about to run out (the room would otherwise
   * play the board it dealt or last gave, and the swaps made since would be lost). `completed` says a half-placed
   * board had its rest filled at random first, and `differed` that the board is not the one the room gave.
   */
  onUse: (board: Board, info: UseInfo) => void;
  /** A later round: the heading takes the focus if nothing has it. */
  focusHeading?: boolean;
}

export function Builder(props: BuilderProps) {
  const { n, jumblesLeft, deadline, clockAhead, clockWaits, other, problem } = props;
  const mine = useBuilderWork(props);
  const { work } = mine;
  const seconds = useCountdown(deadline, clockAhead);
  const headingId = useId();

  const useButton = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const sent = useRef(false);
  // Back here for a new round: the button that was pressed has gone with the result, so the heading takes the focus.
  const heading = useRef<HTMLHeadingElement>(null);
  const { focusHeading } = props;
  useEffect(() => {
    if (focusHeading && (!document.activeElement || document.activeElement === document.body))
      heading.current?.focus();
  }, [focusHeading]);
  function use(byTimer = false) {
    if (sent.current) return; // pressed at the last moment, or sent by the timer: once
    sent.current = true;
    const board = mine.toUse(byTimer);
    props.onUse(board.cells, {
      fromEmpty: board.empty,
      byTimer,
      completed: board.completed,
      differed: !props.draft || !sameCells(board.cells, props.draft.board),
    });
  }
  // A board the room refused can be used again.
  useEffect(() => {
    if (props.problem) sent.current = false;
  }, [props.problem]);
  // With a second to go the board on screen is sent as it stands, so "the board you see" is the board played.
  const lastSecond = seconds !== null && seconds <= 1;
  useEffect(() => {
    if (!lastSecond) return;
    use(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, with the board as it is in the last second
  }, [lastSecond]);

  /** The last jumble turns its own button off, which would drop the keyboard's place: it goes to the next thing to do. */
  function jumble() {
    if (jumblesLeft <= 1)
      (isFull(work.cells)
        ? useButton.current
        : section.current?.querySelector<HTMLElement>('.pattern')
      )?.focus();
    props.onJumble();
  }
  /** A pattern that is already the board the room gave is put back on screen here, and asks the room for nothing. */
  function pattern(id: string) {
    // On a phone the patterns are below the board they change.
    section.current?.querySelector('.board.build')?.scrollIntoView({ block: 'nearest' });
    if (isDraftPattern(props.draft, id, n)) mine.restore(patternSaid(id));
    else props.onPattern(id);
  }

  const full = isFull(work.cells);
  const rank = full ? rankOf(work.cells) : null;
  return (
    <section className="place builder" aria-labelledby={headingId} ref={section}>
      <h2 id={headingId} tabIndex={-1} ref={heading}>
        Build your board
      </h2>

      {/* Against the computer there is no clock and nobody to wait for, so no room is kept for them. */}
      {(deadline !== null || clockWaits || other) && (
        <div className="gist">
          {deadline !== null ? (
            <p role="timer" className={seconds !== null && seconds <= 10 ? 'setup low' : 'setup'}>
              <b className="time">{clockText(seconds ?? 0)}</b> left. When time runs out you play
              the board you see.
            </p>
          ) : (
            clockWaits && (
              <p className="setup">
                Take your time. You get {SETUP_SECONDS} seconds once your friend joins.
              </p>
            )
          )}
          {other && (
            <p className="muted">
              <bdi>{other.name}</bdi>{' '}
              {!other.here
                ? 'is away.'
                : other.ready
                  ? 'has used their board.'
                  : 'is still building.'}
            </p>
          )}
        </div>
      )}

      <BuilderSquares
        n={n}
        cells={work.cells}
        picked={mine.picked}
        pulse={mine.pulse}
        onTap={mine.tap}
        onSwap={mine.swap}
        onPutBack={mine.putBack}
      />

      <div className={'talk' + (problem ? ' refused' : '')}>
        <p role="status" className="said">
          <span aria-hidden="true">{mine.said.shown}</span>
          <span className="sr">{mine.said.spoken}</span>
        </p>
        <p role="alert" className="problem">
          {problem}
        </p>
      </div>

      {/* On a phone this is a bar fixed to the bottom, with the time left, so both stay in reach while choosing. */}
      <div className="dock">
        {seconds !== null && (
          <span className={seconds <= 10 ? 'dock-time low' : 'dock-time'} aria-hidden="true">
            <b>{clockText(seconds)}</b> left
          </span>
        )}
        <button
          ref={useButton}
          type="button"
          className="button primary use"
          disabled={!full}
          onClick={() => use()}
        >
          {props.useLabel ?? 'Use this board'}
        </button>
      </div>

      <div className="kit">
        <button type="button" className="button" disabled={jumblesLeft <= 0} onClick={jumble}>
          Jumble <small>{jumblesLeft} left</small>
        </button>
        <button type="button" className="button" disabled={!mine.canUndo} onClick={mine.undo}>
          Undo
        </button>
        <button
          type="button"
          className="button"
          disabled={work.empty && work.cells.every((value) => value === 0)}
          onClick={mine.clear}
        >
          Start empty
        </button>
        <button type="button" className="button" disabled={!work.empty || full} onClick={mine.rest}>
          Fill the rest
        </button>
      </div>

      <PatternPicker n={n} current={work.cells} onPick={pattern} />
      <p className="number" aria-live="off">
        {rank === null ? (
          'The board has a number once every square is filled.'
        ) : (
          <>
            Board no. <Digits value={rank.toString()} /> of{' '}
            <Digits value={boardCount(n).toString()} />
          </>
        )}
      </p>
    </section>
  );
}
