// How the game catches a player's attention when it is their turn: when to make a sound, when to remind,
// what the tab says and what a screen reader hears. The rules are plain functions; useAttention puts them to work.
import { useEffect, useRef, useState } from 'react';
import { nudgeAt, onFirstMoveClock, otherSeat } from '../shared/game';
import type { RoomState } from '../shared/messages';
import { abandonLine } from './abandon';
import { gameStarted, otherJoined } from './joined';
import { heard, type NudgeEvent, type ReactionEvent, reactionLine } from './signals';
import { playJoined, playNudge, playPop, playReminder, playTurn } from './sound';
import type { Connection } from './useRoom';

/** A room that does not send the start of the turn gets its reminder this long before the turn runs out, as when every turn had 30 seconds; a first move (15 seconds, so no time to waste) a little later. */
const REMINDER_SECONDS = 15;
const FIRST_MOVE_REMINDER_SECONDS = 8;

/** It is my move and the game is not paused. */
function myMove(state: RoomState): boolean {
  return state.phase === 'playing' && state.turn === state.you && !state.pause;
}

/** What makes a turn a new one: the round, the number of calls and whether the game is paused, so that a pause that ends is a new signal. */
export function turnKey(state: RoomState): string {
  return state.round + ':' + state.called.length + ':' + (state.pause ? 'paused' : 'live');
}

/** True when it becomes my turn, or my paused turn goes on. Not for the same turn sent again or for the first state we see. */
export function turnJustStarted(before: RoomState | null, after: RoomState): boolean {
  if (!before || before.code !== after.code || before.you !== after.you || !myMove(after))
    return false;
  return !myMove(before) || turnKey(before) !== turnKey(after);
}

/** How many seconds before the deadline the reminder comes. Against the computer a first move has a full turn. */
function reminderSeconds(state: RoomState, solo: boolean): number {
  return !solo && !state.calledBy.includes(state.you)
    ? FIRST_MOVE_REMINDER_SECONDS
    : REMINDER_SECONDS;
}

/**
 * When to say "Still your turn", by the room's clock: 15 seconds after the turn began (7 into a first move on the 15-second
 * clock), the moment the other player can nudge. With no start time it is worked back from the deadline. Null when there is no
 * turn to remind of, or the time has already gone by (after a pause, say).
 */
export function reminderAt(state: RoomState, solo = false): number | null {
  if (!myMove(state)) return null;
  let at: number;
  if (state.turnStartedAt != null)
    at = nudgeAt(state.turnStartedAt, onFirstMoveClock({ ...state, solo }));
  else if (state.deadline !== null) at = state.deadline - reminderSeconds(state, solo) * 1000;
  else return null;
  return at < state.now ? null : at;
}

/** The same words twice would not be read again by a screen reader, so the second has a space after it. */
function again(was: string, words: string): string {
  return was === words ? words + '\u00a0' : words;
}

/** The tab's title while it is in the background. */
export function titleFor(state: RoomState, nudged = false): string {
  return myMove(state) ? (nudged ? 'You were nudged - Bingo' : 'Your turn - Bingo') : 'Bingo';
}

