// A Build room, after the player has used their board: the board is theirs and cannot change. It says what the room
// is waiting for, with the setup clock while it runs.
import type { RoomState } from '../shared/messages';
import { SETUP_SECONDS } from '../shared/builder';
import { Board } from './Board';
import { clockText } from './labels';
import { useCountdown } from './useCountdown';

export function BoardSet({ state, clockAhead }: { state: RoomState; clockAhead: number }) {
  const them = state.players[state.you === 0 ? 1 : 0];
  const seconds = useCountdown(state.phase === 'placing' ? state.deadline : null, clockAhead);
  const waiting = state.phase === 'waiting' || !them;
  return (
    <section className="place boardset" aria-labelledby="set-heading">
      <h2 id="set-heading">This is your board</h2>
      <div className="sheet">
        <Board n={state.n} board={state.board!} calls={[]} />
      </div>
      <p className="status" role="status">
        {waiting ? (
          'Your board is ready. The game starts when your friend has joined and used theirs.'
        ) : (
          <>
            Waiting for <bdi>{them.name}</bdi> to use their board.
            {!them.connected && ' They are away right now.'}
          </>
        )}
      </p>
      {seconds !== null && (
        <p className="status" role="timer">
          <b>{clockText(seconds)}</b> left. When time runs out their board on screen is played.
        </p>
      )}
      {waiting && state.turnSeconds !== 0 && (
        <p className="muted status">
          Your friend gets {SETUP_SECONDS} seconds to use theirs once they join.
        </p>
      )}
    </section>
  );
}
