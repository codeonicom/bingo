// A game against the computer, played entirely in this browser.
//
// It runs the same rules as a room on the server (shared/game.ts) and gives
// the screen the same things useRoom does, so the screen does not know the
// difference. Nothing is kept after the page closes; when a game ends it is reported once so it counts in the player's stats.
import { useCallback, useEffect, useRef, useState } from 'react';
import { computerPick } from '../shared/computer';
import { type Game, call, join, newGame, rematch, stateFor, turnTimedOut } from '../shared/game';
import type { ClientMessage, RoomState } from '../shared/messages';
import { computerReportFor, reportComputerGame } from './report';
import type { Connection } from './useRoom';

const ME = 0;
const COMPUTER = 1;
/** How long the computer "thinks" before it calls, in milliseconds: at least, and at most. */
const THINKING = [700, 1300];

function start(name: string): Game {
  const game = newGame('solo', { word: 'BINGO', fill: 'random', starts: 'random' });
  join(game, 'me', name, Date.now());
  join(game, 'computer', 'Computer', Date.now());
  return game;
}

export function useSoloRoom(name: string) {
  const gameRef = useRef<Game | null>(null);
  gameRef.current ??= start(name);
  const game = gameRef.current;

  // Each round has its own id, so the server counts it once; the ids already reported keep a re-render from sending twice.
  const round = useRef({ id: crypto.randomUUID(), startedAt: Date.now() });
  const reported = useRef(new Set<string>());

  const view = useCallback((): RoomState => structuredClone(stateFor(game, ME, [true, true], Date.now())), [game]);
  const [state, setState] = useState(view);
  const [problem, setProblem] = useState('');

  // Whenever the game changes: the computer's move, or the end of the player's 30 seconds.
  useEffect(() => {
    if (state.phase !== 'playing') return;
    const computersTurn = state.turn === COMPUTER;
    const wait = computersTurn ? THINKING[0] + Math.random() * (THINKING[1] - THINKING[0]) : state.deadline! - Date.now();
    const timer = setTimeout(() => {
      if (computersTurn) call(game, COMPUTER, computerPick(game.players[COMPUTER]!.board!, game.called, game.n), Date.now());
      else turnTimedOut(game, Date.now());
      setState(view());
    }, wait);
    return () => clearTimeout(timer);
  }, [state, game, view]);

  useEffect(() => {
    if (state.phase !== 'finished' || reported.current.has(round.current.id)) return;
    reported.current.add(round.current.id);
    void reportComputerGame(computerReportFor(game, round.current.id, round.current.startedAt), name);
  }, [state.phase, game, name]);

  const send = useCallback(
    (message: ClientMessage) => {
      let refused: string | null = null;
      if (message.type === 'call') refused = call(game, ME, message.number, Date.now());
      if (message.type === 'rematch') {
        rematch(game, COMPUTER, Date.now()); // the computer is always up for another game
        refused = rematch(game, ME, Date.now());
        if (game.phase === 'playing') round.current = { id: crypto.randomUUID(), startedAt: Date.now() };
      }
      setProblem(refused ?? '');
      setState(view());
    },
    [game, view]
  );

  return { state, connection: 'open' as Connection, problem, clockAhead: 0, send, banned: false, recordingExpected: false };
}
