// The room: everything from waiting for the other player to the result.
//
// The room on the server decides what is happening and sends the whole state
// after every change (see shared/messages.ts). This screen only draws that
// state and sends the player's actions.
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { NAME_MAX_LENGTH, type Seat } from '../shared/game';
import type { ClientMessage, RoomState } from '../shared/messages';
import { Board, type Call } from './Board';
import { Fireworks } from './Fireworks';
import { accountsAddress, fullAccount, noticeKind } from './account';
import { useAttention } from './attention';
import { clockText, playerLabel } from './labels';
import { myName, rememberName } from './me';
import { PlaceBoard } from './PlaceBoard';
import { setSoundOn, soundOn } from './sound';
import { startRoom } from './startRoom';
import { type Connection, useRoom } from './useRoom';
import { useSoloRoom } from './useSoloRoom';
import { useAccount } from './WhoAmI';
import { Word } from './Word';

/** `startedAs` is the name the player used in the computer game that made this room: they made it, so they are not asked again. */
export function RoomScreen({ code, startedAs, onLeave }: { code: string; startedAs?: string; onLeave: () => void }) {
  const [name, setName] = useState(() => myName() || startedAs || '');
  const { known, looked } = useAccount();
  // The name a game was joined under stays for this screen: a later change in what we know about the
  // account must not restart the connection or swap the live game for the name question.
  const joinedAs = useRef<string | null>(null);
  if (joinedAs.current === null) {
    // A signed-in player already has a name, and changes it on their account page.
    if (!looked) return <p className="status">Connecting…</p>;
    const account = fullAccount(known);
    // Someone who opened a shared link has not been asked for a name yet.
    if (!account && !name) return <AskName onDone={setName} />;
    joinedAs.current = account ? account.name : name;
  }
  return <Online code={code} name={joinedAs.current} onLeave={onLeave} />;
}

/** A game against the computer. It needs no room on the server. */
export function SoloScreen({ onLeave, onOpen }: { onLeave: () => void; onOpen: (code: string, startedAs: string) => void }) {
  // Never waits on the CodeOni Passport: a name already known may be used, the stored name otherwise.
  const { known } = useAccount();
  return <Solo name={fullAccount(known)?.name ?? (myName() || 'Player')} onLeave={onLeave} onOpen={onOpen} />;
}

function Solo({ name, onLeave, onOpen }: { name: string; onLeave: () => void; onOpen: (code: string, startedAs: string) => void }) {
  const room = useSoloRoom(name);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState('');
  async function start() {
    setStarting(true);
    setProblem('');
    try {
      onOpen(await startRoom({ fill: 'random', starts: 'random' }), name);
    } catch (error) {
      setProblem((error as Error).message);
      setStarting(false);
    }
  }
  return <Room room={room} code="" onLeave={onLeave} challenge={{ start, starting, problem }} />;
}

