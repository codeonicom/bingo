// One game room. Cloudflare runs one of these per room code and sends every
// player of that room to it, so it is the single place where the game is
// decided. It does four things:
//
//   - keeps the game (shared/game.ts) and saves it after every change,
//   - holds a WebSocket to each player and tells both whenever something changes,
//   - is the clock: an alarm goes off when a turn runs out,
//   - saves a record of each finished game and writes it to the database (retrying until it has it); a game called
//     off leaves no record, only an abandon for the one player charged, written the same way,
//   - saves the boards dealt in each round and writes them too, apart from the records, with a limit on the retries,
//   - deletes itself a day after the last thing happened, once no record is waiting.
//
// Between messages Cloudflare may put the object to sleep while keeping the
// sockets open ("hibernation"). When a message or the alarm wakes it, nothing
// is left in memory, so the game is read back from storage and each socket
// remembers its player's seat in a small note attached to it.
import { DurableObject } from 'cloudflare:workers';
import {
  clearRound,
  type Game,
  join,
  newGame,
  otherSeat,
  peekFor,
  type Seat,
  type Settings,
  stateFor,
  statusFor,
  turnTimedOut,
} from '../shared/game';
import {
  CLOSE_EXPIRED,
  CLOSE_FULL,
  CLOSE_REPLACED,
  type ClientMessage,
  type RoomPeek,
  type RoomStatus,
  type ServerMessage,
} from '../shared/messages';
import { isReaction } from '../shared/reactions';
import { COUNTS_ADDRESS, LIVE_ADDRESS } from '../shared/site';
import type { Env } from './index';
import { settleBoards } from './board-queue';
import { writeWaitingBoards } from './board-flush';
import { keepAbandon } from './abandon-queue';
import { writeWaiting } from './record-flush';
import { applyAction } from './room-action';
import {
  DAY,
  keepRecord,
  mayDelete,
  newSaved,
  nextAlarmAt,
  readSaved,
  type Saved,
  waiting,
} from './saved';
import { nudge, reaction, type SocketNote } from './signals';
import { fingerprint } from './fingerprint';
import { ticketKeyFor } from './ticket-key';
import { verifyTicket } from './ticket-verify';

