// The live connection to a game room.
//
// The hook opens a WebSocket to the room, says who this player is, and keeps
// the latest state the room sent. If the connection drops it tries again; the
// room recognises the player by their secret and gives them their seat back.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomState, ServerMessage } from '../shared/messages';
import { getTicket, isBanned, joinMessage } from './account';
import { otherJoined } from './joined';
import { mySecret } from './me';
import { forgetGame, rememberGame } from './rememberedGames';
import { playJoined } from './sound';

export type Connection = 'connecting' | 'open' | 'lost' | 'full' | 'replaced' | 'gone';

// Close codes the room uses (see worker/room.ts).
const REPLACED = 4000;
const FULL = 4001;
const EXPIRED = 4002;

export function useRoom(code: string, name: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [problem, setProblem] = useState('');
  /** How far the room's clock is ahead of this device's, in milliseconds. */
  const [clockAhead, setClockAhead] = useState(0);
  /** The CodeOni Passport said this account may not play. Whether a game is recorded is read from the player's seat. */
  const [banned, setBanned] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);

  // When the other player arrives while this tab is in the background, the tab's title says so until it is looked at.
  useEffect(() => {
    const looked = () => {
      if (!document.hidden) document.title = 'Bingo';
    };
    document.addEventListener('visibilitychange', looked);
    return () => {
      document.removeEventListener('visibilitychange', looked);
      document.title = 'Bingo';
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let failures = 0;
    let everOpened = false;
    let retry: ReturnType<typeof setTimeout>;
    // The state before the one that just arrived. Forgotten on every new connection, so a change while away is not news.
    let previous: RoomState | null = null;

    /** This player has no way back into the game, so the front page stops offering one. */
    function closed(result: 'full' | 'gone') {
      forgetGame(code);
      setConnection(result);
    }

    async function connect() {
      // Ask who this is before every new socket: a ticket is short-lived, and a lost connection may outlast it.
      // The ticket stays in this variable; it is not stored, shown or logged.
      const known = await getTicket(true, name);
      if (stopped) return;
      setBanned(known !== null && isBanned(known));
      const address = location.origin.replace(/^http/, 'ws') + '/api/rooms/' + code + '/socket';
      const socket = new WebSocket(address);
      socketRef.current = socket;

      socket.onopen = () => {
        failures = 0;
        everOpened = true;
        previous = null;
        setConnection('open');
        socket.send(JSON.stringify(joinMessage(name, mySecret(), known)));
      };

      socket.onmessage = (event) => {
        const message = JSON.parse(event.data) as ServerMessage;
        if (message.type === 'state') {
          const next = message.state;
          if (otherJoined(previous, next)) {
            playJoined();
            if (document.hidden) document.title = next.players[next.you === 0 ? 1 : 0]!.name + ' joined - Bingo';
          } else if (previous?.phase === 'placing' && next.phase === 'playing') {
            // Whoever placed their board first has been waiting, and has 15 seconds for a first move.
            playJoined();
            if (document.hidden) document.title = 'Your game has started - Bingo';
          }
          // The front page lists games that are not over; a rematch makes this one one again.
          if (next.phase === 'finished') forgetGame(code);
          else if (!previous || previous.phase === 'finished') rememberGame(code);
          previous = next;
          setState(next);
          setClockAhead(message.state.now - Date.now());
          setProblem('');
        } else {
          setProblem(message.message);
        }
      };

      socket.onclose = (event) => {
        if (stopped) return;
        if (event.code === FULL) return closed('full');
        if (event.code === REPLACED) return setConnection('replaced');
        if (event.code === EXPIRED) return closed('gone');
        failures += 1;
        // A room that never answered does not exist, or no longer does. Its code is kept: it may only have been
        // the network, and the front page finds out for itself.
        if (!everOpened && failures >= 2) return setConnection('gone');
        setConnection('lost');
        retry = setTimeout(() => void connect(), Math.min(5000, 500 * 2 ** failures));
      };
    }

    void connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socketRef.current?.close();
    };
  }, [code, name]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  return { state, connection, problem, clockAhead, send, banned, recordingExpected: true };
}
