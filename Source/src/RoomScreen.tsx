// The room: everything from waiting for the other player to the result.
//
// The room on the server decides what is happening and sends the whole state
// after every change (see shared/messages.ts). This screen only draws that
// state and sends the player's actions.
import {
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  FIRST_MOVE_SECONDS,
  NAME_MAX_LENGTH,
  onFirstMoveClock,
  PAUSE_SECONDS,
  type Seat,
  TURN_SECONDS,
} from '../shared/game';
import type { ClientMessage, RoomState } from '../shared/messages';
import { Board, type Call } from './Board';
import { Calls } from './Calls';
import { accountsAddress, fullAccount, noticeKind } from './account';
import { useAttention } from './attention';
import { clockText, playerLabel } from './labels';
import { myName, rememberName } from './me';
import { isMuted, setMuted } from './mute';
import { PlaceBoard } from './PlaceBoard';
import { Bubble, MuteButton, Reactions, useBubble } from './Reactions';
import { type Challenge, Result } from './Result';
import { canReact, nudgeButton, type NudgeEvent, type ReactionEvent } from './signals';
import { setSoundOn, soundOn } from './sound';
import { startRoom } from './startRoom';
import { closePicker } from './ThemePicker';
import { Pens, RestingPen, flyInk, movePen, reducedMotion } from './Tool';
import { type Connection, useRoom } from './useRoom';
import { useSoloRoom } from './useSoloRoom';
import { useAccount } from './WhoAmI';
import { Word } from './Word';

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

export function Room({
  room,
  code,
  onLeave,
  challenge,
}: {
  room: ReturnType<typeof useRoom>;
  code: string;
  onLeave: () => void;
  challenge?: Challenge;
}) {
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
  const other: Seat = you === 0 ? 1 : 0;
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

  const them = state.players[state.you === 0 ? 1 : 0];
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
  const inMatch = (state.phase === 'playing' || state.phase === 'finished') && !!state.board;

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

      {notice !== 'none' && (
        <p className="notice" role="status">
          {notice === 'banned'
            ? 'This account cannot be used, so this game is not being recorded. The game itself works.'
            : 'This game will not be saved to your history because your account could not be reached. The game itself works.'}
        </p>
      )}

      {!inMatch && <Scores state={state} bubbles={bubbles} />}

      {state.phase === 'waiting' && <Invite code={code} />}

      {(state.phase === 'waiting' || state.phase === 'placing') &&
        state.fill === 'manual' &&
        !state.board && (
          <PlaceBoard n={state.n} onDone={(board) => send({ type: 'place', board })} />
        )}
      {state.phase === 'placing' && state.board && (
        <p className="status">
          Your board is set. Waiting for {them ? <bdi>{them.name}</bdi> : 'the other player'} to
          place theirs…
        </p>
      )}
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
    </div>
  );
}

/** What each player has just said, if anything. */
type Bubbles = { mine: ReactionEvent | null; theirs: ReactionEvent | null };

/** The later of the two, for a place with room for one. */
const newest = ({ mine, theirs }: Bubbles): ReactionEvent | null =>
  mine && theirs ? (mine.id > theirs.id ? mine : theirs) : (mine ?? theirs);

