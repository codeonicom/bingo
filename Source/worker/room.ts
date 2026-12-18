// One game room. Cloudflare runs one of these per room code and sends every
// player of that room to it, so it is the single place where the game is
// decided. It does four things:
//
//   - keeps the game (shared/game.ts) and saves it after every change,
//   - holds a WebSocket to each player and tells both whenever something changes,
//   - is the clock: an alarm goes off when a turn runs out,
//   - saves a record of each finished game and writes it to the database (retrying until it has it),
//   - deletes itself a day after the last thing happened, once no record is waiting.
//
// Between messages Cloudflare may put the object to sleep while keeping the
// sockets open ("hibernation"). When a message or the alarm wakes it, nothing
// is left in memory, so the game is read back from storage and each socket
// remembers its player's seat in a small note attached to it.
import { DurableObject } from 'cloudflare:workers';
import {
  call,
  type Game,
  giveUp,
  join,
  moreTime,
  newGame,
  pause,
  place,
  rematch,
  resume,
  type Seat,
  type Settings,
  stateFor,
  statusFor,
  turnTimedOut,
} from '../shared/game';
import type { ClientMessage, RoomStatus, ServerMessage } from '../shared/messages';
import { isReaction } from '../shared/reactions';
import type { Env } from './index';
import { writeRecord } from './records-db';
import {
  DAY,
  keepRecord,
  mayDelete,
  newSaved,
  nextAlarmAt,
  readSaved,
  recordFailed,
  recordWritten,
  type Saved,
} from './saved';
import { nudge, reaction, type SocketNote } from './signals';
import { ticketKeyFor } from './ticket-key';
import { verifyTicket } from './ticket-verify';

