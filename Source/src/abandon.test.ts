import { expect, it } from 'vitest';
import type { PlayerState, RoomState } from '../shared/messages';
import { abandonLine } from './abandon';

const player = (account: PlayerState['account']): PlayerState => ({
  name: 'P',
  connected: true,
  score: 0,
  placed: true,
  wantsRematch: false,
  pauseUsed: false,
  missed: 0,
  account,
});
const state = (by: 0 | 1 | null | undefined, mine = true): RoomState =>
  ({
    you: 0,
    players: [player(mine ? { kind: 'guest', handle: null } : null), player(null)],
    result: { winner: null, reason: 'abandoned', ...(by === undefined ? {} : { by }) },
  }) as RoomState;

it('tells the one player charged that it counts for them', () => {
  expect(abandonLine(state(0))).toBe('This counts as an abandoned game for you.');
});
it('never tells a player who is not charged that it counts against them', () => {
  expect(abandonLine(state(1))).toBe('This does not count against you.');
  expect(abandonLine(state(0, false))).toBe('This does not count against you.'); // no account, nothing to count on
});
it('says plainly that nobody is charged when nobody is, including for a result with no word on it', () => {
  expect(abandonLine(state(null))).toBe('Nobody is charged for this game.');
  expect(abandonLine(state(undefined))).toBe('Nobody is charged for this game.');
});
