// The words a finished game is described in. They are fixed now so that later
// phases (the lobby, ratings) need no change to what is stored.
export type Mode = 'computer' | 'link' | 'casual' | 'ranked';
export type Reason = 'win' | 'draw' | 'forfeit' | 'resign' | 'abandoned';
export type SeatOutcome = 'win' | 'loss' | 'draw' | 'abandoned';