/** A database that does not answer in this long counts as failed; the record stays and is tried again. */
const WRITE_TIMEOUT_MS = 15_000;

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
  private flushing: Promise<void> | undefined;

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

  /** Saves the game and sets the one alarm for whatever is due first: the turn, a record retry or the clean-up. */
  private async save(saved: Saved): Promise<void> {
    saved.lastActive = Date.now();
    this.saved = saved;
    await this.ctx.storage.put('room', saved);
    await this.ctx.storage.setAlarm(nextAlarmAt(saved));
  }

  /**
   * Writes the waiting records when it is time to: not while the room is waiting out a retry delay,
   * so one wake never tries a database that has just failed a second time.
   */
  private async flushIfDue(saved: Saved): Promise<void> {
    if (saved.pending?.length && Date.now() >= (saved.retryAt ?? 0)) await this.flush(saved);
  }

  /**
   * Writes the waiting records to the database, oldest first, and takes each off the list only once
   * the database has it. One flush runs at a time; another caller waits its turn. A failure is
   * remembered and the alarm tries again later, so a slow or absent database never touches a game.
   */
  private async flush(saved: Saved): Promise<void> {
    while (this.flushing) await this.flushing.catch(() => {});
    this.flushing = this.writeWaiting(saved).finally(() => (this.flushing = undefined));
    await this.flushing;
  }

  private async writeWaiting(saved: Saved): Promise<void> {
    while (saved.pending?.length) {
      const record = saved.pending[0]!;
      try {
        // For the live test's forced database failure; it is only ever set on a local copy.
        const forced = await this.ctx.storage.get<'before' | 'after'>('fail-next-record');
        if (forced) await this.ctx.storage.delete('fail-next-record');
        if (forced === 'before') throw new Error('forced failure');
        if (!this.env.DB) throw new Error('no database');
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>(
          (_, reject) =>
            (timer = setTimeout(() => reject(new Error('database too slow')), WRITE_TIMEOUT_MS))
        );
        try {
          await Promise.race([writeRecord(this.env.DB, record), timeout]);
        } finally {
          clearTimeout(timer);
        }
        if (forced === 'after') throw new Error('forced failure');
        recordWritten(saved, record.id);
      } catch (error) {
        recordFailed(saved, Date.now());
        console.error('game record not written:', error instanceof Error ? error.name : 'unknown');
        break;
      }
    }
    // Not save(): that would count this as activity and push the clean-up day back.
    if (this.saved === saved) {
      await this.ctx.storage.put('room', saved);
      await this.ctx.storage.setAlarm(nextAlarmAt(saved));
    }
  }

  /** For the live test: makes the next database write of a record fail, before or after it is made. Answers only a local copy. */
  async failNextRecord(mode: 'before' | 'after'): Promise<boolean> {
    // A code with no room gets nothing stored: a call must not make a room come into being.
    if (!(await this.load())) return false;
    await this.ctx.storage.put('fail-next-record', mode);
    return true;
  }

  /** Called by the Worker when someone starts a game. False means the code is taken. */
  async create(code: string, settings: Settings, origin: string): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(newSaved(newGame(code, settings), origin, Date.now()));
    return true;
  }

  /** A browser opening its connection. The player says who they are in their first message. */
  async fetch(request: Request): Promise<Response> {
    if (!(await this.load()))
      return Response.json({ error: 'There is no game with that code.' }, { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket')
      return Response.json({ error: 'This address is for the live connection.' }, { status: 426 });

    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private seatOf(socket: WebSocket): Seat | null {
    const note = socket.deserializeAttachment() as SocketNote | null;
    return note ? note.seat : null;
  }

  /**
   * Passes a nudge or a reaction from the player in seat `from` to the other, if the rules in signals.ts allow.
   * It changes and saves nothing about the game and moves no alarm, so it costs no storage write. The limits are
   * kept in the note on the receiving player's socket, which a sender cannot reach.
   */
  private signal(
    game: Game,
    from: Seat,
    socket: WebSocket,
    message: Extract<ClientMessage, { type: 'nudge' | 'reaction' }>,
    now: number
  ): void {
    const to: Seat = from === 0 ? 1 : 0;
    // Only an open socket: one that a newer connection has just replaced stays in the list for a moment while it closes.
    const target = this.ctx
      .getWebSockets()
      .find((other) => this.seatOf(other) === to && other.readyState === WebSocket.OPEN);
    if (message.type === 'nudge') {
      if (!target)
        return this.send(socket, { type: 'error', message: 'The other player is away.' });
      const result = nudge(game, from, target.deserializeAttachment() as SocketNote, now);
      if (typeof result === 'string') return this.send(socket, { type: 'error', message: result });
      if (!result) return;
      target.serializeAttachment(result.note);
      for (const each of [socket, target])
        this.send(each, { type: 'nudge', from, nextAt: result.nextAt });
      return;
    }
    // Both seats are filled in any phase but waiting, the result included.
    if (
      !target ||
      game.phase === 'waiting' ||
      !game.players[0] ||
      !game.players[1] ||
      !isReaction(message.id)
    )
      return;
    const note = reaction(target.deserializeAttachment() as SocketNote, message.id, now);
    if (!note) return;
    target.serializeAttachment(note);
    for (const each of [socket, target])
      this.send(each, { type: 'reaction', from, id: message.id });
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
      if (seat !== null)
        this.send(socket, { type: 'state', state: stateFor(game, seat, connected, now) });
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
    if (typeof message !== 'object' || message === null) return; // JSON that is not a message, such as null or a number

    const { game } = saved;
    const now = Date.now();
    const wasFinished = game.phase === 'finished';
    let problem: string | null;

    if (message.type === 'join') {
      if (typeof message.secret !== 'string' || message.secret.length < 16) return;
      // The ticket is checked here with only a public key, so the room never sees the player's sign-in secret.
      // The key is chosen by the address the room was made from; no key (or the development key on a live
      // address) means no check, and the player is seated by browser secret as before. A bad ticket does the same.
      const ticket =
        typeof message.ticket === 'string' && message.ticket.length <= MAX_TICKET_LENGTH
          ? message.ticket
          : null;
      const key = ticket === null ? undefined : ticketKeyFor(this.env, saved.origin);
      const claims = ticket === null ? null : await verifyTicket(ticket, key, 'bingo', now);
      const account = claims
        ? { id: claims.sub, kind: claims.kind, handle: claims.handle, iat: claims.iat * 1000 }
        : null;
      // The name comes from another service; join() trims and shortens it like any typed name.
      const seat = join(
        game,
        await fingerprint(message.secret),
        claims ? claims.name : message.name,
        now,
        Math.random,
        account,
        claims?.merged_from ?? null
      );
      if (typeof seat === 'string') {
        this.send(socket, { type: 'error', message: seat });
        socket.close(4001, 'full');
        return;
      }
      // One connection per seat: a newer tab takes over from an older one.
      for (const other of this.ctx.getWebSockets())
        if (other !== socket && this.seatOf(other) === seat) other.close(4000, 'replaced');
      socket.serializeAttachment({ seat });
      problem = null;
    } else {
      const seat = this.seatOf(socket);
      if (seat === null) return;
      if (message.type === 'nudge' || message.type === 'reaction')
        return this.signal(game, seat, socket, message, now);
      if (message.type === 'place') problem = place(game, seat, message.board, now);
      else if (message.type === 'call') problem = call(game, seat, message.number, now);
      else if (message.type === 'rematch') problem = rematch(game, seat, now);
      else if (message.type === 'pause') problem = pause(game, seat, now);
      else if (message.type === 'resume') problem = resume(game, seat, now);
      else if (message.type === 'more-time') problem = moreTime(game, seat, now);
      else if (message.type === 'give-up') problem = giveUp(game, seat, message.callOff === true);
      else return;
    }

    if (problem) {
      this.send(socket, { type: 'error', message: problem });
      return;
    }
    const finishedNow = !wasFinished && game.phase === 'finished';
    // The record goes into the same write as the final state, so a game is never finished without one.
    if (finishedNow) keepRecord(saved, now, !!this.env.DB);
    await this.save(saved);
    this.tellEveryone(game);
    if (finishedNow) {
      this.reportFinishedGame(saved);
      await this.flushIfDue(saved);
    }
  }

  /**
   * How the game stands for the browser that holds this secret, or null when it holds no seat or there is
   * no room. It only reads: it saves nothing, moves no alarm and shows nobody as connected.
   */
  async status(secret: string): Promise<RoomStatus | null> {
    const saved = await this.load();
    return saved ? statusFor(saved.game, await fingerprint(secret)) : null;
  }

  /** A player left or lost their connection. The other player is told; the game goes on. */
  async webSocketClose(socket: WebSocket): Promise<void> {
    const saved = await this.load();
    if (saved && this.seatOf(socket) !== null) this.tellEveryone(saved.game, socket);
  }

  async alarm(): Promise<void> {
    const saved = await this.load();
    if (!saved) return;

    // The turn clock goes first and never waits for the database: nothing below runs before it is done.
    if (turnTimedOut(saved.game, Date.now())) {
      const finished = saved.game.phase === 'finished';
      if (finished) keepRecord(saved, Date.now(), !!this.env.DB);
      await this.save(saved);
      this.tellEveryone(saved.game);
      if (finished) this.reportFinishedGame(saved);
    }

    // Then the database: records that are due (a new one, or a retry whose time has come), once.
    await this.flushIfDue(saved);

    const now = Date.now();
    if (now >= saved.lastActive + DAY) {
      // A game left half-played is recorded as abandoned (a finished one already has its record).
      if (saved.game.phase !== 'finished') {
        keepRecord(saved, now, !!this.env.DB);
        await this.flushIfDue(saved);
      }
      if (mayDelete(saved, Date.now())) {
        for (const socket of this.ctx.getWebSockets()) socket.close(4002, 'expired');
        await this.ctx.storage.deleteAll();
        this.saved = null;
        return;
      }
    }
    // Woken early, or a record is still waiting: set the alarm again for the right moment.
    await this.ctx.storage.setAlarm(nextAlarmAt(saved));
  }

  /**
   * Adds one to the public total of games played, shown on codeoni.com. The
   * request carries the name of the total and nothing about the game. It is
   * sent from here, not from a browser, so a player cannot inflate it. A game called off is not counted.
   */
  private reportFinishedGame(saved: Saved): void {
    if (saved.origin !== LIVE_ADDRESS || saved.game.result?.reason === 'abandoned') return;
    const sending = fetch(COUNTS_ADDRESS, {
      method: 'POST',
      // codeoni.com only counts requests that say who is asking, as a browser does.
      headers: {
        Origin: LIVE_ADDRESS,
        'Content-Type': 'text/plain',
        'User-Agent': 'Bingo game room',
      },
      body: JSON.stringify({ name: 'tool:bingo:games' }),
    }).catch(() => {});
    this.ctx.waitUntil(sending);
  }
}
