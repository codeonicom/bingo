// One game between two players, from an empty room to a result and a rematch.
//
// Everything here is plain data and plain functions: no network, no clock and
// no storage. The room (worker/room.ts) keeps a Game, calls one of these
// functions for each thing that happens, saves the result, and tells both
// players. Each function changes the game it is given and returns an error
// message when the action is not allowed.
import type { RoomState } from './messages';
import { type Board, isValidBoard, MAX_SIZE, MIN_SIZE, outcome, type Random, randomBoard, score } from './rules';

export type Seat = 0 | 1;
export type Fill = 'random' | 'manual';
export type Starts = 'creator' | 'opponent' | 'random';

export const TURN_SECONDS = 30;
/** This many turns in a row lost to the clock give the game to the other player. */
export const TIMEOUTS_TO_FORFEIT = 3;
export const NAME_MAX_LENGTH = 200;

export interface Settings {
  word: string;
  fill: Fill;
  starts: Starts;
}

export type AccountKind = 'guest' | 'full';

/** Who the player is on passport.codeoni.com; a player with no account has null. */
export interface PlayerAccount {
  id: string;
  kind: AccountKind;
  handle: string | null;
  /**
   * When the ticket these details came from was issued, in milliseconds. It orders them against other
   * sightings of the same account, so a game finishing after a rename does not put the old name back.
   * Never sent to a browser. A room saved earlier lacks it.
   */
  iat?: number;
}

export interface Player {
  name: string;
  /** A fingerprint of the secret the player's browser keeps. It lets them back into their seat. */
  key: string;
  board: Board | null;
  timeouts: number;
  wantsRematch: boolean;
  /** Optional so a room saved before accounts existed still type-checks; a missing one reads as null. */
  account?: PlayerAccount | null;
}

export interface Result {
  winner: Seat | null;
  reason: 'win' | 'draw' | 'forfeit';
}

export interface Game {
  code: string;
  word: string;
  n: number;
  fill: Fill;
  starts: Starts;
  /** Seat 0 is whoever made the room. */
  players: [Player | null, Player | null];
  phase: 'waiting' | 'placing' | 'playing' | 'finished';
  called: number[];
  /** Who called each of those numbers, in the same order. */
  calledBy: Seat[];
  turn: Seat;
  /** Who had the first turn of this round, so the next round can give it to the other player. */
  firstTurn: Seat;
  /** When the current turn runs out, in milliseconds since 1970. */
  deadline: number | null;
  result: Result | null;
  round: number;
  /** When both seats were first filled in this round, in milliseconds since 1970. Optional so a room saved earlier still reads. */
  startedAt?: number | null;
}

/** Checks what a browser sent when asking for a room, and fills in what it left out. */
export function readSettings(input: unknown): Settings | null {
  const given = (input ?? {}) as Partial<Record<keyof Settings, unknown>>;
  const word = typeof given.word === 'string' ? given.word.toUpperCase() : 'BINGO';
  if (!/^[A-Z]+$/.test(word) || word.length < MIN_SIZE || word.length > MAX_SIZE) return null;
  const fill = given.fill ?? 'random';
  const starts = given.starts ?? 'random';
  if (fill !== 'random' && fill !== 'manual') return null;
  if (starts !== 'creator' && starts !== 'opponent' && starts !== 'random') return null;
  return { word, fill, starts };
}

export function newGame(code: string, settings: Settings): Game {
  return {
    code,
    word: settings.word,
    n: settings.word.length,
    fill: settings.fill,
    starts: settings.starts,
    players: [null, null],
    phase: 'waiting',
    called: [],
    calledBy: [],
    turn: 0,
    firstTurn: 0,
    deadline: null,
    result: null,
    round: 1
  };
}

function cleanName(name: unknown, seat: Seat): string {
  const text = typeof name === 'string' ? name.trim().slice(0, NAME_MAX_LENGTH) : '';
  return text || 'Player ' + (seat + 1);
}

function otherSeat(seat: Seat): Seat {
  return seat === 0 ? 1 : 0;
}

