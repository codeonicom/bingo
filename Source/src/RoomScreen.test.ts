// Pins the first picture of the pieces of the room screen, so that a change to their markup is seen.
//
// Each piece is rendered to static markup with fixed props and compared with the saved text beside this file
// (__snapshots__/). Nothing here runs an effect or a click. It covers the turn bar in every wording, the invite,
// the buttons under the board, and the whole screen in the paper theme for the states that are not a played board:
// connecting, waiting, placing, the connection lost, the notice that a game is not recorded, and the ways a game
// cannot be played.
//
// It is small on purpose. It first stood for the full board, the scores, the match and the result in each of the
// three themes, to show that splitting the screen into files changed no markup; that is done, and those pictures
// repeated the board in every theme, so they were left out. The result wording is tested in Turn.test.ts, and the
// result screen belongs to Result.tsx. The tray of reactions and the "give up?" question are only drawn after a
// click, which needs a browser, so they are not covered.
import { createElement as h, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Seat } from '../shared/game';
import type { PlayerState, RoomState } from '../shared/messages';
import type { Theme } from './look';
import { Controls } from './Controls';
import { Invite } from './Invite';
import { Room } from './RoomScreen';
import { Turn } from './Turn';

// Server rendering has no browser to ask which theme is in use, so the test says.
const look = vi.hoisted(() => ({ theme: 'paper' as Theme }));
vi.mock('./look', async (original) => ({
  ...(await original<typeof import('./look')>()),
  useLook: () => ({ theme: look.theme, mode: 'light' }),
}));

const NOW = 1_000_000;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.stubGlobal('location', { origin: 'https://bingo.test', hostname: 'bingo.test' });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (element: ReactElement) => renderToStaticMarkup(element);
const send = () => {};
const mute = { muted: false, toggle: () => {} };

const BOARD = [
  7, 12, 3, 20, 25, 1, 14, 9, 18, 22, 5, 16, 11, 2, 24, 19, 8, 23, 4, 13, 21, 10, 15, 6, 17,
];

const player = (name: string, extra: Partial<PlayerState> = {}): PlayerState => ({
  name,
  connected: true,
  score: 0,
  placed: true,
  wantsRematch: false,
  pauseUsed: false,
  missed: 0,
  account: { kind: 'full', handle: name.toLowerCase() },
  ...extra,
});

/** A game being played, seen from seat 0: it is my turn, 30 seconds a turn, 20 seconds left, two calls made. */
function playing(extra: Partial<RoomState> = {}): RoomState {
  return {
    code: 'ABC234',
    word: 'BINGO',
    n: 5,
    fill: 'random',
    phase: 'playing',
    round: 1,
    you: 0,
    players: [player('Ann', { score: 1 }), player('Bob', { score: 2 })],
    board: BOARD,
    opponentBoard: null,
    called: [7, 14],
    calledBy: [0, 1],
    turn: 0,
    deadline: NOW + 20_000,
    turnSeconds: 30,
    turnStartedAt: NOW - 10_000,
    now: NOW,
    result: null,
    pause: null,
    started: true,
    ...extra,
  };
}

describe('Turn', () => {
  const turn = (state: RoomState, extra: Partial<Parameters<typeof Turn>[0]> = {}) =>
    show(
      h(Turn, {
        state,
        clockAhead: 0,
        theirName: 'Bob',
        solo: false,
        reminded: false,
        nudged: false,
        sent: null,
        send,
        ...extra,
      })
    );
  const asMissed = (missed: number) =>
    playing({ players: [player('Ann', { missed }), player('Bob')] });

  it('your turn', () => {
    expect(turn(playing())).toMatchSnapshot('after a call');
    expect(turn(playing({ called: [], calledBy: [] }), { solo: true })).toMatchSnapshot(
      'nothing called yet, against the computer'
    );
    expect(turn(playing({ called: [], calledBy: [] }))).toMatchSnapshot('first move');
    expect(turn(playing(), { nudged: true })).toMatchSnapshot('nudged');
    expect(turn(playing(), { reminded: true })).toMatchSnapshot('reminded');
    expect(turn(playing({ turnSeconds: 0, deadline: null }))).toMatchSnapshot('no limit');
    expect(turn(playing({ deadline: NOW + 4_000 }))).toMatchSnapshot('last seconds');
    expect(turn(playing({ deadline: NOW + 90_000, turnSeconds: 60 }))).toMatchSnapshot('a minute');
  });

  it('your turn after a missed one', () => {
    expect(turn(asMissed(1))).toMatchSnapshot('after a call');
    expect(turn(asMissed(1), { nudged: true })).toMatchSnapshot('nudged');
    expect(turn(asMissed(1), { solo: true })).toMatchSnapshot('against the computer');
    expect(
      turn(
        playing({
          called: [],
          calledBy: [],
          players: [player('Ann', { missed: 1 }), player('Bob')],
        }),
        { solo: true }
      )
    ).toMatchSnapshot('nothing called yet');
    expect(
      turn(
        playing({
          called: [],
          calledBy: [],
          players: [player('Ann', { missed: 1 }), player('Bob')],
        })
      )
    ).toMatchSnapshot('first move');
  });

  it('their turn', () => {
    const theirs = { turn: 1 as Seat, calledBy: [1, 0] as Seat[] };
    expect(turn(playing(theirs))).toMatchSnapshot('after a call');
    expect(turn(playing({ ...theirs, called: [], calledBy: [] }))).toMatchSnapshot('first move');
    expect(turn(playing({ ...theirs, called: [], calledBy: [] }), { solo: true })).toMatchSnapshot(
      'nothing called yet, against the computer'
    );
    expect(turn(playing(theirs), { solo: true })).toMatchSnapshot('against the computer');
  });

  it('their turn, with the nudge button', () => {
    const waiting = { turn: 1 as Seat, calledBy: [1, 0] as Seat[], turnStartedAt: NOW - 20_000 };
    expect(turn(playing(waiting))).toMatchSnapshot('ready');
    expect(
      turn(playing(waiting), { sent: { id: 1, from: 0, at: NOW, nextAt: NOW + 9_000 } })
    ).toMatchSnapshot('rest');
    expect(
      turn(playing({ ...waiting, players: [player('Ann'), player('Bob', { connected: false })] }))
    ).toMatchSnapshot('away');
  });

  it('paused', () => {
    expect(turn(playing({ pause: { by: 0 }, deadline: NOW + 100_000 }))).toMatchSnapshot('by you');
    expect(turn(playing({ pause: { by: 1 }, deadline: NOW + 100_000 }))).toMatchSnapshot('by them');
  });
});

