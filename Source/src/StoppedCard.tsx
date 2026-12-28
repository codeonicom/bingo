// A game that cannot be played from here: full, gone, open somewhere else, or a link with a code no game can have.
import { CODE_LENGTH } from '../shared/game';

export type Stopped = 'full' | 'replaced' | 'gone' | 'nocode';

const PROBLEMS: Record<Stopped, { said: string; help?: string }> = {
  full: {
    said: 'This game already has two players.',
    help: 'Start one of your own and send the link to a friend.',
  },
  replaced: { said: 'This game is open in another tab or window. Carry on there.' },
  gone: {
    said: 'There is no game with this code. It may have ended.',
    help: 'Check the code with your friend, or start a game of your own.',
  },
  nocode: {
    said: 'There is no game with this code.',
    help: `Check the link, or ask for the ${CODE_LENGTH}-character code.`,
  },
};

export function StoppedCard({ why, onLeave }: { why: Stopped; onLeave: () => void }) {
  const { said, help } = PROBLEMS[why];
  return (
    <div className="card narrow">
      <h1 className="hidden">Bingo game</h1>
      <h2>{said}</h2>
      {help && <p>{help}</p>}
      <button className={'button' + (help ? ' primary' : '')} onClick={onLeave}>
        {help ? 'Start your own game' : 'Back to the start'}
      </button>
    </div>
  );
}
