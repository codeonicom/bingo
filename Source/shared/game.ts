// One game between two players, from an empty room to a result and a rematch.
//
// Everything here is plain data and plain functions: no network, no clock and
// no storage. The room (worker/room.ts) keeps a Game, calls one of these
// functions for each thing that happens, saves the result, and tells both
// players. Each function changes the game it is given and returns an error
// message when the action is not allowed.
import { chargedForCallOff, chargedForClear, chargedForFirstMove, type Presence } from './abandon';
import { type BoardLogEntry, logBoard, ROOM_BOARD_CAP } from './board-log';
import {
  ALREADY_STARTED,
  type Draft,
  dealDraft,
  draftOf,
  JUMBLES_PER_ROUND,
  playDrafts,
  resetBuild,
  SETUP_GRACE_MS,
  setupDeadline,
  takeBoard,
} from './builder';
import type { RoomPeek, RoomState, RoomStatus } from './messages';
import { below } from './random';
import { type Board, MAX_SIZE, MIN_SIZE, outcome, type Random, randomBoard, score } from './rules';
import {
  beginRun,
  MOVE_BY_CLOCK,
  type MoveEntry,
  noteMove,
  pauseRun,
  resumeRun,
} from './turn-timing';

export type { BoardHow, BoardLogEntry } from './board-log';

export type Seat = 0 | 1;
export type Fill = 'random' | 'manual';
export type Starts = 'creator' | 'opponent' | 'random';

/** A player's own first move of a round, against another person. If it does not come the game is called off. */
export const FIRST_MOVE_SECONDS = 15;
export const TURN_SECONDS = 30;
/** A player can nudge the other this long into their turn, or this long into a first move on the 15-second clock. */
export const NUDGE_AFTER_SECONDS = 15;
export const FIRST_MOVE_NUDGE_AFTER_SECONDS = 7;
/** This many turns lost to the clock in one round (not in a row) give the game to the other player. */
export const TIMEOUTS_TO_FORFEIT = 2;
/** A pause ends by itself after this long. */
export const PAUSE_SECONDS = 120;
/** After a pause the turn has at least this long left. */
export const RESUME_AT_LEAST_MS = 5000;
export const NAME_MAX_LENGTH = 200;
/** A game's code, in its link and in the box for joining, is this many letters and numbers. */
export const CODE_LENGTH = 6;
/** Which version of the rules a recorded game was played under; raised when a rule changes. */
export const RULES_VERSION = 1;

/** How long a turn lasts. 0 is no limit, and not null, so that a missing value can be told from it. */
export type TurnSeconds = 30 | 60 | 0;

export interface Settings {
  word: string;
  fill: Fill;
  starts: Starts;
  turnSeconds: TurnSeconds;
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
  /** Whether this player has used their one pause of the round. Optional so a room saved earlier still reads. */
  pauseUsed?: boolean;
}

export interface Result {
  /** Null for a draw, and for a game called off ('abandoned'). */
  winner: Seat | null;
  reason: 'win' | 'draw' | 'forfeit' | 'resign' | 'abandoned';
  /**
   * For a game called off: the one seat the abandon counts for (shared/abandon.ts), or null when nobody is charged.
   * Missing in a result saved before this existed, which reads as nobody.
   */
  by?: Seat | null;
}

