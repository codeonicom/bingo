import { expect, it } from 'vitest';
import type { PlayerState, RoomState } from '../shared/messages';
import { announcement, reminderAt, titleFor, turnJustStarted, turnKey } from './attention';

const player = (name: string): PlayerState => ({
  name,
  connected: true,
  score: 0,
  placed: true,
  wantsRematch: false,
  pauseUsed: false,
  missed: 0,
  account: null,
});
// Ann is seat 0 and the player this screen is for. Both have moved, 30 seconds are left in her turn, by the room's clock.
const state = (change: Partial<RoomState> = {}): RoomState =>
  ({
    code: 'abc234',
    phase: 'playing',
    round: 1,
    you: 0,
    players: [player('Ann'), player('Bob')],
    called: [7, 12],
    calledBy: [0, 1],
    turn: 0,
    deadline: 130_000,
    now: 100_000,
    result: null,
    pause: null,
    started: true,
    ...change,
  }) as RoomState;
const theirs = (change: Partial<RoomState> = {}) => state({ turn: 1, ...change });
const paused = (change: Partial<RoomState> = {}) => state({ pause: { by: 1 }, ...change });
const after = (change: Partial<RoomState> = {}) =>
  state({ called: [7, 12, 3], calledBy: [0, 1, 1], ...change });

it('has a new key for each call, round and pause', () => {
  const keys = [state(), after(), state({ round: 2 }), paused()].map(turnKey);
  expect(new Set(keys).size).toBe(4);
  expect(turnKey(state())).toBe(turnKey(state({ deadline: 99 })));
});

it('says a turn started when it becomes mine', () => {
  expect(turnJustStarted(theirs(), after())).toBe(true);
});

it('says so when my paused turn goes on', () => {
  expect(turnJustStarted(paused(), state())).toBe(true);
});

it('says so when a round starts with me, or when the last board is placed and I go first', () => {
  const finished = state({ phase: 'finished', turn: null });
  expect(turnJustStarted(finished, state({ round: 2, called: [], calledBy: [] }))).toBe(true);
  expect(
    turnJustStarted(
      state({ phase: 'placing', turn: null, called: [], calledBy: [] }),
      state({ called: [], calledBy: [] })
    )
  ).toBe(true);
});

it('does not say it for the same turn sent again', () => {
  expect(turnJustStarted(state(), state({ deadline: 131_000, now: 101_000 }))).toBe(false);
});

it('does not say it for the first state after loading or reconnecting', () => {
  expect(turnJustStarted(null, state())).toBe(false);
});

it('does not say it while paused, when it is their turn, or when the game is over', () => {
  expect(turnJustStarted(state(), paused({ turn: 0 }))).toBe(false);
  expect(turnJustStarted(state(), theirs({ called: [7, 12, 3], calledBy: [0, 1, 0] }))).toBe(false);
  expect(
    turnJustStarted(
      theirs(),
      state({ phase: 'finished', turn: 0, result: { winner: 0, reason: 'win' } })
    )
  ).toBe(false);
});

it('reminds 15 seconds before a full turn runs out', () => {
  expect(reminderAt(state())).toBe(115_000);
});

it('reminds 8 seconds before a first move runs out, but not against the computer, which allows 30', () => {
  const first = state({ called: [], calledBy: [], deadline: 115_000 });
  expect(reminderAt(first)).toBe(107_000);
  expect(reminderAt(state({ called: [5], calledBy: [1] }))).toBe(122_000);
  expect(reminderAt(state({ called: [], calledBy: [] }), true)).toBe(115_000);
});

it('reminds 15 seconds into a turn of any length, 7 into a first move, from the start the room sent', () => {
  expect(reminderAt(state({ turnStartedAt: 100_000, turnSeconds: 30 }))).toBe(115_000);
  expect(reminderAt(state({ turnStartedAt: 100_000, turnSeconds: 60, deadline: 160_000 }))).toBe(
    115_000
  );
  expect(reminderAt(state({ turnStartedAt: 100_000, turnSeconds: 0, deadline: null }))).toBe(
    115_000
  );
  const first = state({
    called: [],
    calledBy: [],
    turnStartedAt: 100_000,
    turnSeconds: 30,
    deadline: 115_000,
  });
  expect(reminderAt(first)).toBe(107_000);
  // no first-move clock with no limit, nor against the computer
  expect(reminderAt({ ...first, turnSeconds: 0, deadline: null })).toBe(115_000);
  expect(reminderAt(first, true)).toBe(115_000);
});

it('falls back to the deadline when the start is null, and has nothing with no limit', () => {
  expect(reminderAt(state({ turnStartedAt: null }))).toBe(115_000);
  expect(reminderAt(state({ turnStartedAt: null, deadline: null, turnSeconds: 0 }))).toBeNull();
});

