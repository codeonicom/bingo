// What can be done when a game is over: play again, challenge a friend after a computer game, or go back to the start.
// When the other player has gone, a rematch cannot happen, so it says so and offers a new game or the link again.
import type { ReactNode } from 'react';
import { otherSeat } from '../shared/game';
import type { RoomState } from '../shared/messages';
import { CopyLink, roomLink } from './CopyLink';

/** Only a game against the computer can be turned into a game against a friend. */
export type Challenge = { start: () => void; starting: boolean; problem: string };

interface ResultActionsProps {
  state: RoomState;
  onRematch: () => void;
  onLeave: () => void;
  challenge?: Challenge;
  /** More buttons for the group. */
  extra?: ReactNode;
}

export function ResultActions({ state, onRematch, onLeave, challenge, extra }: ResultActionsProps) {
  const me = state.players[state.you]!;
  const them = state.players[otherSeat(state.you)];
  const theirName = <bdi>{them?.name ?? 'The other player'}</bdi>;
  const gone = !challenge && !!them && !them.connected;
  const asked = !challenge && !gone && !!them?.wantsRematch && !me.wantsRematch;
  const waiting = !gone && me.wantsRematch;
  const busy = waiting || !!challenge?.starting;
  return (
    <>
      <p className="rematch" role="status">
        {gone ? (
          <>{theirName} has left. They can still come back with the same link.</>
        ) : waiting ? (
          <>Waiting for {theirName}…</>
        ) : (
          asked && <>{theirName} wants to play again.</>
        )}
      </p>
      <div className="actions">
        {gone ? (
          <>
            <button className="button primary" onClick={onLeave}>
              New game
            </button>
            <CopyLink link={roomLink(state.code)} />
          </>
        ) : (
          // aria-disabled, not disabled: the button keeps the focus while it waits.
          <button
            className={'button' + (waiting ? '' : ' primary')}
            onClick={() => !busy && onRematch()}
            aria-disabled={busy}
          >
            {asked ? <>Play again with {theirName}</> : 'Play again'}
          </button>
        )}
        {challenge && (
          <button className="button" onClick={challenge.start} disabled={challenge.starting}>
            {challenge.starting ? 'Starting…' : 'Challenge a friend'}
          </button>
        )}
        {extra}
        {!gone && (
          <button className="link-button" onClick={onLeave}>
            Back to the start
          </button>
        )}
      </div>
      {challenge?.problem && (
        <p className="problem" role="alert">
          {challenge.problem}
        </p>
      )}
    </>
  );
}