/** A ticket is about 300 characters; anything far longer is not one, and is not worth checking. */
const MAX_TICKET_LENGTH = 2000;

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
   * so one wake never tries a database that has just failed a second time. Board batches go too, unless `boards` is
   * false: the alarm leaves them while a game is being played, so a turn is never held up by them.
   */
  private async flushIfDue(saved: Saved, withBoards = true): Promise<void> {
    const now = Date.now();
    const records = waiting(saved) && now >= (saved.retryAt ?? 0);
    const boards = withBoards && !!saved.boardBatches?.length && now >= (saved.boardRetryAt ?? 0);
    if (records || boards) await this.flush(saved, records, boards);
  }

  /**
   * Writes the waiting records to the database, oldest first, and takes each off the list only once
   * the database has it. One flush runs at a time; another caller waits its turn. A failure is
   * remembered and the alarm tries again later, so a slow or absent database never touches a game.
   */
  private async flush(saved: Saved, records: boolean, boards: boolean): Promise<void> {
    while (this.flushing) await this.flushing.catch(() => {});
    this.flushing = this.writeWaiting(saved, records, boards).finally(
      () => (this.flushing = undefined)
    );
    await this.flushing;
  }

  /** The records go first, then the board batches, each with a retry state of its own. */
  private async writeWaiting(saved: Saved, records: boolean, boards: boolean): Promise<void> {
    if (records) await writeWaiting(this.env.DB, saved, Date.now, () => this.takeForced());
    if (boards && this.env.DB) await writeWaitingBoards(this.env.DB, saved, Date.now());
    // Not save(): that would count this as activity and push the clean-up day back.
    if (this.saved === saved) {
      await this.ctx.storage.put('room', saved);
      await this.ctx.storage.setAlarm(nextAlarmAt(saved));
    }
  }

  /** For the live test's forced database failure; it is only ever set on a local copy. */
  private async takeForced(): Promise<'before' | 'after' | undefined> {
    const forced = await this.ctx.storage.get<'before' | 'after'>('fail-next-record');
    if (forced) await this.ctx.storage.delete('fail-next-record');
    return forced;
  }

  /**
   * A round is over, finished or called off with the room: its record (or, for a game called off, the abandon of the
   * one player charged) and its boards are kept in the one write that saves the game. The record is made first,
   * from the round's log, which settling then empties.
   */
  private endRound(saved: Saved, now: number): void {
    const hasDatabase = !!this.env.DB;
    keepRecord(saved, now, hasDatabase);
    keepAbandon(saved, now, hasDatabase);
    settleBoards(saved, now, hasDatabase);
  }

  /** For the live test: makes the next database write of a record fail, before or after it is made. Answers only a local copy. */
  async failNextRecord(mode: 'before' | 'after'): Promise<boolean> {
    // A code with no room gets nothing stored: a call must not make a room come into being.
    if (!(await this.load())) return false;
    await this.ctx.storage.put('fail-next-record', mode);
    return true;
  }

  /** Called by the Worker when someone starts a game. False means the code is taken. */
  async create(
    code: string,
    settings: Settings,
    origin: string,
    epoch: number | null
  ): Promise<boolean> {
    if (await this.load()) return false;
    await this.save(newSaved(newGame(code, settings), origin, Date.now(), epoch));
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
    const address = request.headers.get('CF-Connecting-IP');
    if (address) pair[1].serializeAttachment({ seat: null, address } satisfies SocketNote);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /** The network address the socket connected from, kept only in its note. */
  private addressOf(socket: WebSocket): string | undefined {
    return (socket.deserializeAttachment() as SocketNote | null)?.address;
  }

  /** Which seats have an open connection right now. */
  private connectedSeats(): [boolean, boolean] {
    const open = this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN);
    const seats = open.map((socket) => this.seatOf(socket));
    return [seats.includes(0), seats.includes(1)];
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
    const to = otherSeat(from);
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

  /** Tells every connected player how the game stands, each from their own seat. "leaving" is a socket that is closing right now; "only" tells that one socket alone. */
  private tellEveryone(game: Game, leaving?: WebSocket, only?: WebSocket): void {
    const sockets = this.ctx
      .getWebSockets()
      .filter((socket) => socket !== leaving && (!only || socket === only));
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
    let problem: string | null | undefined;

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
        undefined,
        account,
        claims?.merged_from ?? null
      );
      if (typeof seat === 'string') {
        this.send(socket, { type: 'error', message: seat });
        socket.close(CLOSE_FULL, 'full');
        return;
      }
      // One connection per seat: a newer tab takes over from an older one.
      for (const other of this.ctx.getWebSockets())
        if (other !== socket && this.seatOf(other) === seat)
          other.close(CLOSE_REPLACED, 'replaced');
      socket.serializeAttachment({ seat, address: this.addressOf(socket) } satisfies SocketNote);
      problem = null;
    } else {
      const seat = this.seatOf(socket);
      if (seat === null) return;
      if (message.type === 'nudge' || message.type === 'reaction')
        return this.signal(game, seat, socket, message, now);
      problem = await applyAction(saved, message, {
        seat,
        now,
        address: this.addressOf(socket),
        limiter: this.env.ACTION_LIMITER,
        connected: this.connectedSeats(),
      });
      if (problem === undefined) return;
    }

    if (problem) {
      this.send(socket, { type: 'error', message: problem });
      return;
    }
    const finishedNow = !wasFinished && game.phase === 'finished';
    // The record goes into the same write as the final state, so a game is never finished without one.
    if (finishedNow) this.endRound(saved, now);
    await this.save(saved);
    // A jumble or a pattern changes only the sender's own draft: the other player is not told, which would show them
    // when it happened (and clear an error they were being shown). What they are told, "building" or "used", is
    // `placed`, which only `place` changes.
    this.tellEveryone(
      game,
      undefined,
      message.type === 'jumble' || message.type === 'pattern' ? socket : undefined
    );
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

  /** Whether this browser could take a seat, or null when there is no room. It only reads, like `status`. */
  async peek(secret: string): Promise<RoomPeek | null> {
    const saved = await this.load();
    return saved ? peekFor(saved.game, await fingerprint(secret)) : null;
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
      if (finished) this.endRound(saved, Date.now());
      await this.save(saved);
      this.tellEveryone(saved.game);
      if (finished) this.reportFinishedGame(saved);
    }

    // Then the database: records that are due (a new one, or a retry whose time has come), once. Boards wait
    // while a game is being played, unless the room has been idle a day: the turn clock is never delayed by them.
    const now = Date.now();
    const idle = now >= saved.lastActive + DAY;
    await this.flushIfDue(saved, saved.game.phase !== 'playing' || idle);

    if (idle) {
      // A game left half-played is called off, and its round ends there, in the same write (a finished one has
      // already been kept). Not save(): that would count this as activity and push the clean-up day back.
      if (saved.game.phase !== 'finished') {
        clearRound(saved.game);
        this.endRound(saved, now);
        await this.ctx.storage.put('room', saved);
        this.tellEveryone(saved.game);
        await this.flushIfDue(saved);
      }
      if (mayDelete(saved, Date.now())) {
        for (const socket of this.ctx.getWebSockets()) socket.close(CLOSE_EXPIRED, 'expired');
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
