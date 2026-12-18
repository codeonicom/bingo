// The two players at the top of the room: each one's name and the word, with a letter crossed out for each line they
// have. Also what each player has just said (their reaction bubble), since the scores are where it is drawn.
import type { CSSProperties, ReactNode } from 'react';
import { otherSeat } from '../shared/game';
import type { RoomState } from '../shared/messages';
import { playerLabel } from './labels';
import { Bubble } from './Reactions';
import type { ReactionEvent } from './signals';
import { RestingPen } from './Tool';
import { Word } from './Word';

/** What each player has just said, if anything. */
export type Bubbles = { mine: ReactionEvent | null; theirs: ReactionEvent | null };

/** The later of the two, for a place with room for one. */
export const newest = ({ mine, theirs }: Bubbles): ReactionEvent | null =>
  mine && theirs ? (mine.id > theirs.id ? mine : theirs) : (mine ?? theirs);

interface ScoresProps {
  state: RoomState;
  /** What the scores were before the call that was just made. */
  before?: readonly [number, number];
  bubbles: Bubbles;
}

/** The two players, each with the word and a letter crossed out for each line they have. `before` is what the scores were before the call that was just made. */
export function Scores({ state, before, bubbles }: ScoresProps) {
  const me = state.players[state.you]!;
  const them = state.players[otherSeat(state.you)];
  const live = state.phase === 'playing' && !state.pause && state.turn !== null;
  return (
    <div className="scores" style={{ '--len': state.word.length } as CSSProperties}>
      <Score
        word={state.word}
        name={
          <>
            <bdi>{playerLabel(me)}</bdi> (you)
          </>
        }
        score={me.score}
        from={before?.[0]}
        active={live && state.turn === state.you}
        bubble={bubbles.mine}
      />
      {them ? (
        <Score
          word={state.word}
          name={
            <>
              <bdi>{playerLabel(them)}</bdi>
              {them.connected ? '' : ' (away)'}
            </>
          }
          score={them.score}
          from={before?.[1]}
          active={live && state.turn !== state.you}
          bubble={bubbles.theirs}
          theirs
        />
      ) : (
        <div className="score empty">Waiting for a second player</div>
      )}
    </div>
  );
}

interface ScoreProps {
  word: string;
  name: ReactNode;
  score: number;
  from?: number;
  active: boolean;
  bubble: ReactionEvent | null;
  theirs?: boolean;
}

/** A player's name and the word, with one letter crossed out for each line they have, and their pen, which lifts when it is their turn. */
function Score({ word, name, score, from, active, bubble, theirs }: ScoreProps) {
  return (
    <div
      className={'score' + (active ? ' active' : '') + (theirs ? ' theirs' : '')}
      data-who={theirs ? 'them' : 'me'}
    >
      <RestingPen mine={!theirs} />
      <span className="who">{name}</span>
      {bubble && <Bubble key={bubble.id} event={bubble} />}
      <Word
        word={word}
        crossed={score}
        theirs={theirs}
        from={from !== undefined && score > from ? from : undefined}
        delay={0.95}
        label={Math.min(score, word.length) + ' of ' + word.length + ' lines'}
      />
    </div>
  );
}
