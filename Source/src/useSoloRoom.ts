// A game against the computer, played entirely in this browser.
//
// It runs the same rules as a room on the server (shared/game.ts) and gives
// the screen the same things useRoom does, so the screen does not know the
// difference. A game that is not over is kept until the tab closes (soloStore.ts); when it ends it is reported once so
// it counts in the player's stats.
import { useCallback, useEffect, useRef, useState } from 'react';
import { choosePattern, jumble } from '../shared/builder';
import { computerPick } from '../shared/computer';
import {
  COMPUTER,
  computerPlaces,
  endRound,
  PLAYER,
  startComputerGame,
} from '../shared/computer-game';
import {
  call,
  giveUp,
  moreTime,
  pause,
  place,
  rematch,
  resume,
  stateFor,
  turnTimedOut,
} from '../shared/game';
import type { ClientMessage, RoomState } from '../shared/messages';
import { sessionStore } from './builderWork';
import { newGameId, reportComputerGame } from './report';
import { NO_REACTIONS, type NudgeEvent } from './signals';
import { loadSolo, saveSolo } from './soloStore';
import type { Connection } from './useRoom';

const ME = PLAYER;
/** How long the computer "thinks" before it calls, in milliseconds: at least, and at most. */
const THINKING = [700, 1300];

export function useSoloRoom(name: string) {
  // The game, made once on the first render or taken back from where it was kept, for the life of the hook.
  const [{ game, startedAt, id }] = useState(() => {
    const kept = loadSolo(sessionStore());
    if (!kept)
      return { game: startComputerGame(name, Date.now()), startedAt: null, id: newGameId() };
    kept.game.players[ME]!.name = name; // the name may have been changed since the game was kept
    return kept;
  });

  // Each round is reported once (the flag keeps a re-render from sending twice) under an id made when the round is and
  // kept with the game. Its start is when play began, not when the player began building the board.
  const round = useRef({ id, startedAt, reported: false });

  const view = useCallback(
    (): RoomState => structuredClone(stateFor(game, ME, [true, true], Date.now())),
    [game]
  );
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
  }, [state, game, view]);

  useEffect(() => {
    const { id, startedAt } = round.current;
    saveSolo(sessionStore(), { game, startedAt, id });
  }, [state, game]);

  useEffect(() => {
    if (state.phase !== 'finished' || round.current.reported) return;
    round.current.reported = true;
    // Called off: nothing to count, and so no boards to index.
    const report = endRound(game, round.current.id, round.current.startedAt ?? Date.now());
    if (report) void reportComputerGame(report, name);
  }, [state.phase, state.result, game, name]);

  const send = useCallback(
    (message: ClientMessage) => {
      let refused: string | null = null;
      if (message.type === 'jumble') refused = jumble(game, ME, Date.now());
      if (message.type === 'pattern') refused = choosePattern(game, ME, message.id, Date.now());
      if (message.type === 'place')
        refused = place(game, ME, message.board, Date.now(), undefined, message.from === 'empty');
      if (message.type === 'call') refused = call(game, ME, message.number, Date.now());
      if (message.type === 'pause') refused = pause(game, ME, Date.now());
      if (message.type === 'resume') refused = resume(game, ME, Date.now());
      if (message.type === 'more-time') refused = moreTime(game, ME, Date.now());
      if (message.type === 'give-up') refused = giveUp(game, ME, message.callOff);
      if (message.type === 'rematch') {
        rematch(game, COMPUTER, Date.now()); // the computer is always up for another game
        refused = rematch(game, ME, Date.now());
        if (game.phase === 'placing') {
          computerPlaces(game, Date.now()); // a new round: the player builds a board again
          round.current = { id: newGameId(), startedAt: null, reported: false };
        }
      }
      if (game.phase === 'playing' && round.current.startedAt === null)
        round.current.startedAt = Date.now();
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
