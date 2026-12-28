// The sentences on a finished game that are worked out from the state: why it was called off, and the score.
import type { ReactNode } from 'react';
import { FIRST_MOVE_SECONDS, otherSeat } from '../shared/game';
import type { RoomState } from '../shared/messages';
import { abandonLine } from './abandon';

/** Why the game was called off, then what that means for this player's history. */
export function calledOffSaid(state: RoomState) {
  const charged = state.result?.by === state.you && state.players[state.you]?.account != null;
  return `${calledOffWhy(state.calledOff)} ${charged ? abandonLine(state) : 'It does not count.'}`;
}

function calledOffWhy(calledOff: RoomState['calledOff']): string {
  if (calledOff === 'clock')
    return `The first move did not come within ${FIRST_MOVE_SECONDS} seconds, so the game was called off.`;
  if (calledOff === 'player') return 'It was called off before it got going.';
  if (calledOff === 'cleared') return 'It was left for a day, so it was called off.';
  return 'It was called off before it was played out.';
}

/** "Hana won 5 to 0, on your 17." for a game that ended on lines, else null. Lines past the word are not counted. */
export function scoreSaid(
  state: Pick<
    RoomState,
    'result' | 'you' | 'players' | 'called' | 'calledBy' | 'word' | 'lastByClock'
  >
): ReactNode {
  const { result, you, players, called, calledBy, word, lastByClock } = state;
  if (result?.reason !== 'win' && result?.reason !== 'draw') return null;
  const lines = (seat: 0 | 1) => Math.min(players[seat]?.score ?? 0, word.length);
  const them = otherSeat(you);
  const theirName = <bdi>{players[them]?.name ?? 'The other player'}</bdi>;
  const last = called[called.length - 1];
  const mine = calledBy[called.length - 1] === you;
  const on = lastByClock ? (
    <>
      on {last}, called when {mine ? 'your' : <>{theirName}'s</>} time ran out
    </>
  ) : (
    <>
      on {mine ? 'your' : <>{theirName}'s</>} {last}
    </>
  );
  if (result.reason === 'draw')
    return (
      <>
        {lines(you)} lines each, {on}.
      </>
    );
  const won = result.winner === you;
  return (
    <>
      {won ? 'You' : theirName} won {lines(won ? you : them)} to {lines(won ? them : you)}, {on}.
    </>
  );
}