/** Why a game was called off: the first move did not come in time, a player chose to, or the room was cleared. */
export type CalledOff = 'clock' | 'player' | 'cleared';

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
  /** When the current turn runs out, in milliseconds since 1970. While the game is paused, when the pause ends. Null with no limit. */
  deadline: number | null;
  result: Result | null;
  /** Kept apart from `result`, which goes into records. Optional so a room saved earlier still reads. */
  calledOff?: CalledOff | null;
  round: number;
  /** The seat whose action began play this round: the join, the last board placed or the rematch that made it start. Optional so a room saved earlier still reads; then nobody can be shown to have been present. */
  startedBy?: Seat;
  /** When both seats were first filled in this round, in milliseconds since 1970. Optional so a room saved earlier still reads. */
  startedAt?: number | null;
  /** Who paused the game, and how much of the turn was left then, in milliseconds. Optional so a room saved earlier still reads. */
  pause?: { by: Seat; left: number } | null;
  /** A game against the computer: nobody is waiting, so a first move has no 15-second limit. */
  solo?: boolean;
  /** How long a turn lasts. Optional so a room saved earlier still reads; a missing one reads as 30. */
  turnSeconds?: TurnSeconds;
  /** When the current turn began, in milliseconds since 1970 (see turnStart for a room saved without it). Null when no turn is running. */
  turnStartedAt?: number | null;
  /** The boards dealt or accepted this round, until the room settles them when the round ends (shared/board-log.ts). Optional so a room saved earlier still reads. */
  boardLog?: BoardLogEntry[];
  /** How many boards this room has logged in all, to hold it to its cap. */
  boardsLogged?: number;
  /** One entry per call of this round, in the order of `called` (shared/turn-timing.ts). A round begun before this was kept has fewer. */
  moves?: MoveEntry[];
  /** The running time of the current turn: when the clock last started running, the time run before the last pause, and whether it was paused. */
  turnRunFrom?: number;
  turnRanMs?: number;
  turnPaused?: boolean;
  /**
   * A Build room (`fill: 'manual'`): the board each seat is working from, how many times each has jumbled this round,
   * how many cells the board each handed in differs from its last draft, and which seat's draft the setup clock played
   * (shared/builder.ts). Optional so a room saved before the builder reads as having none.
   */
  drafts?: [Draft | null, Draft | null];
  jumbles?: [number, number];
  edits?: [number | null, number | null];
  byClock?: [boolean, boolean];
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
  const turnSeconds = given.turnSeconds === undefined ? TURN_SECONDS : given.turnSeconds; // not ??, which would turn null into 30
  if (turnSeconds !== 30 && turnSeconds !== 60 && turnSeconds !== 0) return null;
  return { word, fill, starts, turnSeconds };
}

export function newGame(code: string, settings: Settings): Game {
  return {
    code,
    word: settings.word,
    n: settings.word.length,
    fill: settings.fill,
    starts: settings.starts,
    turnSeconds: settings.turnSeconds,
    players: [null, null],
    phase: 'waiting',
    called: [],
    calledBy: [],
    turn: 0,
    firstTurn: 0,
    deadline: null,
    result: null,
    round: 1,
  };
}

function cleanName(name: unknown, seat: Seat): string {
  const text = typeof name === 'string' ? name.trim().slice(0, NAME_MAX_LENGTH) : '';
  return text || 'Player ' + (seat + 1);
}

/** The seat that is not this one. */
export function otherSeat(seat: Seat): Seat {
  return seat === 0 ? 1 : 0;
}

/** A player has made their first move of the round when they have called a number. */
function hasMoved(game: Game, seat: Seat): boolean {
  return (game.calledBy ?? []).includes(seat); // a room saved before this list existed has none
}

/**
 * Whether the player to move is on the 15-second clock of a first move: against a person, before their first
 * call, and with a clock at all. Takes what a browser is told as well as a Game.
 */
export function onFirstMoveClock(game: {
  turn: Seat | null;
  calledBy?: readonly Seat[];
  solo?: boolean;
  turnSeconds?: TurnSeconds;
}): boolean {
  return (
    !game.solo &&
    game.turnSeconds !== 0 &&
    game.turn !== null &&
    !(game.calledBy ?? []).includes(game.turn)
  );
}

/** How long the player to move has, or null with no limit. */
function turnMs(game: Game): number | null {
  const seconds = game.turnSeconds ?? TURN_SECONDS;
  return seconds === 0 ? null : (onFirstMoveClock(game) ? FIRST_MOVE_SECONDS : seconds) * 1000;
}

/** Starts a turn: the deadline (none with no limit) and the start time are set together. */
function beginTurn(game: Game, now: number): void {
  const length = turnMs(game);
  game.deadline = length === null ? null : now + length;
  game.turnStartedAt = now;
  beginRun(game, now);
}

/** When the current turn began. A room saved without it works it out from the deadline; null when that cannot be done (a paused one). */
export function turnStart(game: Game): number | null {
  if (game.turnStartedAt !== undefined) return game.turnStartedAt;
  const length = turnMs(game);
  return game.phase === 'playing' && !game.pause && game.deadline !== null && length !== null
    ? game.deadline - length
    : null;
}

/** When a nudge becomes possible in a turn that began at `turnStartedAt`, by the same clock. */
export function nudgeAt(turnStartedAt: number, firstMoveClock: boolean): number {
  return (
    turnStartedAt + (firstMoveClock ? FIRST_MOVE_NUDGE_AFTER_SECONDS : NUDGE_AFTER_SECONDS) * 1000
  );
}

