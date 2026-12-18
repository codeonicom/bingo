import { expect, it } from 'vitest';
import type { PlayerState, RoomState } from '../shared/messages';
import { canReact, heard, nudgeButton, reactionLine } from './signals';

const player = (name: string, connected = true): PlayerState => ({
  name,
  connected,
  score: 0,
  placed: true,
  wantsRematch: false,
  pauseUsed: false,
  missed: 0,
  account: null,
});
// Ann is seat 0 and this screen's player. It is Bob's turn, which began at 100 seconds, on the room's clock, with a 30-second clock.
const state = (change: Partial<RoomState> = {}): RoomState =>
  ({
    phase: 'playing',
    you: 0,
    turn: 1,
    players: [player('Ann'), player('Bob')],
    called: [7, 12],
    calledBy: [0, 1],
    turnSeconds: 30,
    turnStartedAt: 100_000,
    pause: null,
    ...change,
  }) as RoomState;

it('offers the nudge 15 seconds into their turn, and not before', () => {
  expect(nudgeButton(state(), 114_900, null)).toBe('none');
  expect(nudgeButton(state(), 115_000, null)).toBe('ready');
});

it('offers it after 7 seconds of a first move on the 15-second clock', () => {
  const first = state({ called: [7], calledBy: [0] });
  expect(nudgeButton(first, 106_900, null)).toBe('none');
  expect(nudgeButton(first, 107_000, null)).toBe('ready');
  // with no limit there is no first-move clock
  expect(nudgeButton(state({ ...first, turnSeconds: 0 }), 107_000, null)).toBe('none');
  expect(nudgeButton(state({ ...first, turnSeconds: 0 }), 115_000, null)).toBe('ready');
});

it('offers nothing on my turn, when paused, when not playing, or when the start of the turn is not known', () => {
  expect(nudgeButton(state({ turn: 0 }), 120_000, null)).toBe('none');
  expect(nudgeButton(state({ pause: { by: 1 } }), 120_000, null)).toBe('none');
  expect(nudgeButton(state({ phase: 'finished', turn: null }), 120_000, null)).toBe('none');
  expect(nudgeButton(state({ turnStartedAt: null }), 120_000, null)).toBe('none');
  expect(nudgeButton(state({ turnStartedAt: undefined }), 120_000, null)).toBe('none');
});

it('says they are away instead of offering the button', () => {
  expect(
    nudgeButton(state({ players: [player('Ann'), player('Bob', false)] }), 120_000, null)
  ).toBe('away');
  expect(
    nudgeButton(state({ players: [player('Ann'), player('Bob', false)] }), 110_000, null)
  ).toBe('none');
});

it('rests after my nudge until the room allows the next, in this turn only', () => {
  expect(nudgeButton(state(), 121_000, { at: 120_000, nextAt: 130_000 })).toBe('rest');
  expect(nudgeButton(state(), 130_000, { at: 120_000, nextAt: 130_000 })).toBe('ready');
  // a nudge from the turn before does not count
  expect(nudgeButton(state(), 121_000, { at: 99_000, nextAt: 160_000 })).toBe('ready');
});

it('hears the other player, unless muted, and never counts my own', () => {
  expect(heard(1, 0, false)).toBe(true);
  expect(heard(1, 0, true)).toBe(false);
  expect(heard(0, 0, false)).toBe(false);
});

it('allows a reaction once the other player is there and connected, until after the result', () => {
  expect(canReact(state())).toBe(true);
  expect(canReact(state({ phase: 'placing' }))).toBe(true);
  expect(canReact(state({ phase: 'finished', turn: null }))).toBe(true);
  expect(canReact(state({ phase: 'waiting' }))).toBe(false);
  expect(canReact(state({ players: [player('Ann'), player('Bob', false)] }))).toBe(false);
  expect(canReact(state({ players: [player('Ann'), null] }))).toBe(false);
});

it('writes a reaction for a screen reader', () => {
  expect(reactionLine('Bob', 'tick')).toBe('Bob: Tick tock...');
  expect(reactionLine('Bob', 'clap')).toBe('Bob: Clapping hands');
});
