// Pins what the room screen draws, so that moving its pieces into files of their own can be shown to change nothing.
//
// Each piece is rendered to static markup with fixed props and compared with the saved text beside this file
// (__snapshots__/). Nothing here runs an effect or a click, so what it covers is the first picture of each piece:
// the turn bar in every wording, the scores, the invite, the buttons under the board, the match and the whole
// screen, in each of the three themes where a theme changes the markup. The tray of reactions and the "give up?"
// question are only drawn after a click, which needs a browser, so they are not covered.
import { createElement as h, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Result, Seat } from '../shared/game';
import type { PlayerState, RoomState } from '../shared/messages';
import type { Theme } from './look';
import { Controls } from './Controls';
import { Invite } from './Invite';
import { Match } from './Match';
import { Room } from './RoomScreen';
import { Scores } from './Scores';
import { Turn } from './Turn';
import type { ReactionEvent } from './signals';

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

const finished = (result: Result, extra: Partial<RoomState> = {}) =>
  playing({
    phase: 'finished',
    turn: null,
    deadline: null,
    turnStartedAt: null,
    opponentBoard: [...BOARD].reverse(),
    result,
    ...extra,
  });

const calls = (state: RoomState) =>
  state.called.map((number, order) => ({ number, mine: state.calledBy[order] === state.you }));

const bubble = (from: Seat, id: number): ReactionEvent => ({ id, from, reaction: 'clap' });
const attention = { ping: 0, shake: 0, said: '', reminded: false, nudged: false };

const THEMES: Theme[] = ['paper', 'chalk', 'hall'];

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