it('is the same 30-second reminder as before', () => {
  // a start 30 seconds before the deadline, or none: the same moment
  expect(reminderAt(state({ turnStartedAt: 100_000 }))).toBe(
    reminderAt(state({ turnStartedAt: null }))
  );
  const first = { called: [], calledBy: [], deadline: 115_000 };
  expect(reminderAt(state({ ...first, turnStartedAt: 100_000 }))).toBe(
    reminderAt(state({ ...first, turnStartedAt: null }))
  );
});

it('does not remind when it is not my turn, or paused, finished or without a deadline', () => {
  expect(reminderAt(theirs())).toBeNull();
  expect(reminderAt(paused({ turn: 0 }))).toBeNull();
  expect(reminderAt(state({ phase: 'finished', turn: null }))).toBeNull();
  expect(reminderAt(state({ deadline: null }))).toBeNull();
});

it('does not remind when the time for it has already passed, as after a short pause', () => {
  expect(reminderAt(state({ deadline: 110_000 }))).toBeNull();
  expect(reminderAt(state({ deadline: 115_000 }))).toBe(100_000);
});

it('puts "Your turn" in the title only on my unpaused turn', () => {
  expect(titleFor(state())).toBe('Your turn - Bingo');
  expect(titleFor(theirs())).toBe('Bingo');
  expect(titleFor(paused({ turn: 0 }))).toBe('Bingo');
  expect(titleFor(state({ phase: 'finished', turn: null }))).toBe('Bingo');
  expect(titleFor(state({ phase: 'waiting', turn: null }))).toBe('Bingo');
});

it('says in the title that I was nudged, only on my own unpaused turn', () => {
  expect(titleFor(state(), true)).toBe('You were nudged - Bingo');
  expect(titleFor(theirs(), true)).toBe('Bingo');
  expect(titleFor(paused({ turn: 0 }), true)).toBe('Bingo');
});

it('says what happened in words', () => {
  expect(announcement(theirs(), after())).toBe('Your turn. Bob called 3.');
  // with no limit no first move is called for, so nothing is at stake
  expect(
    announcement(null, state({ called: [7], calledBy: [1], turnSeconds: 0, deadline: null }))
  ).toBe('Your turn. Bob called 7.');
  // what is at stake is said too, as the turn bar shows it
  expect(announcement(null, state({ called: [7], calledBy: [1] }))).toBe(
    'Your turn. Bob called 7. Make your first move, or the game is called off.'
  );
  expect(announcement(null, state({ called: [], calledBy: [] }), false, true)).toBe('Your turn.');
  expect(
    announcement(theirs(), after({ players: [{ ...player('Ann'), missed: 1 }, player('Bob')] }))
  ).toBe('Your turn. Bob called 3. Miss one more and you lose.');
  // Right after the miss, the number that was called for me comes first.
  expect(
    announcement(
      theirs(),
      after({ players: [{ ...player('Ann'), missed: 1 }, player('Bob')], missedNumber: 7 })
    )
  ).toBe(
    'Your turn. You missed a turn, so 7 was called for you. Bob called 3. Miss one more and you lose.'
  );
  expect(announcement(state(), state({ called: [7], calledBy: [0] }), true)).toBe(
    'Still your turn. 15 seconds left.'
  );
  expect(
    announcement(state({ called: [], calledBy: [] }), state({ called: [], calledBy: [] }), true)
  ).toBe('Still your turn. 8 seconds left.');
  // the real time left, or none to say with no limit
  expect(announcement(state(), state(), true, false, 45_000)).toBe(
    'Still your turn. 45 seconds left.'
  );
  expect(
    announcement(state(), state({ deadline: null, turnSeconds: 0 }), true, false, 45_000)
  ).toBe('Still your turn.');
  expect(announcement(state(), theirs({ called: [7, 12, 3], calledBy: [0, 1, 0] }))).toBe(
    "Bob's turn."
  );
  expect(announcement(state(), paused())).toBe('Bob paused the game.');
  expect(announcement(state(), state({ pause: { by: 0 }, turn: 1 }))).toBe('You paused the game.');
  expect(announcement(paused(), state())).toBe('Game resumed. Your turn. Bob called 12.');
  expect(announcement(paused(), theirs())).toBe("Game resumed. Bob's turn.");
});

it('says how the game ended', () => {
  const end = (result: RoomState['result']) => state({ phase: 'finished', turn: null, result });
  expect(announcement(state(), end({ winner: 0, reason: 'win' }))).toBe('You won.');
  expect(announcement(state(), end({ winner: 1, reason: 'win' }))).toBe('You lost.');
  expect(announcement(state(), end({ winner: null, reason: 'draw' }))).toBe('A draw.');
  expect(announcement(state(), end({ winner: null, reason: 'abandoned' }))).toBe(
    'Game called off. Nobody is charged for this game.'
  );
  expect(announcement(state(), end({ winner: null, reason: 'abandoned', by: 1 }))).toBe(
    'Game called off. This does not count against you.'
  );
  expect(announcement(state(), end({ winner: 0, reason: 'resign' }))).toBe('You won. Bob gave up.');
  expect(announcement(state(), end({ winner: 1, reason: 'forfeit' }))).toBe(
    'You lost. You ran out of time twice.'
  );
});
