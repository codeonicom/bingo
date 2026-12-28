// What the browser and the room say to each other over the WebSocket. Every
// message is JSON with a "type".
import type { AccountKind, BoardHow, CalledOff, Fill, Result, Seat, TurnSeconds } from './game';
import type { ReactionId } from './reactions';
import type { Board } from './rules';

/** The codes with which the room closes a socket, so the app can tell why it ended. */
export const CLOSE_REPLACED = 4000; // the same player opened the game somewhere else
export const CLOSE_FULL = 4001; // both seats are taken by other players
export const CLOSE_EXPIRED = 4002; // the game was cleared away a day after its last move

/** From the browser to the room. */
export type ClientMessage =
  // ticket: a signed pass from passport.codeoni.com; the room checks it with a public key and, if it is good, seats the player by account.
  | { type: 'join'; name: string; secret: string; ticket?: string }
  // from: 'empty' says the board was built from an empty one, not from the one the room dealt; the room labels the board itself.
  | { type: 'place'; board: Board; from?: 'empty' }
  // A new random board from the room's own generator, at most 20 a round, and a named pattern by its id (shared/patterns.ts).
  | { type: 'jumble' }
  | { type: 'pattern'; id: string }
  | { type: 'call'; number: number }
  | { type: 'rematch' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'more-time' }
  | { type: 'give-up'; callOff?: boolean }
  // Neither is stored or changes the game; the room checks the limits and may drop them (worker/signals.ts).
  | { type: 'nudge' }
  | { type: 'reaction'; id: ReactionId };

/** From the room to the browser. */
export type ServerMessage =
  | { type: 'state'; state: RoomState }
  | { type: 'error'; message: string }
  // Sent to both players. nextAt is when the next nudge to this player can be sent, by the room's clock.
  | { type: 'nudge'; from: Seat; nextAt: number }
  // Sent to both players, only when it was passed on.
  | { type: 'reaction'; from: Seat; id: ReactionId };

/**
 * The whole game as one player may see it. The room sends this again after
 * every change, so the browser never has to work out what happened from a
 * series of small events.
 */
export interface RoomState {
  code: string;
  word: string;
  n: number;
  fill: Fill;
  phase: 'waiting' | 'placing' | 'playing' | 'finished';
  round: number;
  /** Which of the two players this message is for. */
  you: Seat;
  players: [PlayerState | null, PlayerState | null];
  /** Your own board, once it is filled. */
  board: Board | null;
  /** A Build room: the board the room gave you to work from, until you use a board. Yours alone; the other player's is never sent. Null in a Quick room, and for a seat saved before the builder (which starts empty). */
  draft: { board: Board; how: BoardHow; pattern: string | null } | null;
  /** Jumbles you have left this round; 0 in a Quick room. */
  jumblesLeft: number;
  /** The setup clock ran out and your board is the one you were building. */
  boardByClock: boolean;
  /** The other player's board. Only sent when the game is over. */
  opponentBoard: Board | null;
  called: number[];
  /** Who called each of those numbers, in the same order. */
  calledBy: Seat[];
  /** The clock made the latest of those calls, for a player who ran out of time. */
  lastByClock: boolean;
  /** On your turn: the number the clock called for you on your last one, else null. */
  missedNumber: number | null;
  /** Why a game was called off; null for any other, and for one saved before this was kept. */
  calledOff: CalledOff | null;
  /** Whose turn it is, while the game is being played. */
  turn: Seat | null;
  /** When the turn runs out, by the room's clock. */
  deadline: number | null;
  /** How long a turn lasts; 0 is no limit, and then `deadline` is always null. */
  turnSeconds: TurnSeconds;
  /** When the current turn began, by the room's clock. Null when no turn is running, and while a room saved without it is paused. */
  turnStartedAt: number | null;
  /** The room's clock when this was sent, so the browser can correct for its own being off. */
  now: number;
  result: Result | null;
  /** Who paused the game, while it is paused. Then `deadline` is when the pause ends. */
  pause: { by: Seat } | null;
  /** Both players have made their first move of this round. */
  started: boolean;
}

/** What `POST /api/rooms/CODE/status` answers a browser that holds a seat. */
export interface RoomStatus {
  phase: RoomState['phase'];
  /** False while the game is paused. */
  yourTurn: boolean;
  /** The other player's name, or null while nobody has joined. */
  opponent: string | null;
  paused: boolean;
}

/**
 * What `POST /api/rooms/CODE/peek` answers a browser that is about to join, so it is not asked for a name for a game
 * it cannot play. It names nobody. `seat` is 'yours' when this browser already holds a seat.
 */
export interface RoomPeek {
  seat: 'yours' | 'free' | 'taken';
  fill: Fill;
  turnSeconds: TurnSeconds;
}

export interface PlayerState {
  name: string;
  connected: boolean;
  score: number;
  placed: boolean;
  wantsRematch: boolean;
  /** This player has used their pause of the round. */
  pauseUsed: boolean;
  /** Turns this player has lost to the clock this round. Two lose the game. Read a missing value as 0. */
  missed: number;
  /** Which kind of account the player has and its handle. The id is deliberately not sent to the other player. */
  account: { kind: AccountKind; handle: string | null } | null;
}

/**
 * A finished game against the computer, as the browser reports it to the server so it can be counted.
 * Seat 0 is the player. The server trusts it only for counting (worker/computer-report.ts).
 */
export interface ComputerReport {
  id: string;
  startedAt: number;
  word: string;
  boards: [Board, Board];
  called: number[];
  result: Result;
  /**
   * Every board each seat was given or handed in this round, as the browser logged it: the player's (at most 31)
   * and the computer's (one), each ending with the board played. Missing from a tab opened before the builder
   * came to the computer game, whose two played boards are indexed as dealt.
   */
  boardLogs?: [BoardLogged[], BoardLogged[]];
}

/** One board in a computer report: its number as text, how the browser says it was made, and the pattern it says it is. The server checks every word of it. */
export interface BoardLogged {
  rank: string;
  how: BoardHow;
  pattern: string | null;
}
