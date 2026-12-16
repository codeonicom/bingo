// One game room. Cloudflare runs one of these per room code and sends every
// player of that room to it, so it is the single place where the game is
// decided. It does four things:
//
//   - keeps the game (shared/game.ts) and saves it after every change,
//   - holds a WebSocket to each player and tells both whenever something changes,
//   - is the clock: an alarm goes off when a turn runs out,
//   - deletes itself a day after the last thing happened.
//
// Between messages Cloudflare may put the object to sleep while keeping the
// sockets open ("hibernation"). When a message or the alarm wakes it, nothing
// is left in memory, so the game is read back from storage and each socket
// remembers its player's seat in a small note attached to it.
import { DurableObject } from 'cloudflare:workers';
import { call, type Game, join, newGame, place, rematch, type Seat, type Settings, stateFor, turnTimedOut } from '../shared/game';
import type { ClientMessage, ServerMessage } from '../shared/messages';
import type { Env } from './index';
import { newSaved, readSaved, type Saved } from './saved';
import { ticketKeyFor } from './ticket-key';
import { verifyTicket } from './ticket-verify';

const DAY = 24 * 60 * 60 * 1000;

/** A ticket is about 300 characters; anything far longer is not one, and is not worth checking. */
const MAX_TICKET_LENGTH = 2000;

/** Where the live copy runs, and where it reports a finished game. A copy running anywhere else reports nothing. */
const LIVE_ADDRESS = 'https://bingo.codeoni.com';
const COUNTS_ADDRESS = 'https://codeoni.com/api/counts';