/** What a screen reader is told when the state changes. `before` is the state seen before, if any; `reminded` is true once the reminder has come, and `leftMs` is the time then left. */
export function announcement(
  before: RoomState | null,
  state: RoomState,
  reminded = false,
  solo = false,
  leftMs?: number
): string {
  const them = state.players[otherSeat(state.you)]?.name ?? 'The other player';
  if (state.phase === 'finished' && state.result) {
    const { winner, reason } = state.result;
    const loser = winner === state.you ? them : 'You';
    if (reason === 'abandoned') return 'Game called off. ' + abandonLine(state);
    if (reason === 'draw') return 'A draw.';
    const headline = winner === state.you ? 'You won.' : 'You lost.';
    return reason === 'resign'
      ? headline + ' ' + loser + ' gave up.'
      : reason === 'forfeit'
        ? headline + ' ' + loser + ' ran out of time twice.'
        : headline;
  }
  if (state.phase !== 'playing') return '';
  if (state.pause) return (state.pause.by === state.you ? 'You' : them) + ' paused the game.';
  const resumed = before?.pause ? 'Game resumed. ' : '';
  if (state.turn !== state.you) {
    const mine = state.called.length - 1;
    const forYou =
      state.lastByClock && state.calledBy[mine] === state.you
        ? 'You ran out of time, so ' + state.called[mine] + ' was called for you. '
        : '';
    return resumed + forYou + them + "'s turn.";
  }
  if (reminded)
    return state.deadline === null
      ? 'Still your turn.'
      : 'Still your turn. ' +
          Math.max(1, Math.round((leftMs ?? reminderSeconds(state, solo) * 1000) / 1000)) +
          ' seconds left.';
  const last = state.called.length - 1;
  const called =
    last >= 0 && state.calledBy[last] !== state.you
      ? state.lastByClock
        ? ' ' + them + ' ran out of time, so ' + state.called[last] + ' was called.'
        : ' ' + them + ' called ' + state.called[last] + '.'
      : '';
  const missed = state.missedNumber
    ? ' You missed a turn, so ' + state.missedNumber + ' was called for you.'
    : '';
  const stake = onFirstMoveClock({
    turn: state.turn,
    calledBy: state.calledBy,
    turnSeconds: state.turnSeconds,
    solo,
  })
    ? ' Make your first move, or the game is called off.'
    : (state.players[state.you]!.missed ?? 0) > 0
      ? ' Miss one more and you lose.'
      : '';
  return resumed + 'Your turn.' + missed + called + stake;
}

/**
 * Plays the sounds, keeps the tab's title and sets the reminder for the player's turn.
 * `ping` grows by one for each signal, so the screen can restart an animation by key. `reminded` is
 * true from the reminder until the turn ends. `said` is what a screen reader should hear.
 * `turnSound` is off against the computer, which answers in a second. `connection` makes the first state after a reconnect count as the first.
 * `nudge` is the latest nudge the room sent (once each, by its number): from the other player, and unless `muted`, it sounds,
 * adds one to `shake`, sets `nudged` until the turn ends, and is said. The tab's title says it in the background.
 * `reaction` is the same for the latest reaction: a small pop and the words said.
 */
