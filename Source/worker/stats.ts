// A player's numbers, worked out from their games. Pure, so it is tested without a database.
import type { Reason, SeatOutcome, StatsLine } from '../shared/history';

/** `rows` are one player's games, oldest first. A game that was abandoned never counts. */
export function statsLine(
  rows: readonly { outcome: SeatOutcome; reason: Reason; calls: number }[]
): StatsLine {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let lostOnClock = 0;
  let callsInWins = 0;
  let current = 0;
  let best = 0;

  for (const row of rows) {
    if (row.outcome === 'abandoned') continue;
    if (row.outcome === 'win') {
      wins++;
      callsInWins += row.calls;
      current++;
      best = Math.max(best, current);
      continue;
    }
    if (row.outcome === 'loss') {
      losses++;
      if (row.reason === 'forfeit') lostOnClock++;
    } else {
      draws++;
    }
    current = 0;
  }

  const played = wins + losses + draws;
  return {
    played,
    wins,
    losses,
    draws,
    winRate: played === 0 ? null : wins / played,
    currentStreak: current,
    bestStreak: best,
    avgCallsInWin: wins === 0 ? null : callsInWins / wins,
    lostOnClock,
  };
}
