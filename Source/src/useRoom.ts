// The live connection to a game room.
//
// The hook opens a WebSocket to the room, says who this player is, and keeps
// the latest state the room sent. If the connection drops it tries again; the
// room recognises the player by their secret and gives them their seat back.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomState, ServerMessage } from '../shared/messages';
import { mySecret } from './me';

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
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stopped = false;
    let failures = 0;
    let everOpened = false;
    let retry: ReturnType<typeof setTimeout>;

    function connect() {
      const address = location.origin.replace(/^http/, 'ws') + '/api/rooms/' + code + '/socket';
      const socket = new WebSocket(address);
      socketRef.current = socket;

      socket.onopen = () => {
        failures = 0;
        everOpened = true;
        setConnection('open');
        socket.send(JSON.stringify({ type: 'join', name, secret: mySecret() } satisfies ClientMessage));
      };

      socket.onmessage = (event) => {
        const message = JSON.parse(event.data) as ServerMessage;
        if (message.type === 'state') {
          setState(message.state);
          setClockAhead(message.state.now - Date.now());
          setProblem('');
        } else {
          setProblem(message.message);
        }
      };

      socket.onclose = (event) => {
        if (stopped) return;
        if (event.code === FULL) return setConnection('full');
        if (event.code === REPLACED) return setConnection('replaced');
        if (event.code === EXPIRED) return setConnection('gone');
        failures += 1;
        // A room that never answered does not exist, or no longer does.
        if (!everOpened && failures >= 2) return setConnection('gone');
        setConnection('lost');
        retry = setTimeout(connect, Math.min(5000, 500 * 2 ** failures));
      };
    }

    connect();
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

  return { state, connection, problem, clockAhead, send };
}