describe('Invite', () => {
  it('shows the link and the code', () => {
    expect(show(h(Invite, { code: 'ABC234' }))).toMatchSnapshot();
  });
});

describe('Controls', () => {
  const controls = (state: RoomState, extra: Partial<Parameters<typeof Controls>[0]> = {}) =>
    show(h(Controls, { state, solo: false, mute, theirName: 'Bob', send, ...extra }));

  it('draws the buttons for each kind of game', () => {
    expect(controls(playing())).toMatchSnapshot('between people');
    expect(controls(playing(), { solo: true })).toMatchSnapshot('against the computer');
    expect(controls(playing({ turnSeconds: 0 }))).toMatchSnapshot('no limit');
    expect(controls(playing({ started: false }))).toMatchSnapshot('before both have moved');
    expect(controls(playing({ pause: { by: 0 } }))).toMatchSnapshot('paused');
    expect(
      controls(playing({ players: [player('Ann', { pauseUsed: true }), player('Bob')] }))
    ).toMatchSnapshot('pause used');
    expect(controls(playing(), { mute: { muted: true, toggle: () => {} } })).toMatchSnapshot(
      'muted'
    );
    expect(
      controls(playing({ players: [player('Ann'), player('Bob', { connected: false })] }))
    ).toMatchSnapshot('they are away');
  });
});

describe('Room', () => {
  const room = (
    state: RoomState | null,
    extra: Partial<Parameters<typeof Room>[0]['room']> = {}
  ) => ({
    state,
    connection: 'open' as const,
    problem: '',
    clockAhead: 0,
    send,
    nudge: null,
    reactions: [null, null] as const,
    banned: false,
    recordingExpected: true,
    ...extra,
  });
  const screen = (
    state: RoomState | null,
    extra: Partial<Parameters<typeof Room>[0]['room']> = {},
    props: Partial<Parameters<typeof Room>[0]> = {}
  ) => show(h(Room, { room: room(state, extra), code: 'ABC234', onLeave: () => {}, ...props }));
  const waiting = playing({
    phase: 'waiting',
    players: [player('Ann'), null],
    called: [],
    calledBy: [],
    turn: null,
    deadline: null,
    turnStartedAt: null,
    started: false,
  });
  const guest = (state: RoomState) =>
    ({ ...state, players: [player('Ann', { account: null }), state.players[1]] }) as RoomState;

  it('draws each phase', () => {
    expect(screen(null, { connection: 'connecting' })).toMatchSnapshot('connecting');
    expect(screen(waiting)).toMatchSnapshot('waiting, board filled for you');
    expect(screen({ ...waiting, board: null, fill: 'manual' })).toMatchSnapshot(
      'waiting, placing your own'
    );
    expect(screen({ ...playing(), phase: 'placing', called: [], calledBy: [] })).toMatchSnapshot(
      'placing, your board is set'
    );
  });

  it('draws the banners and notices', () => {
    expect(screen(playing(), { connection: 'lost' })).toMatchSnapshot('connection lost');
    expect(screen(guest(playing()), { banned: true })).toMatchSnapshot('not recorded, banned');
  });

  it('says why a game cannot be played', () => {
    expect(screen(playing(), { connection: 'full' })).toMatchSnapshot('full');
    expect(screen(playing(), { connection: 'replaced' })).toMatchSnapshot('replaced');
    expect(screen(playing(), { connection: 'gone' })).toMatchSnapshot('gone');
  });
});

// Not covered: the tray of sixteen reactions and the "give up?" question open on a click, and the screen's own
// wrappers (RoomScreen, SoloScreen) wait on the sign-in lookup and open a connection, so they need a browser.