function Online({ code, name, onLeave }: { code: string; name: string; onLeave: () => void }) {
  const room = useRoom(code, name);
  return <Room room={room} code={code} onLeave={onLeave} />;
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
        <input value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={NAME_MAX_LENGTH} placeholder="Shown to the other player" autoFocus />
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

/** Only a game against the computer can be turned into a game against a friend. */
type Challenge = { start: () => void; starting: boolean; problem: string };

function Room({ room, code, onLeave, challenge }: { room: ReturnType<typeof useRoom>; code: string; onLeave: () => void; challenge?: Challenge }) {
  const { state, connection, problem, clockAhead, send, banned, recordingExpected } = room;
  // No turn sound against the computer: it answers in a second, so it would chirp all game.
  const attention = useAttention(state, clockAhead, { turnSound: !challenge, solo: !!challenge, connection });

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
  const theirName = them?.name ?? 'the other player';
  const notice = noticeKind({ expected: recordingExpected, seatAccount: state.players[state.you]!.account, banned }, accountsAddress(location.hostname));
  const calls: Call[] = state.called.map((number, order) => ({ number, mine: state.calledBy[order] === state.you }));
  const lastCall = calls[calls.length - 1];

  return (
    <div className="room">
      <p className="hidden" role="status">
        {attention.said}
      </p>
      {connection === 'lost' && (
        <p className="banner" role="status">
          Connection lost. Trying again…
        </p>
      )}

      <div className="scores">
        <Score word={state.word} name={
            <>
              <bdi>{playerLabel(me)}</bdi> (you)
            </>
          } score={me.score} active={state.turn === state.you} />
        {them ? (
          <Score word={state.word} name={
              <>
                <bdi>{playerLabel(them)}</bdi>
                {them.connected ? '' : ' (away)'}
              </>
            } score={them.score} active={state.turn !== null && state.turn !== state.you} theirs />
        ) : (
          <div className="score empty">Waiting for a second player</div>
        )}
      </div>

      {notice !== 'none' && (
        <p className="notice" role="status">
          {notice === 'banned'
            ? 'This account cannot be used, so this game is not being recorded. The game itself works.'
            : 'This game will not be saved to your history because your account could not be reached. The game itself works.'}
        </p>
      )}

      {state.phase === 'waiting' && <Invite code={code} />}

      {(state.phase === 'waiting' || state.phase === 'placing') && state.fill === 'manual' && !state.board && (
        <PlaceBoard n={state.n} onDone={(board) => send({ type: 'place', board })} />
      )}
      {state.phase === 'placing' && state.board && <p className="status">Your board is set. Waiting for {them ? <bdi>{them.name}</bdi> : 'the other player'} to place theirs…</p>}

      {state.phase === 'playing' && state.board && (
        <>
          <Turn state={state} clockAhead={clockAhead} theirName={theirName} solo={!!challenge} reminded={attention.reminded} send={send} />
          <div className={'sheet' + (state.pause ? ' rest' : '') + (state.turn === state.you && !state.pause ? ' yours' : '')}>
            {/* One short pulse for each signal; a new key starts it again without touching the board. */}
            {attention.ping > 0 && <span key={attention.ping} className="ping" aria-hidden="true" />}
            <Calls calls={calls} theirName={theirName} />
            <Board
              n={state.n}
              board={state.board}
              calls={calls}
              onCall={state.turn === state.you && !state.pause ? (number) => send({ type: 'call', number }) : undefined}
              latest={lastCall && !lastCall.mine ? lastCall.number : undefined}
            />
          </div>
          <Controls key={state.round} state={state} solo={!!challenge} send={send} />
        </>
      )}

      {state.phase === 'finished' && state.board && (
        <>
          <Result state={state} onRematch={() => send({ type: 'rematch' })} challenge={challenge} />
          {state.result?.winner === state.you && <Fireworks key={state.round} />}
          <div className="sheet">
            <Calls calls={calls} theirName={theirName} />
            <div className="boards">
              <figure>
                <figcaption>Your board</figcaption>
                <Board n={state.n} board={state.board} calls={calls} />
              </figure>
              {state.opponentBoard && (
                <figure>
                  <figcaption>{them ? <bdi>{them.name}</bdi> : 'Their'}'s board</figcaption>
                  <Board n={state.n} board={state.opponentBoard} calls={calls} theirs />
                </figure>
              )}
            </div>
          </div>
        </>
      )}

      {/* A board filled for you is worth seeing while you wait. */}
      {state.phase === 'waiting' && state.board && (
        <div className="sheet">
          <Board n={state.n} board={state.board} calls={[]} />
        </div>
      )}

      {state.phase === 'waiting' && (
        <div className="actions">
          <SoundButton />
        </div>
      )}

      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** A player's name and the word, with one letter crossed out for each line they have. */
function Score({ word, name, score, active, theirs }: { word: string; name: ReactNode; score: number; active: boolean; theirs?: boolean }) {
  return (
    <div className={'score' + (active ? ' active' : '') + (theirs ? ' theirs' : '')}>
      <span className="who">{name}</span>
      <Word word={word} crossed={score} theirs={theirs} label={Math.min(score, word.length) + ' of ' + word.length + ' lines'} />
    </div>
  );
}

/** Every number called so far, in order, each in the colour of the player who called it. */
function Calls({ calls, theirName }: { calls: readonly Call[]; theirName: string }) {
  return (
    <div className="calls">
      <div className="calls-top">
        <span>Called so far</span>
        <span className="key">
          <span className="mine">you</span>
          <span className="theirs">
            <bdi>{theirName}</bdi>
          </span>
        </span>
      </div>
      {calls.length === 0 ? (
        <p className="none">Nothing yet.</p>
      ) : (
        <ol>
          {calls.map(({ number, mine }) => (
            <li key={number} className={mine ? 'mine' : 'theirs'} aria-label={number + ', called by ' + (mine ? 'you' : theirName)}>
              {number}
            </li>
          ))}
        </ol>
      )}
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

/**
 * Whose turn it is and how long is left, counted down by this device from the room's deadline. It says what is at
 * stake (a first move that does not come calls the game off; a second missed turn loses) and, while the game is
 * paused, who paused it and what each player can do. It is not a status: the clock ticks every second, and what
 * a screen reader hears is said in the hidden status at the top of the room. After the reminder it says "Still your turn."
 */
function Turn({ state, clockAhead, theirName, solo, reminded, send }: { state: RoomState; clockAhead: number; theirName: string; solo: boolean; reminded: boolean; send: (message: ClientMessage) => void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);

  const mine = state.turn === state.you;
  const seconds = state.deadline === null ? 0 : Math.max(0, Math.ceil((state.deadline - (now + clockAhead)) / 1000));
  const last = state.called[state.called.length - 1];
  const moved = (seat: Seat) => state.calledBy.includes(seat);
  const other: Seat = state.you === 0 ? 1 : 0;
  const name = <bdi>{theirName}</bdi>;

  // Focus goes with the buttons: to Resume when the pause starts, and back to the bar when it ends and Resume goes away.
  const bar = useRef<HTMLDivElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const paused = !!state.pause;
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (paused === wasPaused.current) return;
    wasPaused.current = paused;
    const focused = document.activeElement;
    const lost = !focused || focused === document.body || (focused as HTMLButtonElement).disabled;
    if (paused && state.pause!.by === state.you) action.current?.focus();
    else if (!paused && lost) bar.current?.focus();
  }, [paused, state.pause, state.you]);

  let words: ReactNode;
  if (state.pause) {
    words = <strong>{state.pause.by === state.you ? 'You' : name} paused the game.</strong>;
  } else if (mine) {
    words = (
      <>
        <strong>{reminded ? 'Still your turn.' : 'Your turn.'}</strong>{' '}
        {!solo && !moved(state.you)
          ? 'Make your first move, or the game is called off.'
          : (state.players[state.you]!.missed ?? 0) > 0
            ? <>{last ? <>{name} called {last}. </> : ''}Miss one more and you lose.</>
            : last
              ? <>{name} called {last}.</>
              : 'Call a number.'}
      </>
    );
  } else if (!solo && !moved(other)) {
    words = <strong>{name}'s first move.</strong>;
  } else {
    words = (
      <>
        <strong>{name}'s turn.</strong> {last ? 'You called ' + last + '.' : ''}
      </>
    );
  }

  return (
    <div className={'turn' + (mine && !state.pause ? ' mine' : '')} ref={bar} tabIndex={-1}>
      <span className="words">{words}</span>
      <span className={'clock' + (!state.pause && seconds <= 5 ? ' low' : '')} aria-label={seconds + ' seconds left'}>
        {clockText(seconds)}
      </span>
      {state.pause && (
        <div className="actions">
          {state.pause.by === state.you ? (
            <button className="button primary" ref={action} onClick={() => send({ type: 'resume' })}>
              Resume
            </button>
          ) : (
            <button className="button" ref={action} onClick={() => send({ type: 'more-time' })}>
              Give more time
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Pause, give up and sound, under the board. Giving up asks first, in place. */
function Controls({ state, solo, send }: { state: RoomState; solo: boolean; send: (message: ClientMessage) => void }) {
  const me = state.players[state.you]!;
  const [asking, setAsking] = useState(false);
  const giveUp = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  // Before both have made a first move, giving up calls the game off instead (shared/game.ts).
  const callsOff = solo ? !state.calledBy.includes(state.you) : !state.started;
  // The question changes meaning when the game starts, so one that is open then goes away.
  useEffect(() => setAsking(false), [callsOff]);
  function close() {
    setAsking(false);
    giveUp.current?.focus();
  }

  return (
    <>
      <div className="actions">
        <button className="button" onClick={() => send({ type: 'pause' })} disabled={!state.started || !!state.pause || me.pauseUsed}>
          {me.pauseUsed ? 'Pause used' : 'Pause'}
        </button>
        <button className="button" ref={giveUp} onClick={() => setAsking(true)}>
          Give up
        </button>
        <SoundButton />
      </div>
      {asking && (
        <div className="card ask" role="group" aria-labelledby="ask" onKeyDown={(event) => event.key === 'Escape' && close()}>
          <strong id="ask">{callsOff ? 'Call this game off?' : 'Give up this game?'}</strong>
          <div className="actions">
            <button
              className="button"
              onClick={() => {
                send({ type: 'give-up', callOff: callsOff });
                close();
              }}
            >
              {callsOff ? 'Yes, call it off' : 'Yes, give up'}
            </button>
            <button className="button primary" ref={keep} onClick={close}>
              Keep playing
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function SoundButton() {
  const [on, setOn] = useState(soundOn);
  return (
    <button
      className="button"
      onClick={() => {
        setSoundOn(!on);
        setOn(!on);
      }}
    >
      Sound: {on ? 'on' : 'off'}
    </button>
  );
}

function Result({ state, onRematch, challenge }: { state: RoomState; onRematch: () => void; challenge?: Challenge }) {
  const result = state.result!;
  const me = state.players[state.you]!;
  const them = state.players[state.you === 0 ? 1 : 0];
  const theirName = <bdi>{them?.name ?? 'The other player'}</bdi>;

  const headline = result.reason === 'abandoned' ? 'Game called off.' : result.winner === null ? 'A draw.' : result.winner === state.you ? 'You won!' : 'You lost.';
  const loser = result.winner === state.you ? theirName : 'You';
  const detail =
    result.reason === 'draw'
      ? 'You both crossed out the word on the same number.'
      : result.reason === 'abandoned'
        ? 'It ended before you had both made a first move, so it does not count.'
        : result.reason === 'resign'
          ? <>{loser} gave up.</>
          : result.reason === 'forfeit'
            ? <>{loser} ran out of time twice.</>
            : <>{result.winner === state.you ? 'You' : theirName} crossed out {state.word} first.</>;

  return (
    <div className="card result">
      <h2>{headline}</h2>
      <p>{detail}</p>
      <div className="actions">
        <button className="button primary" onClick={onRematch} disabled={me.wantsRematch || challenge?.starting}>
          {me.wantsRematch ? <>Waiting for {theirName}…</> : 'Play again'}
        </button>
        {challenge && (
          <button className="button" onClick={challenge.start} disabled={challenge.starting}>
            {challenge.starting ? 'Starting…' : 'Challenge a friend'}
          </button>
        )}
        {them?.wantsRematch && !me.wantsRematch && <span className="muted">{theirName} wants to play again.</span>}
      </div>
      {challenge?.problem && (
        <p className="problem" role="alert">
          {challenge.problem}
        </p>
      )}
    </div>
  );
}
