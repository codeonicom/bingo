// The turn bar above the board: whose turn it is and how long is left, and while the game is paused, who paused it.
//
// The clock is counted down by this device from the room's deadline. The bar says what is at stake (a first move that
// does not come calls the game off; a second missed turn loses) and, while the game is paused, what each player can do.
// It is not a status: the clock ticks every second, and what a screen reader hears is said in the hidden status at
// the top of the room. After the reminder it says "Still your turn."
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FIRST_MOVE_SECONDS, onFirstMoveClock, PAUSE_SECONDS, TURN_SECONDS } from '../shared/game';
import type { ClientMessage, RoomState } from '../shared/messages';
import { clockText } from './labels';
import { nudgeButton, type NudgeEvent } from './signals';

/**
 * What the bar says under "Your turn." `missed` is how many turns the player has lost to the clock this round; `last` is
 * the latest number called, if any, `byClock` says the clock called it because the other player ran out of time, and
 * `missedNumber` is the number the clock called for this player on their last turn, when that is how it went.
 */
export function yourTurnSaid(input: {
  name: ReactNode;
  firstMove: boolean;
  missed: number;
  nudged: boolean;
  last: number | undefined;
  byClock?: boolean;
  missedNumber?: number | null;
}): ReactNode {
  const { name, firstMove, missed, nudged, last, byClock, missedNumber } = input;
  // What is at stake is never hidden by a nudge.
  if (firstMove) return 'Make your first move, or the game is called off.';
  if (nudged) {
    return missed > 0 ? (
      <>{name} is waiting. Miss one more and you lose.</>
    ) : (
      <>{name} is waiting for you.</>
    );
  }
  const called = !last ? null : byClock ? (
    <>
      {name} ran out of time, so {last} was called.
    </>
  ) : (
    <>
      {name} called {last}.
    </>
  );
  if (missed > 0) {
    return (
      <>
        {!!missedNumber && `You missed a turn, so ${missedNumber} was called for you. `}
        {called} Miss one more and you lose.
      </>
    );
  }
  return called ?? 'Call a number.';
}

