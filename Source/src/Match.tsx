// The game on the table: the players, the turn bar, the board with its calls and, after the end, the result.
//
// It also draws what the last call did, once: the caller's pen moving to the number and a drop of ink to each letter a
// finished line crosses out, and holds the board for a moment after the call that ends the game so that it is seen.
import { useEffect, useRef, useState } from 'react';
import { otherSeat } from '../shared/game';
import type { ClientMessage, RoomState } from '../shared/messages';
import { Board, type Call } from './Board';
import { Calls } from './Calls';
import type { useAttention } from './attention';
import { type Mute, Controls } from './Controls';
import { Reactions } from './Reactions';
import { Result } from './Result';
import type { Challenge } from './ResultActions';
import { type Bubbles, newest, Scores } from './Scores';
import { canReact, type NudgeEvent } from './signals';
import { Pens, flyInk, movePen, reducedMotion } from './Tool';
import { Turn } from './Turn';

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
    state.players[otherSeat(state.you)]?.score ?? 0,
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

/**
 * Draws a call: the caller's pen comes in and leaves, and a line it finishes sends a drop of ink to the letter it crosses out.
 * Returns what cancels it. Nothing here takes a click.
 */
function drawCall(root: HTMLElement, state: RoomState, news: News): () => void {
  const board = state.board!;
  const ink = root.querySelector<HTMLElement>('.ink-board')!;
  const at = board.indexOf(news.number);
  const mine = state.calledBy[state.called.length - 1] === state.you;
  const square = ink.querySelectorAll('.sq')[at];
  const now = [state.players[state.you]!.score, state.players[otherSeat(state.you)]?.score ?? 0];
  const running = [movePen(ink, state.n, at, mine)];
  (['me', 'them'] as const).forEach((who, index) => {
    const letters = root.querySelectorAll('.score[data-who="' + who + '"] .word svg');
    for (let letter = news.before[index]; letter < Math.min(now[index], letters.length); letter++) {
      running.push(
        flyInk(square, letters[letter], who === 'me', 620 + (letter - news.before[index]) * 120)
      );
    }
  });
  return () => running.forEach((animation) => animation.cancel());
}

/** Shakes the board once. Only the board's own position moves (a transform, so nothing around it does), and a press still lands. Returns what cancels it. */
function shakeBoard(sheet: HTMLElement): () => void {
  const shake = sheet.animate(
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
}

interface MatchProps {
  state: RoomState;
  calls: Call[];
  theirName: string;
  clockAhead: number;
  attention: ReturnType<typeof useAttention>;
  /** My latest nudge, shown as sent while it rests. */
  sent: NudgeEvent | null;
  bubbles: Bubbles;
  mute: Mute;
  /** Given in a game against the computer. */
  challenge?: Challenge;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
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
  onLeave,
}: MatchProps) {
  // This function is long: the board, the bar and the result are one picture drawn from the same few values.
  const board = state.board!;
  const news = useNews(state);
  const root = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const playing = state.phase === 'playing';
  const lastCall = calls[calls.length - 1];

  // A newer call cancels what is left of the one before.
  useEffect(() => {
    if (!news || reducedMotion()) return;
    return drawCall(root.current!, state, news);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the call animation must start only when a new call arrives (news); depending on state would restart it on every state change
  }, [news]);

  // A nudge shakes the board once.
  const shaken = useRef(attention.shake);
  useEffect(() => {
    if (attention.shake === shaken.current) return;
    shaken.current = attention.shake;
    if (reducedMotion() || !sheet.current) return;
    return shakeBoard(sheet.current);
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
          onLeave={onLeave}
          challenge={challenge}
          bubble={onLines ? newest(bubbles) : null}
          extra={
            !challenge && (
              <Reactions
                enabled={canReact(state)}
                onSend={(id) => send({ type: 'reaction', id })}
                mute={{ name: theirName, muted: mute.muted, onToggle: mute.toggle }}
              />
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