/** Starts the round once both players are here and both boards are filled. */
function startWhenReady(game: Game, now: number, random: Random): void {
  const [first, second] = game.players;
  if (!first || !second) return;
  game.startedAt ??= now;
  if (!first.board || !second.board) {
    game.phase = 'placing';
    return;
  }
  if (game.round === 1) {
    game.firstTurn = game.starts === 'creator' ? 0 : game.starts === 'opponent' ? 1 : random() < 0.5 ? 0 : 1;
  }
  game.turn = game.firstTurn;
  game.phase = 'playing';
  game.deadline = now + TURN_SECONDS * 1000;
}

/**
 * Seats a player. Returns the seat, or an error when the room is full. Rules, in order:
 *  1. Same account id: that account's seat, from any browser. The stored account and name are refreshed by a ticket that is not older.
 *  2. `mergedFrom` (a guest merged into a full account): the seat of the old id moves to the new account.
 *  3. Same browser key: that seat. A seat with no account takes the one given; an account it has is kept.
 *  4. Otherwise the free seat, holding the account (if any); with none free, the room is full.
 * When rule 1 or 2 finds the seat, its key becomes the joining browser's key (unless the other seat
 * already holds that key).
 */
export function join(
  game: Game,
  key: string,
  name: unknown,
  now: number,
  random: Random = Math.random,
  account: PlayerAccount | null = null,
  mergedFrom: string | null = null
): Seat | string {
  // The latest device that proved the account takes over the seat's key. It must be able to
  // reconnect without a ticket when the CodeOni Passport is briefly unreachable; otherwise one
  // network blip would lock the player out ("full"). Not when the other seat holds that key.
  // The account and name are replaced only by a ticket issued no earlier than the one they came from, so a
  // stale tab with an older ticket cannot put an old name or username back. A seat moving to another
  // account (a merge) is always replaced. The name is the ticket's own name when the room has one,
  // cleaned as when a seat is made; an account holder's typed name is never used.
  const claim = (seat: number): Seat => {
    const player = game.players[seat]!;
    if (account && (player.account?.id !== account.id || (account.iat ?? 0) >= (player.account?.iat ?? 0))) {
      player.account = account;
      player.name = cleanName(name, seat as Seat);
    }
    if (game.players[seat === 0 ? 1 : 0]?.key !== key) player.key = key;
    return seat as Seat;
  };
  // Rule 1, another device: an account sits in its own seat from any browser. The stored
  // account is refreshed, since a guest may have signed in and changed kind or handle.
  const own = account ? game.players.findIndex((player) => player?.account?.id === account.id) : -1;
  if (account && own !== -1) return claim(own);
  // Rule 2, a merge: a guest seat moves to the full account the guest was merged into. The
  // ticket carries the old id for the whole session, so this only runs while the old id still
  // holds a seat; once moved, rule 1 answers and nothing changes. A seat of another account
  // is never touched, and when the account already has a seat rule 1 has returned above.
  const merged = account && mergedFrom ? game.players.findIndex((player) => player?.account?.id === mergedFrom) : -1;
  if (account && merged !== -1) return claim(merged);
  // Rule 3, same browser: it gets its seat back. A seat with no account takes the one given
  // (a ticket that arrived late); an account it already has is never replaced.
  const existing = game.players.findIndex((player) => player?.key === key);
  if (existing !== -1) {
    const player = game.players[existing]!;
    if (account && !player.account) player.account = account;
    return existing as Seat;
  }

  // Rule 4: a free seat, holding the account.
  const free = game.players.findIndex((player) => player === null);
  if (free === -1) return 'This game already has two players.';
  const seat = free as Seat;
  game.players[seat] = {
    name: cleanName(name, seat),
    key,
    board: game.fill === 'random' ? randomBoard(game.n, random) : null,
    timeouts: 0,
    wantsRematch: false,
    account
  };
  startWhenReady(game, now, random);
  return seat;
}

/** A player hands in the board they arranged themselves. */
export function place(game: Game, seat: Seat, board: unknown, now: number, random: Random = Math.random): string | null {
  const player = game.players[seat];
  if (!player || game.fill !== 'manual') return 'This game fills the boards for you.';
  if (game.phase !== 'waiting' && game.phase !== 'placing') return 'The game has already started.';
  if (player.board) return 'Your board is already set.';
  if (!isValidBoard(board, game.n)) return 'A board needs every number from 1 to ' + game.n * game.n + ', each once.';
  player.board = board;
  startWhenReady(game, now, random);
  return null;
}