/** The words on the left of the bar: who paused, or whose turn it is and what they are asked or told. */
export function turnWords(input: {
  state: RoomState;
  name: ReactNode;
  mine: boolean;
  firstMove: boolean;
  reminded: boolean;
  nudged: boolean;
  last: number | undefined;
}): ReactNode {
  const { state, name, mine, firstMove, reminded, nudged, last } = input;
  const dots = (
    <span className="dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
  if (state.pause) {
    return (
      <strong className="head small">
        {state.pause.by === state.you ? 'You' : name} paused the game.
      </strong>
    );
  }
  if (mine) {
    return (
      <>
        <strong className="head">{reminded ? 'Still your turn.' : 'Your turn.'}</strong>{' '}
        <span className="said">
          {yourTurnSaid({
            name,
            firstMove,
            missed: state.players[state.you]!.missed ?? 0,
            nudged,
            last,
            byClock: state.lastByClock,
            missedNumber: state.missedNumber,
          })}
        </span>
      </>
    );
  }
  if (firstMove) {
    return (
      <strong className="head">
        {name}
        <span>'s first move.</span>
        {dots}
      </strong>
    );
  }
  return (
    <>
      <strong className="head">
        {name}
        <span>'s turn.</span>
        {dots}
      </strong>{' '}
      <span className="said">
        {!last
          ? ''
          : state.lastByClock
            ? `You ran out of time, so ${last} was called for you.`
            : `You called ${last}.`}
      </span>
    </>
  );
}

interface TurnProps {
  state: RoomState;
  /** How far the room's clock is ahead of this device's, in milliseconds. */
  clockAhead: number;
  theirName: string;
  /** A game against the computer: no first-move clock and no nudge. */
  solo: boolean;
  /** "Still your turn." has been said. */
  reminded: boolean;
  /** The other player has nudged this turn. */
  nudged: boolean;
  /** My latest nudge. */
  sent: NudgeEvent | null;
  send: (message: ClientMessage) => void;
}

/** The turn bar: whose turn it is, the clock, the nudge button and, in a pause, Resume or Give more time. */
export function Turn({
  state,
  clockAhead,
  theirName,
  solo,
  reminded,
  nudged,
  sent,
  send,
}: TurnProps) {
  // This function is long because the clock, the focus and the buttons all read the same values.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);

  const mine = state.turn === state.you;
  const seconds =
    state.deadline === null
      ? 0
      : Math.max(0, Math.ceil((state.deadline - (now + clockAhead)) / 1000));
  const last: number | undefined = state.called[state.called.length - 1];
  // A first move on the 15-second clock: if it does not come, the game is called off. With no limit there is none.
  const firstMove = onFirstMoveClock({
    turn: state.turn,
    calledBy: state.calledBy,
    turnSeconds: state.turnSeconds,
    solo,
  });
  const name = <bdi>{theirName}</bdi>;
  // What the bar offers while they take their time. Its place is kept all game, so neither the bar nor the clock moves when it comes.
  const nudging = solo ? 'none' : nudgeButton(state, now + clockAhead, sent);

  // Focus goes with the buttons: to Resume when the pause starts, and back to the bar when it ends and Resume goes away.
  const bar = useRef<HTMLDivElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  // Play has started: the bar is brought into view, and takes the focus when the button that had it has gone.
  useEffect(() => {
    const turn = bar.current!;
    if (turn.getBoundingClientRect().top < 0) turn.closest('.room')?.scrollIntoView();
    if (!document.activeElement || document.activeElement === document.body)
      turn.focus({ preventScroll: true });
  }, []);
  const paused = !!state.pause;
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (paused === wasPaused.current) return;
    wasPaused.current = paused;
    const focused = document.activeElement;
    const lost = !focused || focused === document.body || (focused as HTMLButtonElement).disabled;
    if (paused && state.pause!.by === state.you) action.current?.focus({ preventScroll: true });
    else if (!paused && lost) bar.current?.focus({ preventScroll: true });
  }, [paused, state.pause, state.you]);

  // The bar along the bottom edge is the time left of the time given, redrawn with the clock.
  const given =
    (state.pause
      ? PAUSE_SECONDS
      : firstMove
        ? FIRST_MOVE_SECONDS
        : state.turnSeconds || TURN_SECONDS) * 1000;
  const left =
    state.deadline === null
      ? 0
      : Math.min(1, Math.max(0, (state.deadline - (now + clockAhead)) / given));

  return (
    <div
      className={'turn' + (state.pause ? '' : mine ? ' mine' : ' theirs')}
      ref={bar}
      tabIndex={-1}
    >
      <span className="words">
        {turnWords({ state, name, mine, firstMove, reminded, nudged, last })}
      </span>
      <span className="side">
        {/* With no limit there is no clock: the words stand where it was, and nothing shrinks or flashes. */}
        {state.deadline === null ? (
          <span className="clock none">No limit</span>
        ) : (
          <span
            className={'clock' + (!state.pause && seconds <= 5 ? ' low' : '')}
            aria-label={seconds + ' seconds left'}
          >
            {clockText(seconds)}
          </span>
        )}
        {!state.pause && !solo && (
          <span className="slot">
            {/* One button in both states, so it keeps its focus. */}
            {(nudging === 'ready' || nudging === 'rest') && (
              <button
                className="button"
                aria-disabled={nudging === 'rest'}
                onClick={() => nudging === 'ready' && send({ type: 'nudge' })}
              >
                {nudging === 'ready' ? 'Nudge' : 'Nudged'}
              </button>
            )}
            {nudging === 'away' && <span>{name} is away</span>}
          </span>
        )}
        {state.pause && (
          <span className="actions">
            {state.pause.by === state.you ? (
              <button
                className="button primary"
                ref={action}
                onClick={() => send({ type: 'resume' })}
              >
                Resume
              </button>
            ) : (
              <button className="button" ref={action} onClick={() => send({ type: 'more-time' })}>
                Give more time
              </button>
            )}
          </span>
        )}
      </span>
      {state.deadline !== null && (
        <i className="left" style={{ transform: 'scaleX(' + left + ')' }} />
      )}
    </div>
  );
}
