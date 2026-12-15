// The room: everything from waiting for the other player to the result.
//
// The room on the server decides what is happening and sends the whole state
// after every change (see shared/messages.ts). This screen only draws that
// state and sends the player's actions.
import { type FormEvent, useEffect, useState } from 'react';
import type { RoomState } from '../shared/messages';
import { Board } from './Board';
import { myName, rememberName } from './me';
import { PlaceBoard } from './PlaceBoard';
import { type Connection, useRoom } from './useRoom';

export function RoomScreen({ code, onLeave }: { code: string; onLeave: () => void }) {
  const [name, setName] = useState(myName);
  // Someone who opened a shared link has not been asked for a name yet.
  if (!name) return <AskName onDone={setName} />;
  return <Connected code={code} name={name} onLeave={onLeave} />;
}

function AskName({ onDone }: { onDone: (name: string) => void }) {
  const [typed, setTyped] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const name = typed.trim() || 'Guest';
    rememberName(name);
    onDone(name);
  }
  return (
    <form className="card narrow" onSubmit={submit}>
      <h2>You have been invited to a game</h2>
      <label className="field">
        <span>Your name</span>
        <input value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={20} placeholder="Shown to the other player" autoFocus />
      </label>
      <button className="button primary">Join the game</button>
    </form>
  );
}

const CONNECTION_PROBLEMS: Partial<Record<Connection, string>> = {
  full: 'This game already has two players.',
  replaced: 'This game is open in another tab or window. Carry on there.',
  gone: 'There is no game with this code. It may have ended.'
};

function Connected({ code, name, onLeave }: { code: string; name: string; onLeave: () => void }) {
  const { state, connection, problem, clockAhead, send } = useRoom(code, name);

  const stopped = CONNECTION_PROBLEMS[connection];
  if (stopped) {
    return (
      <div className="card narrow">
        <h2>{stopped}</h2>
        <button className="button" onClick={onLeave}>
          Back to the start
        </button>
      </div>
    );
  }
  if (!state) return <p className="status">Connecting…</p>;

  const me = state.players[state.you]!;
  const them = state.players[state.you === 0 ? 1 : 0];

  return (
    <div className="room">
      {connection === 'lost' && (
        <p className="banner" role="status">
          Connection lost. Trying again…
        </p>
      )}

      <div className="scores">
        <Score word={state.word} name={me.name + ' (you)'} score={me.score} active={state.turn === state.you} />
        {them ? (
          <Score word={state.word} name={them.name + (them.connected ? '' : ' (away)')} score={them.score} active={state.turn !== null && state.turn !== state.you} theirs />
        ) : (
          <div className="score empty">Waiting for a second player</div>
        )}
      </div>

      {state.phase === 'waiting' && <Invite code={code} />}

      {(state.phase === 'waiting' || state.phase === 'placing') && state.fill === 'manual' && !state.board && (
        <PlaceBoard n={state.n} onDone={(board) => send({ type: 'place', board })} />
      )}
      {state.phase === 'placing' && state.board && <p className="status">Your board is set. Waiting for {them?.name ?? 'the other player'} to place theirs…</p>}

      {state.phase === 'playing' && state.board && (
        <>
          <Turn state={state} clockAhead={clockAhead} theirName={them?.name ?? 'the other player'} />
          <Board n={state.n} board={state.board} called={state.called} onCall={state.turn === state.you ? (number) => send({ type: 'call', number }) : undefined} />
        </>
      )}

      {state.phase === 'finished' && state.board && (
        <>
          <Result state={state} onRematch={() => send({ type: 'rematch' })} />
          <div className="boards">
            <figure>
              <figcaption>Your board</figcaption>
              <Board n={state.n} board={state.board} called={state.called} />
            </figure>
            {state.opponentBoard && (
              <figure>
                <figcaption>{them?.name ?? 'Their'}'s board</figcaption>
                <Board n={state.n} board={state.opponentBoard} called={state.called} theirs />
              </figure>
            )}
          </div>
        </>
      )}

      {/* A board filled for you is worth seeing while you wait. */}
      {state.phase === 'waiting' && state.board && <Board n={state.n} board={state.board} called={[]} />}

      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** A player's name and the word, with one letter crossed out for each line they have. */
function Score({ word, name, score, active, theirs }: { word: string; name: string; score: number; active: boolean; theirs?: boolean }) {
  return (
    <div className={'score' + (active ? ' active' : '') + (theirs ? ' theirs' : '')}>
      <span className="who">{name}</span>
      <span className="word" aria-label={Math.min(score, word.length) + ' of ' + word.length + ' lines'}>
        {[...word].map((letter, index) => (
          <span key={index} className={index < score ? 'crossed' : ''} aria-hidden="true">
            {letter}
          </span>
        ))}
      </span>
    </div>
  );
}

function Invite({ code }: { code: string }) {
  const link = location.origin + '/r/' + code;
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="card invite">
      <h2>Send this link to a friend</h2>
      <p className="link">{link}</p>
      <div className="actions">
        <button className="button primary" onClick={copy}>
          {copied ? 'Copied' : 'Copy the link'}
        </button>
        <span className="muted">
          or give them the code <strong className="code">{code}</strong>
        </span>
      </div>
      <p className="muted">The game starts as soon as they join.</p>
    </div>
  );
}

/** Whose turn it is and how long is left, counted down by this device from the room's deadline. */
function Turn({ state, clockAhead, theirName }: { state: RoomState; clockAhead: number; theirName: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);

  const mine = state.turn === state.you;
  const seconds = state.deadline === null ? 0 : Math.max(0, Math.ceil((state.deadline - (now + clockAhead)) / 1000));
  const last = state.called[state.called.length - 1];

  return (
    <div className={'turn' + (mine ? ' mine' : '')} role="status">
      <span>
        <strong>{mine ? 'Your turn.' : theirName + "'s turn."}</strong> {last ? (mine ? theirName + ' called ' : 'You called ') + last + '.' : mine ? 'Call a number.' : ''}
      </span>
      <span className={'clock' + (seconds <= 5 ? ' low' : '')} aria-label={seconds + ' seconds left'}>
        {seconds}s
      </span>
    </div>
  );
}

function Result({ state, onRematch }: { state: RoomState; onRematch: () => void }) {
  const result = state.result!;
  const me = state.players[state.you]!;
  const them = state.players[state.you === 0 ? 1 : 0];
  const theirName = them?.name ?? 'The other player';

  const headline = result.winner === null ? 'A draw.' : result.winner === state.you ? 'You won!' : 'You lost.';
  const detail =
    result.reason === 'draw'
      ? 'You both crossed out the word on the same number.'
      : result.reason === 'forfeit'
        ? (result.winner === state.you ? theirName : 'You') + ' ran out of time three turns in a row.'
        : (result.winner === state.you ? 'You' : theirName) + ' crossed out ' + state.word + ' first.';

  return (
    <div className="card result">
      <h2>{headline}</h2>
      <p>{detail}</p>
      <div className="actions">
        <button className="button primary" onClick={onRematch} disabled={me.wantsRematch}>
          {me.wantsRematch ? 'Waiting for ' + theirName + '…' : 'Play again'}
        </button>
        {them?.wantsRematch && !me.wantsRematch && <span className="muted">{theirName} wants to play again.</span>}
      </div>
    </div>
  );
}
