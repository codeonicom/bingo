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
  board: Board | null;
  opponentBoard: Board | null;
  opponent: Opponent;
}

export interface MeReply {
  player: { name: string; kind: 'guest' | 'full'; handle: string | null };
  people: StatsLine;
  computer: StatsLine;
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
  headToHead: { wins: number; losses: number; draws: number } | null;
}