/** Starts the round once both players are here and both boards are filled. */
function startWhenReady(game: Game, now: number, by: Seat | undefined, random?: Random): void {
  const [first, second] = game.players;
  if (!first || !second) return;
  const justSeated = !game.startedAt;
  game.startedAt ??= now;
  if (!first.board || !second.board) {
    game.phase = 'placing';
    if (justSeated) game.deadline = setupDeadline(game, now); // a Build room's setup clock; null for any other
    return;
  }
  if (game.round === 1) {
    game.firstTurn =
      game.starts === 'creator' ? 0 : game.starts === 'opponent' ? 1 : (below(random, 2) as Seat);
  }
  game.turn = game.firstTurn;
  game.phase = 'playing';
  game.startedBy = by;
  beginTurn(game, now);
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
  random?: Random,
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
    if (
      account &&
      (player.account?.id !== account.id || (account.iat ?? 0) >= (player.account?.iat ?? 0))
    ) {
      player.account = account;
      player.name = cleanName(name, seat as Seat);
    }
    if (game.players[otherSeat(seat as Seat)]?.key !== key) player.key = key;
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
  const merged =
    account && mergedFrom
      ? game.players.findIndex((player) => player?.account?.id === mergedFrom)
      : -1;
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
    account,
  };
  const dealt = game.players[seat]!.board;
  if (dealt) logBoard(game, seat, dealt, 'dealt', null, now);
  else dealDraft(game, seat, now, random); // a Build room: the seat starts from a board it can work on
  startWhenReady(game, now, seat, random);
  return seat;
}

/**
 * A player hands in the board they built. `fromEmpty` is the browser saying it started from an empty board; the label
 * the board is logged under is the server's own (shared/builder.ts).
 */