/** The two players, each with the word and a letter crossed out for each line they have. `before` is what the scores were before the call that was just made. */
export function Scores({
  state,
  before,
  bubbles,
}: {
  state: RoomState;
  before?: readonly [number, number];
  bubbles: Bubbles;
}) {
  const me = state.players[state.you]!;
  const them = state.players[state.you === 0 ? 1 : 0];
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

/** A player's name and the word, with one letter crossed out for each line they have, and their pen, which lifts when it is their turn. */
function Score({
  word,
  name,
  score,
  from,
  active,
  bubble,
  theirs,
}: {
  word: string;
  name: ReactNode;
  score: number;
  from?: number;
  active: boolean;
  bubble: ReactionEvent | null;
  theirs?: boolean;
}) {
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

export function Invite({ code }: { code: string }) {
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

/** How long the board stays up after the call that ends a game, so the last call is seen before the result. */
const HOLD = 1500;

/** What the last state brought: a call that arrived while the board was on screen, and the scores before it. */
interface News {
  number: number;
  before: [number, number];
  /** The call ended the game. */
  finishing: boolean;
}

/**
 * Tells a call that arrives while this screen is looking from one that was already there when it opened, after a
 * refresh, a reconnect or a rematch. Only the first is news, so only it is ever drawn, and only a single call is:
 * a jump of several was missed while away.
 */
function useNews(state: RoomState): News | null {
  const scores = (): [number, number] => [
    state.players[state.you]!.score,
    state.players[state.you === 0 ? 1 : 0]?.score ?? 0,
  ];
  const [seen, setSeen] = useState<{
    round: number;
    count: number;
    phase: string;
    scores: [number, number];
    news: News | null;
  }>(() => ({
    round: state.round,
    count: state.called.length,
    phase: state.phase,
    scores: scores(),
    news: null,
  }));
  if (
    seen.round !== state.round ||
    seen.count !== state.called.length ||
    seen.phase !== state.phase
  ) {
    const one = seen.round === state.round && state.called.length === seen.count + 1;
    setSeen({
      round: state.round,
      count: state.called.length,
      phase: state.phase,
      scores: scores(),
      news: one
        ? {
            number: state.called[state.called.length - 1],
            before: seen.scores,
            finishing: state.phase === 'finished',
          }
        : null,
    });
  }
  return seen.news;
}

/** The game on the table: the players, the turn, the board and its calls, and after the end the result. */
export function Match({
  state,
  calls,
  theirName,
  clockAhead,
  attention,
  sent,
  bubbles,
  mute,
  challenge,
  send,
}: {
  state: RoomState;
  calls: Call[];
  theirName: string;
  clockAhead: number;
  attention: ReturnType<typeof useAttention>;
  sent: NudgeEvent | null;
  bubbles: Bubbles;
  mute: Mute;
  challenge?: Challenge;
  send: (message: ClientMessage) => void;
}) {
  const board = state.board!;
  const news = useNews(state);
  const root = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const playing = state.phase === 'playing';
  const lastCall = calls[calls.length - 1];

  // A call: the caller's pen comes in and leaves, and a line it finishes sends a drop of ink to the letter it crosses out.
  // A newer call cancels what is left of the one before. Nothing here takes a click.
  useEffect(() => {
    if (!news || reducedMotion()) return;
    const ink = root.current!.querySelector<HTMLElement>('.ink-board')!;
    const at = board.indexOf(news.number);
    const mine = state.calledBy[state.called.length - 1] === state.you;
    const square = ink.querySelectorAll('.sq')[at];
    const now = [
      state.players[state.you]!.score,
      state.players[state.you === 0 ? 1 : 0]?.score ?? 0,
    ];
    const running = [movePen(ink, state.n, at, mine)];
    (['me', 'them'] as const).forEach((who, index) => {
      const letters = root.current!.querySelectorAll('.score[data-who="' + who + '"] .word svg');
      for (
        let letter = news.before[index];
        letter < Math.min(now[index], letters.length);
        letter++
      ) {
        running.push(
          flyInk(square, letters[letter], who === 'me', 620 + (letter - news.before[index]) * 120)
        );
      }
    });
    return () => running.forEach((animation) => animation.cancel());
  }, [news]);

  // A nudge shakes the board once. Only the board's own position moves (a transform, so nothing around it does), and a press still lands.
  const shaken = useRef(attention.shake);
  useEffect(() => {
    if (attention.shake === shaken.current) return;
    shaken.current = attention.shake;
    if (reducedMotion() || !sheet.current) return;
    const shake = sheet.current.animate(
      [
        { translate: '0' },
        { translate: '-7px' },
        { translate: '6px' },
        { translate: '-4px' },
        { translate: '2px' },
        { translate: '0' },
      ],
      { duration: 400, easing: 'ease-out' }
    );
    return () => shake.cancel();
  }, [attention.shake]);

  // The result waits for the last call to be seen; one timer, and none for a game that ended some other way or was already over.
  const [shownRound, setShownRound] = useState(-1);
  const holding = state.phase === 'finished' && !!news?.finishing && shownRound !== state.round;
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setShownRound(state.round), HOLD);
    return () => clearTimeout(timer);
  }, [holding, state.round]);
  const ended = state.phase === 'finished' && !holding;
  const onLines = state.result?.reason === 'win' || state.result?.reason === 'draw';

  return (
    <div className="match" ref={root}>
      {!(ended && onLines) && <Scores state={state} before={news?.before} bubbles={bubbles} />}
      {ended ? (
        <Result
          state={state}
          calls={calls}
          onRematch={() => send({ type: 'rematch' })}
          challenge={challenge}
          bubble={onLines ? newest(bubbles) : null}
          extra={
            !challenge && (
              <>
                <Reactions
                  enabled={canReact(state)}
                  onSend={(id) => send({ type: 'reaction', id })}
                />
                <MuteButton name={theirName} muted={mute.muted} onToggle={mute.toggle} />
              </>
            )
          }
        />
      ) : (
        <>
          {playing && (
            <Turn
              state={state}
              clockAhead={clockAhead}
              theirName={theirName}
              solo={!!challenge}
              reminded={attention.reminded}
              nudged={attention.nudged}
              sent={sent}
              send={send}
            />
          )}
          {/* The bar's place is kept while the last call is drawn, so the board does not jump under the pen. */}
          {holding && <div className="turn" aria-hidden="true" />}
          <div
            ref={sheet}
            className={
              'sheet' +
              (state.pause ? ' rest' : '') +
              (playing && !state.pause ? (state.turn === state.you ? ' yours' : ' lean') : '')
            }
          >
            {/* One short pulse for each signal; a new key starts it again without touching the board. */}
            {attention.ping > 0 && playing && state.turn === state.you && !state.pause && (
              <span key={attention.ping} className="ping" aria-hidden="true" />
            )}
            <div className="ink-board">
              <Board
                live
                n={state.n}
                board={board}
                calls={calls}
                onCall={
                  playing && state.turn === state.you && !state.pause
                    ? (number) => send({ type: 'call', number })
                    : undefined
                }
                fresh={news?.number}
                latest={lastCall && !lastCall.mine ? lastCall.number : undefined}
              />
              <Pens n={state.n} />
            </div>
            <Calls calls={calls} theirName={theirName} />
          </div>
          {playing && (
            <Controls
              key={state.round}
              state={state}
              solo={!!challenge}
              mute={mute}
              theirName={theirName}
              send={send}
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * Whose turn it is and how long is left, counted down by this device from the room's deadline. It says what is at
 * stake (a first move that does not come calls the game off; a second missed turn loses) and, while the game is
 * paused, who paused it and what each player can do. It is not a status: the clock ticks every second, and what
 * a screen reader hears is said in the hidden status at the top of the room. After the reminder it says "Still your turn."
 */
export function Turn({
  state,
  clockAhead,
  theirName,
  solo,
  reminded,
  nudged,
  sent,
  send,
}: {
  state: RoomState;
  clockAhead: number;
  theirName: string;
  solo: boolean;
  reminded: boolean;
  nudged: boolean;
  sent: NudgeEvent | null;
  send: (message: ClientMessage) => void;
}) {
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
  const last = state.called[state.called.length - 1];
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

  const dots = (
    <span className="dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
  let words: ReactNode;
  if (state.pause) {
    words = (
      <strong className="head small">
        {state.pause.by === state.you ? 'You' : name} paused the game.
      </strong>
    );
  } else if (mine) {
    words = (
      <>
        <strong className="head">{reminded ? 'Still your turn.' : 'Your turn.'}</strong>{' '}
        <span className="said">
          {/* What is at stake is never hidden by a nudge. */}
          {firstMove ? (
            'Make your first move, or the game is called off.'
          ) : (state.players[state.you]!.missed ?? 0) > 0 ? (
            <>
              {nudged ? (
                <>{name} is waiting. </>
              ) : last ? (
                <>
                  {name} called {last}.{' '}
                </>
              ) : (
                ''
              )}
              Miss one more and you lose.
            </>
          ) : nudged ? (
            <>{name} is waiting for you.</>
          ) : last ? (
            <>
              {name} called {last}.
            </>
          ) : (
            'Call a number.'
          )}
        </span>
      </>
    );
  } else if (firstMove) {
    words = (
      <strong className="head">
        {name}'s first move.{dots}
      </strong>
    );
  } else {
    words = (
      <>
        <strong className="head">
          {name}'s turn.{dots}
        </strong>{' '}
        <span className="said">{last ? 'You called ' + last + '.' : ''}</span>
      </>
    );
  }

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
      <span className="words">{words}</span>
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

/** Whether this browser hides the other player's reactions and nudges, and how to change it. */
type Mute = { muted: boolean; toggle: () => void };

/** Pause, give up, react, sound and mute, under the board: one group, the most used first. Giving up asks first, in place. */
export function Controls({
  state,
  solo,
  mute,
  theirName,
  send,
}: {
  state: RoomState;
  solo: boolean;
  mute: Mute;
  theirName: string;
  send: (message: ClientMessage) => void;
}) {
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
      <div className="actions controls">
        {/* No limit, no clock to pause. */}
        {state.turnSeconds !== 0 && (
          <button
            className="button"
            onClick={() => send({ type: 'pause' })}
            disabled={!state.started || !!state.pause || me.pauseUsed}
          >
            {me.pauseUsed ? 'Pause used' : 'Pause'}
          </button>
        )}
        <button className="button" ref={giveUp} onClick={() => setAsking(true)}>
          Give up
        </button>
        {!solo && (
          <Reactions enabled={canReact(state)} onSend={(id) => send({ type: 'reaction', id })} />
        )}
        <SoundButton />
        {!solo && <MuteButton name={theirName} muted={mute.muted} onToggle={mute.toggle} />}
      </div>
      {asking && (
        <div
          className="card ask"
          role="group"
          aria-labelledby="ask"
          onKeyDown={(event) => event.key === 'Escape' && close()}
        >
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