export function useAttention(
  state: RoomState | null,
  clockAhead: number,
  options: {
    turnSound: boolean;
    solo?: boolean;
    connection?: Connection;
    nudge?: NudgeEvent | null;
    reaction?: ReactionEvent | null;
    muted?: boolean;
  }
) {
  const {
    turnSound,
    solo = false,
    connection = 'open',
    nudge = null,
    reaction = null,
    muted = false,
  } = options;
  const [ping, setPing] = useState(0);
  const [remindedKey, setRemindedKey] = useState('');
  const [said, setSaid] = useState('');
  const [nudgedKey, setNudgedKey] = useState('');
  const [shake, setShake] = useState(0);
  // Kept between effects. Strict mode runs an effect twice for the same state, so the state last handled is remembered.
  const handled = useRef<RoomState | null>(null);
  const before = useRef<RoomState | null>(null);
  const latest = useRef<RoomState | null>(null);
  const remindedRef = useRef('');
  const nudgedRef = useRef('');
  const seenNudge = useRef(nudge?.id ?? 0);
  const seenReaction = useRef(reaction?.id ?? 0);
  const ahead = useRef(0);

  useEffect(() => {
    ahead.current = clockAhead;
  });

  // The title is only changed while the tab is in the background, and goes back to "Bingo" when it is looked at or left.
  useEffect(() => {
    const changed = () => {
      document.title =
        document.hidden && latest.current
          ? titleFor(latest.current, nudgedRef.current === turnKey(latest.current))
          : 'Bingo';
    };
    document.addEventListener('visibilitychange', changed);
    return () => {
      document.removeEventListener('visibilitychange', changed);
      document.title = 'Bingo';
    };
  }, []);

  useEffect(() => {
    // A tab that was replaced, or whose game is gone, has no turn of its own any more.
    latest.current = connection === 'open' || connection === 'lost' ? state : null;
    // A new connection starts again: what changed while away is not news.
    if (connection !== 'open') before.current = null;
    if (connection !== 'open' || !state || state === handled.current) return;
    handled.current = state;
    const previous = before.current;
    before.current = state;
    const arrived = otherJoined(previous, state);
    const started = gameStarted(previous, state);
    const turn = turnJustStarted(previous, state);
    // The joining sound is enough when it is also my turn.
    if (arrived || started) playJoined();
    else if (turn && turnSound) playTurn();
    if (turn) setPing((count) => count + 1);
    // After the reminder, the same turn sent again (the other player came back, say) is not worth saying again.
    const repeated =
      !!previous &&
      !previous.pause &&
      previous.phase === state.phase &&
      turnKey(previous) === turnKey(state) &&
      remindedRef.current === turnKey(state);
    if (!repeated)
      setSaid(
        announcement(
          previous,
          state,
          remindedRef.current === turnKey(state) && !previous?.pause,
          solo,
          state.deadline === null ? undefined : state.deadline - (Date.now() + ahead.current)
        )
      );
    // The latest event wins.
    if (document.hidden) {
      document.title = arrived
        ? state.players[otherSeat(state.you)]!.name + ' joined - Bingo'
        : started
          ? 'Your game has started - Bingo'
          : titleFor(state, nudgedRef.current === turnKey(state));
    }
  }, [state, connection, turnSound, solo]);

  // A nudge from the other player, once. The state it falls in is the latest one seen.
  useEffect(() => {
    if (!nudge || nudge.id === seenNudge.current) return;
    seenNudge.current = nudge.id;
    const now = latest.current;
    if (!now || !myMove(now) || !heard(nudge.from, now.you, muted)) return;
    playNudge();
    nudgedRef.current = turnKey(now);
    setNudgedKey(nudgedRef.current);
    setShake((count) => count + 1);
    const words = (now.players[nudge.from]?.name ?? 'The other player') + ' is waiting for you.';
    setSaid((was) => again(was, words));
    if (document.hidden) document.title = titleFor(now, true);
  }, [nudge, muted]);

  // A reaction from the other player, once.
  useEffect(() => {
    if (!reaction || reaction.id === seenReaction.current) return;
    seenReaction.current = reaction.id;
    const now = latest.current;
    if (!now || !heard(reaction.from, now.you, muted)) return;
    playPop();
    setSaid((was) =>
      again(
        was,
        reactionLine(now.players[reaction.from]?.name ?? 'The other player', reaction.reaction)
      )
    );
  }, [reaction, muted]);

  // One timer for the reminder, not a count on a ticking clock: browsers slow those down in a background tab.
  const key = state ? turnKey(state) : '';
  const at = state && connection === 'open' ? reminderAt(state, solo) : null;
  useEffect(() => {
    if (at === null) return;
    const wait = at - (Date.now() + ahead.current);
    if (wait <= 0) return;
    const timer = setTimeout(() => {
      // A device that slept can wake after the turn has gone.
      const left =
        latest.current?.deadline == null
          ? Infinity
          : latest.current.deadline - (Date.now() + ahead.current);
      if (left <= 0) return;
      playReminder();
      setPing((count) => count + 1);
      remindedRef.current = key;
      setRemindedKey(key);
      setSaid(announcement(null, latest.current!, true, solo, left));
    }, wait);
    return () => clearTimeout(timer);
  }, [key, at, solo]);

  return {
    ping,
    reminded: !!state && myMove(state) && remindedKey === key,
    nudged: !!state && myMove(state) && nudgedKey === key,
    shake,
    said,
  };
}
