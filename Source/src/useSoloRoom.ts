// A game against the computer, played entirely in this browser.
//
// It runs the same rules as a room on the server (shared/game.ts) and gives
// the screen the same things useRoom does, so the screen does not know the
// difference. Nothing is kept after the page closes; when a game ends it is reported once so it counts in the player's stats.
import { useCallback, useEffect, useRef, useState } from 'react';
import { computerPick } from '../shared/computer';
import {
  type Game,
  call,
  giveUp,
  join,
  moreTime,
  newGame,
  pause,
  rematch,
  resume,
  stateFor,
  turnTimedOut,
} from '../shared/game';
import type { ClientMessage, RoomState } from '../shared/messages';
import { computerReportFor, newGameId, reportComputerGame } from './report';
import { NO_REACTIONS, type NudgeEvent } from './signals';
import type { Connection } from './useRoom';

const ME = 0;
const COMPUTER = 1;
/** How long the computer "thinks" before it calls, in milliseconds: at least, and at most. */
const THINKING = [700, 1300];

function start(name: string): Game {
  // 30 seconds, always: the timer below would fire again and again with no deadline.
  const game = newGame('solo', {
    word: 'BINGO',
    fill: 'random',
    starts: 'random',
    turnSeconds: 30,
  });
  game.solo = true; // before the players join: the first turn has no 15-second limit
  join(game, 'me', name, Date.now());
  join(game, 'computer', 'Computer', Date.now());
  return game;
}

export function useSoloRoom(name: string) {
  const gameRef = useRef<Game | null>(null);
  gameRef.current ??= start(name);
  // eslint-disable-next-line react-hooks/refs -- the game is created once, on first render, and kept in a ref for the life of the hook
  const game = gameRef.current;

  // Each round is reported once (the flag keeps a re-render from sending twice) under an id made when it is reported.
  // eslint-disable-next-line react-hooks/purity -- the round start time is read once, on first render, when the ref is created
  const round = useRef({ startedAt: Date.now(), reported: false });

  const view = useCallback(
    (): RoomState => structuredClone(stateFor(game, ME, [true, true], Date.now())),
    [game]
  );
  // eslint-disable-next-line react-hooks/refs -- the initial state is built once from the game that was just created; the callback only reads the game
  const [state, setState] = useState(view);
  const [problem, setProblem] = useState('');

  // Whenever the game changes: the computer's move, or the end of the clock (a turn, or a pause: the deadline is then the pause's end).
  useEffect(() => {
    if (state.phase !== 'playing') return;
    const computersTurn = state.turn === COMPUTER && !state.pause; // the computer waits out a pause
    const wait = computersTurn
      ? THINKING[0] + Math.random() * (THINKING[1] - THINKING[0])
      : state.deadline! - Date.now();
    const timer = setTimeout(() => {
      if (computersTurn)
        call(
          game,
          COMPUTER,
          computerPick(game.players[COMPUTER]!.board!, game.called, game.n),
          Date.now()
        );
      else turnTimedOut(game, Date.now());
      setState(view());
    }, wait);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/refs -- the timer is re-armed on every state change as intended; the game held in the ref never changes after the first render
  }, [state, game, view]);

  useEffect(() => {
    if (state.phase !== 'finished' || round.current.reported) return;
    round.current.reported = true;
    if (state.result?.reason === 'abandoned') return; // called off: nothing to count
    void reportComputerGame(computerReportFor(game, newGameId(), round.current.startedAt), name);
  }, [state.phase, state.result, game, name]);

  const send = useCallback(
    (message: ClientMessage) => {
      let refused: string | null = null;
      if (message.type === 'call') refused = call(game, ME, message.number, Date.now());
      if (message.type === 'pause') refused = pause(game, ME, Date.now());
      if (message.type === 'resume') refused = resume(game, ME, Date.now());
      if (message.type === 'more-time') refused = moreTime(game, ME, Date.now());
      if (message.type === 'give-up') refused = giveUp(game, ME, message.callOff);
      if (message.type === 'rematch') {
        rematch(game, COMPUTER, Date.now()); // the computer is always up for another game
        refused = rematch(game, ME, Date.now());
        if (game.phase === 'playing') round.current = { startedAt: Date.now(), reported: false };
      }
      setProblem(refused ?? '');
      setState(view());
    },
    [game, view]
  );

  return {
    state,
    connection: 'open' as Connection,
    problem,
    clockAhead: 0,
    send,
    nudge: null as NudgeEvent | null,
    reactions: NO_REACTIONS,
    banned: false,
    recordingExpected: false,
  };
}
