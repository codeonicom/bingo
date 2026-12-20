// The room: everything from waiting for the other player to the result.
//
// The room on the server decides what is happening and sends the whole state
// after every change (see shared/messages.ts). This screen only draws that
// state and sends the player's actions.
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { NAME_MAX_LENGTH, otherSeat, type Seat } from '../shared/game';
import { Board, type Call } from './Board';
import { ALREADY_STARTED } from '../shared/builder';
import { BoardSet } from './BoardSet';
import { clockNotice, type LastSecond } from './clockNotice';
import { Builder } from './Builder';
import { rememberLastBoard } from './boards';
import { accountsAddress, fullAccount, noticeKind } from './account';
import { useAttention } from './attention';
import { type Mute } from './Controls';
import { Invite } from './Invite';
import { myName, rememberName } from './me';
import { Match } from './Match';
import { isMuted, setMuted } from './mute';
import { Bubble, MuteButton, Reactions, useBubble } from './Reactions';
import type { Challenge } from './Result';
import { type Bubbles, newest, Scores } from './Scores';
import { canReact } from './signals';
import { SoundButton } from './SoundButton';
import { startRoom } from './startRoom';
import { closePicker } from './ThemePicker';
import { Themed } from './themes/Themed';
import { type Connection, useRoom } from './useRoom';
import { useSoloRoom } from './useSoloRoom';
import { useAccount } from './WhoAmI';

/** `startedAs` is the name the player used in the computer game that made this room: they made it, so they are not asked again. */
export function RoomScreen({
  code,
  startedAs,
  onLeave,
}: {
  code: string;
  startedAs?: string;
  onLeave: () => void;
}) {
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
  // eslint-disable-next-line react-hooks/refs -- the name joined with is remembered in a ref on purpose so a later name change does not move the player to another game
  return <Online code={code} name={joinedAs.current} onLeave={onLeave} />;
}

/** A game against the computer. It needs no room on the server. */
export function SoloScreen({
  onLeave,
  onOpen,
}: {
  onLeave: () => void;
  onOpen: (code: string, startedAs: string) => void;
}) {
  // Never waits on the CodeOni Passport: a name already known may be used, the stored name otherwise.
  const { known } = useAccount();
  return (
    <Solo
      name={fullAccount(known)?.name ?? (myName() || 'Player')}
      onLeave={onLeave}
      onOpen={onOpen}
    />
  );
}