export function place(
  game: Game,
  seat: Seat,
  board: unknown,
  now: number,
  random?: Random,
  fromEmpty = false
): string | null {
  const player = game.players[seat];
  if (!player || game.fill !== 'manual') return 'This game fills the boards for you.';
  if (game.phase !== 'waiting' && game.phase !== 'placing') return ALREADY_STARTED;
  if (player.board) return 'Your board is already set.';
  const problem = takeBoard(game, seat, board, fromEmpty, now);
  if (problem) return problem;
  startWhenReady(game, now, seat, random);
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
function markAndMoveOn(game: Game, number: number, now: number, byClock = false): void {
  game.called.push(number);
  (game.calledBy ??= []).push(game.turn); // a room saved before this list existed has none
  noteMove(game, game.turn, now, byClock);
  const ended = outcome(scores(game), game.n);
  if (ended) {
    finish(game, ended);
    return;
  }
  game.turn = otherSeat(game.turn);
  beginTurn(game, now);
}

function finish(game: Game, result: Result): void {
  game.phase = 'finished';
  game.result = result;
  game.deadline = null;
  game.turnStartedAt = null;
  game.pause = null;
}

/** The player whose turn it is calls a number. */
export function call(game: Game, seat: Seat, number: unknown, now: number): string | null {
  if (game.phase !== 'playing') return 'The game is not being played right now.';
  if (game.pause) return 'The game is paused.';
  if (game.turn !== seat) return 'It is not your turn.';
  if (!Number.isInteger(number) || (number as number) < 1 || (number as number) > game.n * game.n)
    return 'That number is not on the board.';
  if (game.called.includes(number as number)) return 'That number has already been called.';
  markAndMoveOn(game, number as number, now);
  return null;
}

/** Ends a pause: the turn goes on with the time that was left, and at least 5 seconds. */
function endPause(game: Game, now: number): void {
  game.deadline = now + Math.max(game.pause!.left, RESUME_AT_LEAST_MS);
  game.turnStartedAt = game.deadline - turnMs(game)!; // the time already used still counts; a pause needs a clock
  game.pause = null;
  resumeRun(game, now);
}

/** A player stops the clock for up to 2 minutes, once a round, on either player's turn. */
export function pause(game: Game, seat: Seat, now: number): string | null {
  if (game.phase !== 'playing') return 'The game is not being played right now.';
  if ((game.turnSeconds ?? TURN_SECONDS) === 0) return 'This game has no clock to pause.';
  if (!hasMoved(game, 0) || !hasMoved(game, 1))
    return 'You can pause once you have both made a move.';
  if (game.pause) return 'The game is already paused.';
  const player = game.players[seat]!;
  if (player.pauseUsed) return 'You have already used your pause.';
  player.pauseUsed = true;
  pauseRun(game, now);
  game.pause = { by: seat, left: Math.max(0, (game.deadline ?? now) - now) };
  game.deadline = now + PAUSE_SECONDS * 1000;
  return null;
}

/** The player who paused ends it early. */
export function resume(game: Game, seat: Seat, now: number): string | null {
  if (game.phase !== 'playing' || !game.pause) return 'The game is not paused.';
  if (game.pause.by !== seat) return 'Only the player who paused can resume.';
  endPause(game, now);
  return null;
}

/** The other player gives the pause 2 more minutes, counted from now. */
export function moreTime(game: Game, seat: Seat, now: number): string | null {
  if (game.phase !== 'playing' || !game.pause) return 'The game is not paused.';
  if (game.pause.by === seat) return 'Only the other player can give more time.';
  game.deadline = now + PAUSE_SECONDS * 1000;
  return null;
}

/**
 * A player leaves the game. If both had made a move, or this is a game against the computer and the
 * player had, the other player wins; otherwise the game is called off. It works during a pause.
 * `callOff` is sent by a player who was asked whether to call the game off: if the other player's first
 * move got in just before, they are told so and do not lose a game they never agreed to lose.
 */
export function giveUp(
  game: Game,
  seat: Seat,
  callOff = false,
  presence?: Presence
): string | null {
  if (game.phase !== 'playing') return 'The game is not being played right now.';
  const resigns = game.solo ? hasMoved(game, seat) : hasMoved(game, 0) && hasMoved(game, 1);
  if (resigns && callOff) return 'The game has just started, so it was not called off.';
  if (!resigns) game.calledOff = 'player';
  finish(
    game,
    resigns
      ? { winner: otherSeat(seat), reason: 'resign' }
      : { winner: null, reason: 'abandoned', by: chargedForCallOff(game, seat, presence) }
  );
  return null;
}

/**
 * The clock ran out. In a pause, the pause ends. On a first move against a person, the game is
 * called off. Otherwise a number is called at random for the player who was too slow, and on their
 * second miss of the round they lose the game. Returns false when the clock had not actually run out.
 */
export function turnTimedOut(game: Game, now: number, random?: Random): boolean {
  if (game.phase === 'placing' && game.deadline !== null && now >= game.deadline + SETUP_GRACE_MS) {
    // The setup clock of a Build room: boards still being built are played as they stand, and nobody is charged.
    playDrafts(game, now, random);
    startWhenReady(game, now, undefined, random);
    return true;
  }
  if (game.phase !== 'playing' || game.deadline === null || now < game.deadline) return false;
  if (game.pause) {
    endPause(game, now);
    return true;
  }
  if (!game.solo && !hasMoved(game, game.turn)) {
    game.calledOff = 'clock';
    finish(game, { winner: null, reason: 'abandoned', by: chargedForFirstMove(game) });
    return true;
  }
  const slow = game.players[game.turn]!;
  slow.timeouts += 1;
  if (slow.timeouts >= TIMEOUTS_TO_FORFEIT) {
    finish(game, { winner: otherSeat(game.turn), reason: 'forfeit' });
    return true;
  }
  const left = Array.from({ length: game.n * game.n }, (_, index) => index + 1).filter(
    (number) => !game.called.includes(number)
  );
  markAndMoveOn(game, left[below(random, left.length)], now, true);
  return true;
}

/**
 * The room is cleared with a round that has both players and is not over: the round ends there, called off, and
 * the player it was waiting on is charged. Ending it here means nothing can finish it later, so the same game is
 * never both abandoned and played. A room still waiting for its second player is left as it is: it is not a game.
 */
export function clearRound(game: Game): void {
  if (game.phase !== 'placing' && game.phase !== 'playing') return;
  game.calledOff = 'cleared';
  finish(game, { winner: null, reason: 'abandoned', by: chargedForClear(game) });
}

/** Why a rematch cannot be asked for now, or null. Changes nothing, so a caller can ask before spending a limit. */
export function rematchRefusal(game: Game): string | null {
  if (game.phase !== 'finished') return 'The game is not over yet.';
  // Every round logs at least its two boards, so a room that has logged its cap has no round left to play.
  // A game against the computer is in the browser and logs nothing that is kept, so it has no cap.
  if (!game.solo && (game.boardsLogged ?? 0) + 2 > ROOM_BOARD_CAP)
    return 'This game has dealt all its boards. Start a new game.';
  return null;
}

/**
 * A player asks to play again. When both have asked, a new round starts with
 * the same settings and the first turn goes to the other player.
 */
export function rematch(game: Game, seat: Seat, now: number, random?: Random): string | null {
  const refused = rematchRefusal(game);
  if (refused) return refused;
  game.players[seat]!.wantsRematch = true;
  if (!game.players.every((player) => player?.wantsRematch)) return null;

  for (const player of game.players) {
    player!.wantsRematch = false;
    player!.timeouts = 0;
    player!.pauseUsed = false;
    player!.board = game.fill === 'random' ? randomBoard(game.n, random) : null;
  }
  if (game.fill === 'manual') resetBuild(game);
  game.called = [];
  game.calledBy = [];
  game.moves = [];
  game.result = null;
  game.calledOff = null;
  game.pause = null;
  game.round += 1;
  for (const each of [0, 1] as const) {
    const dealt = game.players[each]!.board;
    if (dealt) logBoard(game, each, dealt, 'dealt', null, now);
    else dealDraft(game, each, now, random);
  }
  game.startedAt = null;
  game.firstTurn = otherSeat(game.firstTurn);
  startWhenReady(game, now, seat, random);
  return null;
}

/** Whether the clock made the latest call. A round with moves missing (saved before they were kept) reads as no. */
function lastByClock(game: Game): boolean {
  const moves = game.moves ?? [];
  return moves.length === game.called.length && ((moves.at(-1)?.[2] ?? 0) & MOVE_BY_CLOCK) !== 0;
}

/** The number the clock called for this player on their last turn, when it is their turn again, else null. */
function missedNumber(game: Game, seat: Seat): number | null {
  const at = game.called.length - 2;
  const moves = game.moves ?? [];
  const missed =
    game.turn === seat &&
    moves.length === game.called.length &&
    game.calledBy?.[at] === seat &&
    ((moves[at]?.[2] ?? 0) & MOVE_BY_CLOCK) !== 0;
  return missed ? game.called[at]! : null;
}

/**
 * What one player is told about the game. They never get the other player's
 * board while the game is on, so looking at the messages gives no advantage.
 */
export function stateFor(
  game: Game,
  seat: Seat,
  connected: readonly [boolean, boolean],
  now: number
): RoomState {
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
      return (
        player && {
          name: player.name,
          connected: connected[index],
          score: points[index],
          placed: player.board !== null,
          wantsRematch: player.wantsRematch,
          pauseUsed: player.pauseUsed ?? false,
          missed: player.timeouts ?? 0,
          account: player.account
            ? { kind: player.account.kind, handle: player.account.handle }
            : null,
        }
      );
    }) as RoomState['players'],
    board: game.players[seat]?.board ?? null,
    draft: draftOf(game, seat),
    jumblesLeft: game.fill === 'manual' ? JUMBLES_PER_ROUND - (game.jumbles?.[seat] ?? 0) : 0,
    boardByClock: game.byClock?.[seat] ?? false,
    opponentBoard: game.phase === 'finished' ? (opponent?.board ?? null) : null,
    called: game.called,
    calledBy: game.calledBy ?? [],
    lastByClock: lastByClock(game),
    missedNumber: missedNumber(game, seat),
    calledOff: game.calledOff ?? null,
    turn: game.phase === 'playing' ? game.turn : null,
    deadline: game.deadline,
    turnSeconds: game.turnSeconds ?? TURN_SECONDS,
    turnStartedAt: turnStart(game),
    now,
    result: game.result,
    pause: game.pause ? { by: game.pause.by } : null,
    started: hasMoved(game, 0) && hasMoved(game, 1),
  };
}

/** What a browser holding this key is told before it joins: whether there is a seat, and the kind of game. */
export function peekFor(game: Game, key: string): RoomPeek {
  const yours = game.players.some((player) => player?.key === key);
  return {
    seat: yours ? 'yours' : game.players.some((player) => player === null) ? 'free' : 'taken',
    fill: game.fill,
    turnSeconds: game.turnSeconds ?? TURN_SECONDS,
  };
}

/**
 * How the game stands for the browser that holds this key, asked without connecting. Null when the key
 * holds no seat. Nothing is changed. While the game is paused nobody is to move.
 */
export function statusFor(game: Game, key: string): RoomStatus | null {
  const seat = game.players.findIndex((player) => player?.key === key);
  if (seat === -1) return null;
  return {
    phase: game.phase,
    yourTurn: game.phase === 'playing' && game.turn === seat && !game.pause,
    opponent: game.players[otherSeat(seat as Seat)]?.name ?? null,
    paused: !!game.pause,
  };
}