describe('Scores', () => {
  const scores = (state: RoomState, extra: Partial<Parameters<typeof Scores>[0]> = {}) =>
    show(h(Scores, { state, bubbles: { mine: null, theirs: null }, ...extra }));

  it('draws both players in every theme', () => {
    for (const theme of THEMES) {
      look.theme = theme;
      expect(scores(playing())).toMatchSnapshot(theme);
    }
    look.theme = 'paper';
  });

  it('draws the other states', () => {
    expect(scores(playing({ turn: 1 }))).toMatchSnapshot('their turn');
    expect(scores(playing({ pause: { by: 1 } }))).toMatchSnapshot('paused');
    expect(scores(playing({ players: [player('Ann'), null], phase: 'waiting' }))).toMatchSnapshot(
      'waiting for a second player'
    );
    expect(
      scores(playing({ players: [player('Ann'), player('Bob', { connected: false })] }))
    ).toMatchSnapshot('they are away');
    expect(
      scores(
        playing({
          players: [
            player('Ann', { account: { kind: 'guest', handle: null } }),
            player('Bob', { account: null }),
          ],
        })
      )
    ).toMatchSnapshot('guest and no account');
    expect(scores(playing(), { before: [0, 1] })).toMatchSnapshot('after a call that scored');
    expect(scores(playing(), { before: [1, 2] })).toMatchSnapshot('after a call that did not');
    expect(
      scores(playing({ players: [player('Ann', { score: 7 }), player('Bob', { score: 5 })] }))
    ).toMatchSnapshot('more lines than letters');
    expect(
      scores(playing(), { bubbles: { mine: bubble(0, 3), theirs: bubble(1, 4) } })
    ).toMatchSnapshot('with reactions');
    expect(scores(playing({ you: 1, players: [player('Ann'), player('Bob')] }))).toMatchSnapshot(
      'seen from seat 1'
    );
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

describe('Match', () => {
  const match = (state: RoomState, extra: Partial<Parameters<typeof Match>[0]> = {}) =>
    show(
      h(Match, {
        state,
        calls: calls(state),
        theirName: 'Bob',
        clockAhead: 0,
        attention,
        sent: null,
        bubbles: { mine: null, theirs: null },
        mute,
        send,
        ...extra,
      })
    );
  const challenge = { start: () => {}, starting: false, problem: '' };

  it('draws a game in progress in every theme', () => {
    for (const theme of THEMES) {
      look.theme = theme;
      expect(match(playing())).toMatchSnapshot(theme + ', your turn');
      expect(match(playing({ turn: 1 }))).toMatchSnapshot(theme + ', their turn');
    }
    look.theme = 'paper';
  });

  it('draws the other states of a game in progress', () => {
    expect(match(playing({ pause: { by: 0 } }))).toMatchSnapshot('paused by you');
    expect(match(playing({ called: [], calledBy: [] }))).toMatchSnapshot('nothing called yet');
    expect(match(playing(), { attention: { ...attention, ping: 1 } })).toMatchSnapshot('ping');
    expect(match(playing(), { challenge })).toMatchSnapshot('against the computer');
    expect(
      match(playing({ turn: 1 }), { bubbles: { mine: bubble(0, 3), theirs: bubble(1, 4) } })
    ).toMatchSnapshot('with reactions');
  });

  it('draws the result of every kind of ending in every theme', () => {
    for (const theme of THEMES) {
      look.theme = theme;
      expect(match(finished({ winner: 0, reason: 'win' }))).toMatchSnapshot(theme + ', won');
      expect(match(finished({ winner: 1, reason: 'win' }))).toMatchSnapshot(theme + ', lost');
      expect(match(finished({ winner: null, reason: 'draw' }))).toMatchSnapshot(theme + ', drawn');
    }
    look.theme = 'paper';
    expect(match(finished({ winner: 0, reason: 'resign' }))).toMatchSnapshot('they gave up');
    expect(match(finished({ winner: 1, reason: 'resign' }))).toMatchSnapshot('you gave up');
    expect(match(finished({ winner: 0, reason: 'forfeit' }))).toMatchSnapshot('they ran out');
    expect(match(finished({ winner: 1, reason: 'forfeit' }))).toMatchSnapshot('you ran out');
    expect(match(finished({ winner: null, reason: 'abandoned' }))).toMatchSnapshot('called off');
  });

  it('draws the result against the computer, with the challenge', () => {
    expect(match(finished({ winner: 0, reason: 'win' }), { challenge })).toMatchSnapshot('won');
    expect(match(finished({ winner: 1, reason: 'win' }), { challenge })).toMatchSnapshot('lost');
    expect(
      match(finished({ winner: 1, reason: 'win' }), {
        challenge: { start: () => {}, starting: true, problem: 'No room.' },
      })
    ).toMatchSnapshot('lost, starting a game, with a problem');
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
    expect(screen(playing())).toMatchSnapshot('playing');
    expect(screen(finished({ winner: 0, reason: 'win' }))).toMatchSnapshot('won');
    expect(screen(finished({ winner: 1, reason: 'win' }))).toMatchSnapshot('lost');
    expect(screen(finished({ winner: null, reason: 'draw' }))).toMatchSnapshot('drawn');
  });

  it('draws the banners and notices', () => {
    expect(screen(playing(), { connection: 'lost' })).toMatchSnapshot('connection lost');
    expect(screen(playing(), { problem: 'Not your turn.' })).toMatchSnapshot('a problem');
    expect(screen(guest(playing()))).toMatchSnapshot('not recorded, account unreached');
    expect(screen(guest(playing()), { banned: true })).toMatchSnapshot('not recorded, banned');
    expect(screen(guest(playing()), { recordingExpected: false })).toMatchSnapshot(
      'no recording expected'
    );
    expect(screen(playing(), { reactions: [bubble(0, 1), bubble(1, 2)] })).toMatchSnapshot(
      'with reactions'
    );
    expect(screen(playing(), { reactions: [null, bubble(1, 2)] }, { code: '' })).toMatchSnapshot(
      'with their reaction, as in a game against the computer'
    );
  });

  it('draws a game against the computer', () => {
    const challenge = { start: () => {}, starting: false, problem: '' };
    expect(screen(playing(), {}, { code: '', challenge })).toMatchSnapshot('playing');
    expect(
      screen(finished({ winner: 1, reason: 'win' }), {}, { code: '', challenge })
    ).toMatchSnapshot('lost');
  });

  it('says why a game cannot be played', () => {
    expect(screen(playing(), { connection: 'full' })).toMatchSnapshot('full');
    expect(screen(playing(), { connection: 'replaced' })).toMatchSnapshot('replaced');
    expect(screen(playing(), { connection: 'gone' })).toMatchSnapshot('gone');
  });

  it('draws the whole screen in every theme', () => {
    for (const theme of THEMES) {
      look.theme = theme;
      expect(screen(playing())).toMatchSnapshot(theme + ', playing');
      expect(screen(finished({ winner: 0, reason: 'win' }))).toMatchSnapshot(theme + ', won');
    }
    look.theme = 'paper';
  });
});

// Not covered: the tray of sixteen reactions and the "give up?" question open on a click, and the screen's own
// wrappers (RoomScreen, SoloScreen) wait on the sign-in lookup and open a connection, so they need a browser.