function scores(game: Game): [number, number] {
  const of = (seat: Seat) => {
    const board = game.players[seat]?.board;
    return board ? score(board, game.called, game.n) : 0;
  };
  return [of(0), of(1)];
}

/** Marks the number for both players, then either ends the game or passes the turn. */
function markAndMoveOn(game: Game, number: number, now: number): void {
  game.called.push(number);
  (game.calledBy ??= []).push(game.turn); // a room saved before this list existed has none
  const ended = outcome(scores(game), game.n);
  if (ended) {
    finish(game, ended);
    return;
  }
  game.turn = otherSeat(game.turn);
  game.deadline = now + TURN_SECONDS * 1000;
}

function finish(game: Game, result: Result): void {
  game.phase = 'finished';
  game.result = result;
  game.deadline = null;
}

/** The player whose turn it is calls a number. */
export function call(game: Game, seat: Seat, number: unknown, now: number): string | null {
  if (game.phase !== 'playing') return 'The game is not being played right now.';
  if (game.turn !== seat) return 'It is not your turn.';
  if (!Number.isInteger(number) || (number as number) < 1 || (number as number) > game.n * game.n) return 'That number is not on the board.';
  if (game.called.includes(number as number)) return 'That number has already been called.';
  game.players[seat]!.timeouts = 0;
  markAndMoveOn(game, number as number, now);
  return null;
}

/**
 * The clock ran out on the current turn. A number is called at random for the
 * player who was too slow; after too many of those in a row they lose the game.
 * Returns false when the turn had not actually run out.
 */
export function turnTimedOut(game: Game, now: number, random: Random = Math.random): boolean {
  if (game.phase !== 'playing' || game.deadline === null || now < game.deadline) return false;
  const slow = game.players[game.turn]!;
  slow.timeouts += 1;
  if (slow.timeouts >= TIMEOUTS_TO_FORFEIT) {
    finish(game, { winner: otherSeat(game.turn), reason: 'forfeit' });
    return true;
  }
  const left = Array.from({ length: game.n * game.n }, (_, index) => index + 1).filter((number) => !game.called.includes(number));
  markAndMoveOn(game, left[Math.floor(random() * left.length)], now);
  return true;
}

/**
 * A player asks to play again. When both have asked, a new round starts with
 * the same settings and the first turn goes to the other player.
 */
export function rematch(game: Game, seat: Seat, now: number, random: Random = Math.random): string | null {
  if (game.phase !== 'finished') return 'The game is not over yet.';
  game.players[seat]!.wantsRematch = true;
  if (!game.players.every((player) => player?.wantsRematch)) return null;

  for (const player of game.players) {
    player!.wantsRematch = false;
    player!.timeouts = 0;
    player!.board = game.fill === 'random' ? randomBoard(game.n, random) : null;
  }
  game.called = [];
  game.calledBy = [];
  game.result = null;
  game.round += 1;
  game.startedAt = null;
  game.firstTurn = otherSeat(game.firstTurn);
  startWhenReady(game, now, random);
  return null;
}

/**
 * What one player is told about the game. They never get the other player's
 * board while the game is on, so looking at the messages gives no advantage.
 */
export function stateFor(game: Game, seat: Seat, connected: readonly [boolean, boolean], now: number): RoomState {
  const points = scores(game);
  const opponent = game.players[otherSeat(seat)];
  return {
    code: game.code,
    word: game.word,
    n: game.n,
    fill: game.fill,
    phase: game.phase,
    round: game.round,
    you: seat,
    players: [0, 1].map((index) => {
      const player = game.players[index];
      return player && { name: player.name, connected: connected[index], score: points[index], placed: player.board !== null, wantsRematch: player.wantsRematch, account: player.account ? { kind: player.account.kind, handle: player.account.handle } : null };
    }) as RoomState['players'],
    board: game.players[seat]?.board ?? null,
    opponentBoard: game.phase === 'finished' ? (opponent?.board ?? null) : null,
    called: game.called,
    calledBy: game.calledBy ?? [],
    turn: game.phase === 'playing' ? game.turn : null,
    deadline: game.deadline,
    now,
    result: game.result
  };
}