function Solo({
  name,
  onLeave,
  onOpen,
}: {
  name: string;
  onLeave: () => void;
  onOpen: (code: string, startedAs: string) => void;
}) {
  const room = useSoloRoom(name);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState('');
  async function start() {
    setStarting(true);
    setProblem('');
    try {
      onOpen(await startRoom({ fill: 'random', starts: 'random', turnSeconds: 30 }), name);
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
        <input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          maxLength={NAME_MAX_LENGTH}
          placeholder="Shown to the other player"
          autoFocus
        />
      </label>
      <button className="button primary">Join the game</button>
    </form>
  );
}

const CONNECTION_PROBLEMS: Partial<Record<Connection, string>> = {
  full: 'This game already has two players.',
  replaced: 'This game is open in another tab or window. Carry on there.',
  gone: 'There is no game with this code. It may have ended.',
};

interface RoomProps {
  room: ReturnType<typeof useRoom>;
  code: string;
  onLeave: () => void;
  /** Given in a game against the computer. */
  challenge?: Challenge;
}

/** The room screen for a game, played on the server or against the computer. */
export function Room({ room, code, onLeave, challenge }: RoomProps) {
  // This function is long: it holds the room's hooks and draws every phase of the game from them.
  const {
    state,
    connection,
    problem,
    clockAhead,
    send,
    nudge,
    reactions,
    banned,
    recordingExpected,
  } = room;
  const you: Seat = state?.you ?? 0;
  const other = otherSeat(you);
  // Muting is per game and per browser (mute.ts); there is nobody to mute against the computer.
  const [muted, setMutedState] = useState(() => isMuted(code));
  const mute: Mute = { muted, toggle: () => (setMuted(code, !muted), setMutedState(!muted)) };
  // No turn sound against the computer: it answers in a second, so it would chirp all game.
  const attention = useAttention(state, clockAhead, {
    turnSound: !challenge,
    solo: !!challenge,
    connection,
    nudge,
    reaction: reactions[other],
    muted,
  });
  // A turn starting, or a nudge, closes the theme dialog, which would keep the board out of reach.
  useEffect(() => {
    if (attention.ping || attention.shake) closePicker();
  }, [attention.ping, attention.shake]);
  // What the builder sent when the setup clock was about to run out (Builder.tsx), and whether this player used their
  // board from the builder in this visit (so focus goes to what replaces it).
  const [lastSecond, setLastSecond] = useState<LastSecond | null>(null);
  const [usedHere, setUsedHere] = useState(false);
  // The board a player is settled on is the one the board index page shows as "your last board".
  const settled = state?.board;
  const settledSize = state?.n;
  useEffect(() => {
    if (settled && settledSize) rememberLastBoard(settled);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the board's numbers, not the list, decide when it is written
  }, [settled?.join(','), settledSize]);
  // The reaction by each player's name; kept here, which stays through the game. One from a muted player is not shown.
  const mine = useBubble(reactions[you]);
  const theirs = useBubble(reactions[other]);
  const bubbles: Bubbles = { mine, theirs: muted ? null : theirs };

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

  const them = state.players[otherSeat(state.you)];
  const theirName = them?.name ?? 'the other player';
  const latest = newest(bubbles);
  const notice = noticeKind(
    { expected: recordingExpected, seatAccount: state.players[state.you]!.account, banned },
    accountsAddress(location.hostname)
  );
  const calls: Call[] = state.called.map((number, order) => ({
    number,
    mine: state.calledBy[order] === state.you,
  }));
  const building =
    (state.phase === 'waiting' || state.phase === 'placing') &&
    state.fill === 'manual' &&
    !state.board;
  const clockSaid = clockNotice(state, lastSecond);
  const inMatch = (state.phase === 'playing' || state.phase === 'finished') && !!state.board;

  return (
    <Themed className="room">
      <p className="hidden" role="status">
        {attention.said}
      </p>
      {connection === 'lost' && (
        <p className="banner" role="status">
          Connection lost. Trying again…
        </p>
      )}

      {notice !== 'none' && (
        <p className="notice" role="status">
          {notice === 'banned'
            ? 'This account cannot be used, so this game is not being recorded. The game itself works.'
            : 'This game will not be saved to your history because your account could not be reached. The game itself works.'}
        </p>
      )}

      {!inMatch && <Scores state={state} bubbles={bubbles} />}

      {state.phase === 'waiting' && <Invite code={code} build={state.fill === 'manual'} />}

      {building && (
        <Builder
          n={state.n}
          draft={state.draft}
          jumblesLeft={state.jumblesLeft}
          deadline={state.phase === 'placing' ? state.deadline : null}
          clockAhead={clockAhead}
          clockWaits={state.phase === 'waiting' && state.turnSeconds !== 0}
          other={
            them && !challenge
              ? { name: them.name, ready: them.placed, here: them.connected }
              : null
          }
          useLabel={challenge ? 'Play' : undefined}
          problem={problem}
          storeKey={code && code + ':' + state.round}
          onJumble={() => send({ type: 'jumble' })}
          onPattern={(id) => send({ type: 'pattern', id })}
          onUse={(board, info) => {
            setUsedHere(true);
            if (info.byTimer)
              setLastSecond({
                round: state.round,
                differed: info.differed,
                completed: info.completed,
              });
            send(
              info.fromEmpty ? { type: 'place', board, from: 'empty' } : { type: 'place', board }
            );
          }}
        />
      )}
      {(state.phase === 'waiting' || state.phase === 'placing') &&
        state.fill === 'manual' &&
        state.board && <BoardSet state={state} clockAhead={clockAhead} focusHeading={usedHere} />}
      {state.phase === 'placing' && !challenge && (
        <div className="actions controls">
          <Reactions enabled={canReact(state)} onSend={(id) => send({ type: 'reaction', id })} />
          <MuteButton name={theirName} muted={mute.muted} onToggle={mute.toggle} />
        </div>
      )}

      {inMatch && (
        <Match
          state={state}
          calls={calls}
          theirName={theirName}
          clockAhead={clockAhead}
          attention={attention}
          sent={nudge?.from === state.you ? nudge : null}
          bubbles={bubbles}
          mute={mute}
          challenge={challenge}
          send={send}
        />
      )}

      {clockSaid && (
        <p className="notice" role="status">
          {clockSaid}
        </p>
      )}

      {/* A board filled for you is worth seeing while you wait. */}
      {state.phase === 'waiting' && state.board && state.fill !== 'manual' && (
        <div className="sheet">
          <Board n={state.n} board={state.board} calls={[]} />
        </div>
      )}

      {state.phase === 'waiting' && (
        <div className="actions">
          <SoundButton />
        </div>
      )}

      {problem && !building && !(inMatch && problem === ALREADY_STARTED) && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}

      {/* On a phone or in a low window the players are out of sight when the buttons are in view, so there a bubble is shown here instead, at the top of the window. */}
      {latest && (
        <div className="afloat">
          <Bubble
            key={latest.id}
            event={latest}
            name={latest.from === state.you ? 'You' : <bdi>{theirName}</bdi>}
          />
        </div>
      )}
    </Themed>
  );
}
