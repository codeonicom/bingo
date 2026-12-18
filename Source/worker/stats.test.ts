import { describe, expect, it } from 'vitest';
import type { Reason, SeatOutcome } from '../shared/history';
import { statsLine } from './stats';

const row = (
  outcome: SeatOutcome,
  calls = 10,
  reason: Reason = outcome === 'draw' ? 'draw' : 'win'
) => ({ outcome, reason, calls });

describe('statsLine', () => {
  it('counts a mixed run of games', () => {
    expect(
      statsLine([
        row('win', 12),
        row('win', 14),
        row('loss', 9, 'forfeit'),
        row('draw', 20),
        row('win', 10),
        row('abandoned', 3, 'abandoned'),
      ])
    ).toEqual({
      played: 5,
      wins: 3,
      losses: 1,
      draws: 1,
      winRate: 0.6,
      currentStreak: 1,
      bestStreak: 2,
      avgCallsInWin: 12,
      lostOnClock: 1,
    });
  });

  it('shows nothing yet for no games', () =>
    expect(statsLine([])).toEqual({
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      winRate: null,
      currentStreak: 0,
      bestStreak: 0,
      avgCallsInWin: null,
      lostOnClock: 0,
    }));

  it('ends a streak with a draw', () =>
    expect(statsLine([row('win'), row('win'), row('draw'), row('win')]).bestStreak).toBe(2));

  it('ends a streak with a loss, and a trailing loss leaves no current streak', () => {
    const line = statsLine([row('win'), row('win'), row('win'), row('loss', 5, 'resign')]);
    expect(line).toMatchObject({ bestStreak: 3, currentStreak: 0, lostOnClock: 0 });
  });

  it('does not let an abandoned game break a streak or count at all', () => {
    expect(statsLine([row('win'), row('abandoned', 1, 'abandoned'), row('win')])).toMatchObject({
      played: 2,
      currentStreak: 2,
    });
  });
});