/** The secret itself is never kept, only this fingerprint of it. */
async function fingerprint(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class Room extends DurableObject<Env> {
  private saved: Saved | null | undefined;

  private async load(): Promise<Saved | null> {
    if (this.saved === undefined) {
      const read = readSaved(await this.ctx.storage.get('room'));
      this.saved = read ? read.saved : null;
      // Store a newly given id at once, and not through save() (which would move lastActive and the alarm).
      // A sleeping room wakes many times; an id made on each wake and never stored would differ every time.
      if (read?.changed) await this.ctx.storage.put('room', read.saved);
    }
    return this.saved;
  }

  /** Saves the game and sets the alarm for whichever comes first: the end of the turn, or the day the room is cleared. */
  private async save(saved: Saved): Promise<void> {
    saved.lastActive = Date.now();
    this.saved = saved;
    await this.ctx.storage.put('room', saved);
    await this.ctx.storage.setAlarm(saved.game.deadline ?? saved.lastActive + DAY);
  }

  /** Called by the Worker when someone starts a game. False means the code is taken. */
  async create(code: string, settings: Settings, origin: string): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(newSaved(newGame(code, settings), origin, Date.now()));
    return true;
  }

  /** A browser opening its connection. The player says who they are in their first message. */
  async fetch(request: Request): Promise<Response> {
    if (!(await this.load())) return Response.json({ error: 'There is no game with that code.' }, { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return Response.json({ error: 'This address is for the live connection.' }, { status: 426 });

    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private seatOf(socket: WebSocket): Seat | null {
    const note = socket.deserializeAttachment() as { seat: Seat } | null;
    return note ? note.seat : null;
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // The socket closed a moment ago. Its player will get the state when they reconnect.
    }
  }

  /** Tells every connected player how the game stands, each from their own seat. "leaving" is a socket that is closing right now. */
  private tellEveryone(game: Game, leaving?: WebSocket): void {
    const sockets = this.ctx.getWebSockets().filter((socket) => socket !== leaving);
    const seats = sockets.map((socket) => this.seatOf(socket));
    const connected: [boolean, boolean] = [seats.includes(0), seats.includes(1)];
    const now = Date.now();
    sockets.forEach((socket, index) => {
      const seat = seats[index];
      if (seat !== null) this.send(socket, { type: 'state', state: stateFor(game, seat, connected, now) });
    });
  }

  async webSocketMessage(socket: WebSocket, text: string | ArrayBuffer): Promise<void> {
    const saved = await this.load();
    if (!saved || typeof text !== 'string') return;
    let message: ClientMessage;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }

    const { game } = saved;
    const now = Date.now();
    const wasFinished = game.phase === 'finished';
    let problem: string | null;

    if (message.type === 'join') {
      if (typeof message.secret !== 'string' || message.secret.length < 16) return;
      // The ticket is checked here with only a public key, so the room never sees the player's sign-in secret.
      // The key is chosen by the address the room was made from; no key (or the development key on a live
      // address) means no check, and the player is seated by browser secret as before. A bad ticket does the same.
      const ticket = typeof message.ticket === 'string' && message.ticket.length <= MAX_TICKET_LENGTH ? message.ticket : null;
      const key = ticket === null ? undefined : ticketKeyFor(this.env, saved.origin);
      const claims = ticket === null ? null : await verifyTicket(ticket, key, 'bingo', now);
      const account = claims ? { id: claims.sub, kind: claims.kind, handle: claims.handle } : null;
      // The name comes from another service; join() trims and shortens it like any typed name.
      const seat = join(game, await fingerprint(message.secret), claims ? claims.name : message.name, now, Math.random, account, claims?.merged_from ?? null);
      if (typeof seat === 'string') {
        this.send(socket, { type: 'error', message: seat });
        socket.close(4001, 'full');
        return;
      }
      // One connection per seat: a newer tab takes over from an older one.
      for (const other of this.ctx.getWebSockets()) if (other !== socket && this.seatOf(other) === seat) other.close(4000, 'replaced');
      socket.serializeAttachment({ seat });
      problem = null;
    } else {
      const seat = this.seatOf(socket);
      if (seat === null) return;
      if (message.type === 'place') problem = place(game, seat, message.board, now);
      else if (message.type === 'call') problem = call(game, seat, message.number, now);
      else if (message.type === 'rematch') problem = rematch(game, seat, now);
      else return;
    }

    if (problem) {
      this.send(socket, { type: 'error', message: problem });
      return;
    }
    await this.save(saved);
    this.tellEveryone(game);
    if (!wasFinished && game.phase === 'finished') this.reportFinishedGame(saved);
  }

  /** A player left or lost their connection. The other player is told; the game goes on. */
  async webSocketClose(socket: WebSocket): Promise<void> {
    const saved = await this.load();
    if (saved && this.seatOf(socket) !== null) this.tellEveryone(saved.game, socket);
  }

  async alarm(): Promise<void> {
    const saved = await this.load();
    if (!saved) return;
    const now = Date.now();

    if (turnTimedOut(saved.game, now)) {
      await this.save(saved);
      this.tellEveryone(saved.game);
      if (saved.game.phase === 'finished') this.reportFinishedGame(saved);
      return;
    }
    if (now >= saved.lastActive + DAY) {
      for (const socket of this.ctx.getWebSockets()) socket.close(4002, 'expired');
      await this.ctx.storage.deleteAll();
      this.saved = null;
      return;
    }
    // Woken early: set the alarm again for the right moment.
    await this.ctx.storage.setAlarm(saved.game.deadline ?? saved.lastActive + DAY);
  }

  /**
   * Adds one to the public total of games played, shown on codeoni.com. The
   * request carries the name of the total and nothing about the game. It is
   * sent from here, not from a browser, so a player cannot inflate it.
   */
  private reportFinishedGame(saved: Saved): void {
    if (saved.origin !== LIVE_ADDRESS) return;
    const sending = fetch(COUNTS_ADDRESS, {
      method: 'POST',
      // codeoni.com only counts requests that say who is asking, as a browser does.
      headers: { Origin: LIVE_ADDRESS, 'Content-Type': 'text/plain', 'User-Agent': 'Bingo game room' },
      body: JSON.stringify({ name: 'tool:bingo:games' })
    }).catch(() => {});
    this.ctx.waitUntil(sending);
  }
}
