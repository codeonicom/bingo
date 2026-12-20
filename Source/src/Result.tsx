// How a game ends, and the two boards after it.
//
// A win has your pen cross out the letters one by one and fireworks drawn in the look's own marks.
// A loss has their pen take the word, yours drop and roll to a stop, and, when one more number
// would have finished the word for you, that number circled on your board. A draw shows the number
// that finished the word for both of you, with both marks on it. A game that ended on the clock,
// by giving up or by being called off gets today's plain words, with nothing circled.
import type { CSSProperties, ReactNode } from 'react';
import { otherSeat } from '../shared/game';
import { oneAway } from '../shared/rules';
import type { RoomState } from '../shared/messages';
import { abandonLine } from './abandon';
import { Board, type Call } from './Board';
import { Calls } from './Calls';
import { Bubble } from './Reactions';
import type { ReactionEvent } from './signals';
import { useDrawing } from './themes';
import { Word } from './Word';

/** Only a game against the computer can be turned into a game against a friend. */
export type Challenge = { start: () => void; starting: boolean; problem: string };

/** Where each firework goes: left and top in percent of the heading, its size in pixels and when it starts, in seconds. */
const FIREWORKS = [
  [7, 0, 140, 0],
  [91, -4, 150, 0.16],
  [30, -12, 104, 0.34],
  [68, -14, 116, 0.48],
  [3, 47, 96, 0.6],
  [97, 49, 104, 0.72],
] as const;

/** `bubble` is the reaction to show, with its sender's name, near the heading: the players' panels, where it usually goes, are not on screen. `extra` is more buttons for the group of buttons. */
export function Result({
  state,
  calls,
  onRematch,
  challenge,
  bubble,
  extra,
}: {
  state: RoomState;
  calls: readonly Call[];
  onRematch: () => void;
  challenge?: Challenge;
  bubble?: ReactionEvent | null;
  extra?: ReactNode;
}) {
  const look = useDrawing();
  const result = state.result!;
  const me = state.players[state.you]!;
  const them = state.players[otherSeat(state.you)];
  const theirName = <bdi>{them?.name ?? 'The other player'}</bdi>;
  const won = result.winner === state.you;
  const draw = result.reason === 'draw';
  // The word was really crossed out only when the game ended on lines.
  const onLines = result.reason === 'win' || draw;
  const last = state.called[state.called.length - 1];
  const needed =
    result.reason === 'win' && !won ? oneAway(state.board!, state.called, state.n)[0] : undefined;

  const headline =
    result.reason === 'abandoned'
      ? 'Game called off.'
      : result.winner === null
        ? 'A draw.'
        : won
          ? 'You won!'
          : 'You lost.';
  const loser = won ? theirName : 'You';
  const detail = draw ? (
    'You both crossed out the word on the same number.'
  ) : result.reason === 'abandoned' ? (
    <>
      It was called off before it was played out, so it does not count as a game.{' '}
      {abandonLine(state)}
    </>
  ) : result.reason === 'resign' ? (
    <>{loser} gave up.</>
  ) : result.reason === 'forfeit' ? (
    <>{loser} ran out of time twice.</>
  ) : (
    <>
      {won ? 'You' : theirName} crossed out {state.word} first.
    </>
  );

  const word = (theirs: boolean) => (
    <Word
      word={state.word}
      crossed={state.word.length}
      theirs={theirs}
      from={0}
      delay={0.1}
      step={0.11}
    />
  );
  const size = { '--len': state.word.length } as CSSProperties;

  return (
    <>
      <div className={'result' + (won ? ' won' : '')} style={size}>
        {won &&
          FIREWORKS.map(([left, top, burst, delay], index) => (
            <svg
              key={index}
              className="burst"
              viewBox="-100 -100 200 200"
              style={
                {
                  left: left + '%',
                  top: top + '%',
                  '--size': burst + 'px',
                  '--b': delay + 's',
                } as CSSProperties
              }
              aria-hidden="true"
            >
              {look.burst(index % 2 === 0, index)}
            </svg>
          ))}
        {draw ? (
          <div className="same-row" aria-hidden="true">
            <span className="from-left">{word(false)}</span>
            <div className="sheet same">
              <svg className="marks" viewBox="0 0 100 100">
                {look.grid(1)}
                <g className="pen mine drawn">
                  {look.mark(true, 50 - (look.apart ?? 0), 50, last)}
                </g>
                <g className="pen theirs drawn">
                  {look.mark(false, 50 + (look.apart ?? 0), 50, last)}
                </g>
                <text className="deciding" x="50" y="50">
                  {last}
                </text>
              </svg>
            </div>
            <span className="from-right">{word(true)}</span>
          </div>
        ) : (
          onLines && (
            <div className="big" aria-hidden="true">
              {word(!won)}
            </div>
          )
        )}
        <div className="headline">
          <h2>{headline}</h2>
          {bubble && (
            <Bubble
              key={bubble.id}
              event={bubble}
              name={bubble.from === state.you ? 'You' : theirName}
            />
          )}
        </div>
        <p>
          {detail}
          {needed !== undefined && (
            <>
              {' '}
              <b>{needed}</b> was all you needed.
            </>
          )}
        </p>
        {onLines && !won && !draw && (
          <div className="rolls" aria-hidden="true">
            <div>
              <svg viewBox="0 0 1 1">{look.tool(true)}</svg>
            </div>
          </div>
        )}
        <div className="actions">
          <button
            className="button primary"
            onClick={onRematch}
            disabled={me.wantsRematch || challenge?.starting}
          >
            {me.wantsRematch ? <>Waiting for {theirName}…</> : 'Play again'}
          </button>
          {challenge && (
            <button className="button" onClick={challenge.start} disabled={challenge.starting}>
              {challenge.starting ? 'Starting…' : 'Challenge a friend'}
            </button>
          )}
          {extra}
          {them?.wantsRematch && !me.wantsRematch && (
            <span className="muted">{theirName} wants to play again.</span>
          )}
        </div>
        {challenge?.problem && (
          <p className="problem" role="alert">
            {challenge.problem}
          </p>
        )}
      </div>

      <div className="sheet">
        <Calls calls={calls} theirName={them?.name ?? 'the other player'} />
        <div className="boards fit" style={{ '--n': state.n } as CSSProperties}>
          <figure>
            <figcaption>Your board</figcaption>
            <Board
              n={state.n}
              board={state.board!}
              calls={calls}
              ring={needed}
              both={draw ? last : undefined}
            />
          </figure>
          {state.opponentBoard && (
            <figure>
              <figcaption>{them ? <bdi>{them.name}</bdi> : 'Their'}'s board</figcaption>
              <Board
                n={state.n}
                board={state.opponentBoard}
                calls={calls}
                both={draw ? last : undefined}
                theirs
              />
            </figure>
          )}
        </div>
      </div>
    </>
  );
}
