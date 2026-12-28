import type { Board } from './rules';

// The words a finished game is described in. They are fixed now so that later
// phases (the lobby, ratings) need no change to what is stored.
export type Mode = 'computer' | 'link' | 'casual' | 'ranked';
export type Reason = 'win' | 'draw' | 'forfeit' | 'resign' | 'abandoned';
export type SeatOutcome = 'win' | 'loss' | 'draw' | 'abandoned';

// What the history routes answer (worker/api.ts). Nothing here names an account id.

export interface StatsLine {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number | null;
  currentStreak: number;
  bestStreak: number;
  avgCallsInWin: number | null;
  lostOnClock: number;
}

// 'deleted' and 'former_guest' are people who are gone, so they have no name to show.
export interface Opponent {
  kind: 'full' | 'guest' | 'computer' | 'none' | 'deleted' | 'former_guest';
  name: string | null;
  handle: string | null;
}

export interface HistoryGame {
  id: string;
  startedAt: number | null;
  finishedAt: number;
  mode: Mode;
  word: string;
  reason: Reason;
  outcome: SeatOutcome;
  calls: number;
  called: number[];
  /** For each of those calls, in order, whether this player made it; null for a game recorded without that. */
  calledByMe: boolean[] | null;
  board: Board | null;
  opponentBoard: Board | null;
  opponent: Opponent;
}

// One person the viewer has played. The key stands in for their account id (which is never sent) and is
// what the games list takes as `vs`. Name, kind and username are as in the latest game between the two.
export interface OpponentSummary {
  key: string;
  name: string | null;
  kind: 'full' | 'guest';
  handle: string | null;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  lastPlayed: number;
}

export interface MeReply {
  player: { name: string; kind: 'guest' | 'full'; handle: string | null };
  people: StatsLine;
  computer: StatsLine;
  /** Games this player abandoned in the last 30 days; an abandoned game is in no other figure. */
  abandonedLast30Days: number;
  opponents: OpponentSummary[];
}

// What the games list can be narrowed to. Each part is optional, and they combine.
export type TypeFilter = 'people' | 'computer';
export interface GamesFilter {
  type?: TypeFilter;
  result?: SeatOutcome;
  vs?: string;
}

// `next` is the `before` value that asks for the page after this one; null when this is the last.
export interface GamesPage {
  games: HistoryGame[];
  next: number | null;
}

// Counted from the viewer's side; null unless the viewer has an account and is not this player.
export interface ProfileReply {
  player: { name: string; handle: string };
  people: StatsLine;
  computer: StatsLine;
  abandonedLast30Days: number;
  headToHead: { wins: number; losses: number; draws: number } | null;
}
