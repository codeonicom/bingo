import { expect, it } from 'vitest';
import type { PlayerState, RoomState } from '../shared/messages';
import { gameStarted, otherJoined } from './joined';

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
const state = (you: 0 | 1, players: RoomState['players']): RoomState =>
  ({ code: 'abc234', you, players }) as RoomState;

it('is true for the player who was alone when the other seat is filled', () => {
  expect(
    otherJoined(state(0, [player('Ann'), null]), state(0, [player('Ann'), player('Bob')]))
  ).toBe(true);
  expect(
    otherJoined(state(1, [null, player('Ann')]), state(1, [player('Bob'), player('Ann')]))
  ).toBe(true);
});

it('is false on the first state after loading or reconnecting', () => {
  expect(otherJoined(null, state(0, [player('Ann'), player('Bob')]))).toBe(false);
});

it('is false for the player who joined, who never saw the other seat empty', () => {
  expect(otherJoined(null, state(1, [player('Ann'), player('Bob')]))).toBe(false);
});

it('is false when nothing changed or the other player only came back', () => {
  expect(otherJoined(state(0, [player('Ann'), null]), state(0, [player('Ann'), null]))).toBe(false);
  expect(
    otherJoined(state(0, [player('Ann'), player('Bob')]), state(0, [player('Ann'), player('Bob')]))
  ).toBe(false);
});

it('says the game has started when the last board is placed', () => {
  const phase = (value: RoomState['phase']) =>
    ({ code: 'abc234', you: 0, phase: value }) as RoomState;
  expect(gameStarted(phase('placing'), phase('playing'))).toBe(true);
  expect(gameStarted(null, phase('playing'))).toBe(false);
  expect(gameStarted(phase('finished'), phase('playing'))).toBe(false);
  expect(gameStarted(phase('playing'), phase('playing'))).toBe(false);
});
