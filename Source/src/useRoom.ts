// The live connection to a game room.
//
// The hook opens a WebSocket to the room, says who this player is, and keeps
// the latest state the room sent. If the connection drops it tries again; the
// room recognises the player by their secret and gives them their seat back.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomState, ServerMessage } from '../shared/messages';
import { isReaction } from '../shared/reactions';
import { getTicket, isBanned, joinMessage } from './account';
import { mySecret } from './me';
import { forgetGame, rememberGame } from './rememberedGames';
import { type LatestReactions, NO_REACTIONS, type NudgeEvent } from './signals';

export type Connection = 'connecting' | 'open' | 'lost' | 'full' | 'replaced' | 'gone';

/** A refusal of a nudge goes from the screen by itself after this long, if no state has cleared it first. */
const NUDGE_REFUSAL_MS = 4000;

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
  // The latest nudge, and the latest reaction of each player. Each has a number that counts up, so two equal ones in a row are two, and
  // a screen that has seen one does not act on it again. They are not kept across a new page: nothing old is replayed.
  const [nudge, setNudge] = useState<NudgeEvent | null>(null);
  const [reactions, setReactions] = useState<LatestReactions>(NO_REACTIONS);
  const socketRef = useRef<WebSocket | null>(null);
  const counted = useRef(0);
  const aheadRef = useRef(0);
  const nudgedAt = useRef(0);

  useEffect(() => {
    let stopped = false;
    let failures = 0;
    let everOpened = false;
    let retry: ReturnType<typeof setTimeout>;
    // The state before the one that just arrived. Forgotten on every new connection.
    let previous: RoomState | null = null;
    let refusal: ReturnType<typeof setTimeout>;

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
          // The front page lists games that are not over; a rematch makes this one one again.
          if (next.phase === 'finished') forgetGame(code);
          else if (!previous || previous.phase === 'finished') rememberGame(code);
          previous = next;
          setState(next);
          aheadRef.current = message.state.now - Date.now();
          setClockAhead(aheadRef.current);
          clearTimeout(refusal);
          setProblem('');
        } else if (message.type === 'error') {
          setProblem(message.message);
          // A nudge that came a moment early is not worth a message that stays: the next state or a few seconds clear it.
          clearTimeout(refusal);
          if (Date.now() - nudgedAt.current < NUDGE_REFUSAL_MS)
            refusal = setTimeout(() => setProblem(''), NUDGE_REFUSAL_MS);
        } else if (message.type === 'nudge' && typeof message.nextAt === 'number') {
          setNudge({
            id: ++counted.current,
            from: message.from,
            nextAt: message.nextAt,
            at: Date.now() + aheadRef.current,
          });
        } else if (message.type === 'reaction' && isReaction(message.id)) {
          const latest = { id: ++counted.current, from: message.from, reaction: message.id };
          setReactions(([first, second]) =>
            latest.from === 0 ? [latest, second] : [first, latest]
          );
        } // anything else is from a newer room than this page knows, and is ignored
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
      clearTimeout(refusal);
      socketRef.current?.close();
    };
  }, [code, name]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (message.type === 'nudge') nudgedAt.current = Date.now();
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  return {
    state,
    connection,
    problem,
    clockAhead,
    send,
    nudge,
    reactions,
    banned,
    recordingExpected: true,
  };
}
