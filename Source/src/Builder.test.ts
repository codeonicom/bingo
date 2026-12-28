// The board builder's screens, drawn to static markup in each state, and the pieces that decide what it does:
// swapping, placing from empty, keys, what is said aloud, the board kept for a refresh, and the board the board index
// page reads back. Nothing here runs a click or a timer: what a click does is each function's own test below.
import { createElement as h, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATTERNS, patternBoard } from '../shared/patterns';
import { rankOf } from '../shared/rank';
import type { PlayerState, RoomState } from '../shared/messages';
import type { Theme } from './look';
import { lastBoardRank, LAST_BOARD, rememberLastBoard } from './boards';
import { BoardSet } from './BoardSet';
import {
  cellName,
  draftSaid,
  emptyCells,
  fillRest,
  isFull,
  nextNumber,
  pickedSaid,
  placeNext,
  swapCells,
  swapSaid,
  isDraftPattern,
  tapOn,
  target,
} from './builderBoard';
import { clockNotice } from './clockNotice';
import { clearWork, loadWork, saveWork } from './builderWork';
import { Builder, type BuilderProps } from './Builder';
import { PatternPicker } from './PatternPicker';
import { Ways } from './Ways';

const look = vi.hoisted(() => ({ theme: 'paper' as Theme }));
vi.mock('./look', async (original) => ({
  ...(await original<typeof import('./look')>()),
  useLook: () => ({ theme: look.theme, mode: 'light' }),
}));

const NOW = 1_000_000;
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterAll(() => vi.useRealTimers());

const show = (element: ReactElement) => renderToStaticMarkup(element);
const BOARD = [
  7, 12, 3, 20, 25, 1, 14, 9, 18, 22, 5, 16, 11, 2, 24, 19, 8, 23, 4, 13, 21, 10, 15, 6, 17,
];
const base: BuilderProps = {
  n: 5,
  draft: { board: BOARD, how: 'dealt', pattern: null },
  jumblesLeft: 20,
  deadline: null,
  clockAhead: 0,
  clockWaits: false,
  other: null,
  problem: '',
  onJumble: () => {},
  onPattern: () => {},
  onUse: () => {},
};
const builder = (extra: Partial<BuilderProps> = {}) => show(h(Builder, { ...base, ...extra }));
const cells = (markup: string) => [...markup.matchAll(/data-cell="(\d+)"/g)].length;

describe('the builder', () => {
  it('draws the dealt board as 25 squares named by place, with the tools and the nine patterns', () => {
    const markup = builder();
    expect(cells(markup)).toBe(25);
    expect(markup).toContain('aria-label="row 1, column 1: 7"');
    expect(markup).toContain('aria-label="row 5, column 5: 17"');
    expect(markup.match(/tabindex="0"/g)).toHaveLength(1); // one tab stop on the board
    expect(markup).toContain('Dealt for you.');
    expect(markup).toContain('Jumble <small>20 left</small>');
    expect(markup).toContain('Use this board');
    for (const pattern of PATTERNS) expect(markup).toContain(pattern.name);
    expect(markup).toMatch(/Board no\. .*of.*15,/);
  });

  it('keeps the board square, one size whatever it holds', () => {
    const markup = builder();
    expect(markup).toContain('--n:5');
    expect(markup).toContain('role="group"');
  });

  it('offers a pattern only for a size it exists for', () => {
    const picker = (n: number) =>
      show(h(PatternPicker, { n, current: emptyCells(n), onPick: () => {} }));
    expect(picker(5).match(/class="pattern"/g)).toHaveLength(9);
    const four = picker(4);
    expect(four.match(/class="pattern"/g)).toHaveLength(7); // no Big Bang (odd sizes only) and no Gallop (no tour)
    expect(four).not.toContain('Big Bang');
    expect(four).not.toContain('Gallop');
    expect(builder({ n: 4, draft: null })).toMatch(/--n:4/);
  });

  it('gives each pattern its name, its description for a screen reader, and a picture', () => {
    const markup = show(h(PatternPicker, { n: 5, current: emptyCells(5), onPick: () => {} }));
    for (const pattern of PATTERNS) {
      expect(markup).toContain('<span class="name">' + pattern.name + '</span>');
      expect(markup).toContain(pattern.description.replace(/'/g, '&#x27;'));
    }
    expect(markup.match(/<svg/g)).toHaveLength(9);
    expect(markup).toContain('aria-hidden="true"');
  });

  it('shows the pattern the board is exactly as chosen, and says what it is', () => {
    const snake = patternBoard('snake', 5)!;
    const picker = show(h(PatternPicker, { n: 5, current: snake, onPick: () => {} }));
    expect(picker.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(picker).toMatch(/aria-pressed="true"[^>]*>(?:(?!<button).)*Snake/s);
    const markup = builder({ draft: { board: snake, how: 'pattern', pattern: 'snake' } });
    expect(markup).toContain(
      'Snake. Row by row, each row running the opposite way to the one above.'
    );
  });

  it('says how the board was made', () => {
    expect(draftSaid({ how: 'dealt', pattern: null }, 20).shown).toBe('Dealt for you.');
    expect(draftSaid({ how: 'jumbled', pattern: null }, 19).shown).toBe(
      'Jumbled. 19 jumbles left.'
    );
    expect(draftSaid({ how: 'jumbled', pattern: null }, 1).shown).toBe('Jumbled. 1 jumble left.');
    expect(draftSaid({ how: 'jumbled', pattern: null }, 0).shown).toBe('Jumbled. No jumbles left.');
    expect(draftSaid(null, 20).shown).toContain('place 1');
  });

  it("turns Jumble off when none are left, and shows the room's refusal where the player is looking", () => {
    const none = builder({
      jumblesLeft: 0,
      problem: 'No jumbles left. Swap cells or pick a pattern.',
    });
    expect(none).toMatch(/<button[^>]*disabled=""[^>]*>Jumble <small>0 left<\/small>/);
    expect(none).toContain('class="talk refused"');
    expect(none).toContain('role="alert"');
    expect(none).toContain('No jumbles left. Swap cells or pick a pattern.');
    expect(builder()).toContain('class="talk"');
  });
});

describe('the builder with the setup clock', () => {
  const clock = (seconds: number, extra: Partial<BuilderProps> = {}) =>
    builder({ deadline: NOW + seconds * 1000, ...extra });

  it('counts down and says what happens at the end', () => {
    const markup = clock(42);
    expect(markup).toContain('role="timer"');
    expect(markup).toContain('<b class="time">42s</b>');
    expect(markup).toContain('When time runs out you play the board you see.');
    expect(clock(75)).toContain('1:15');
  });

  it('marks the last ten seconds, and shows 0s rather than a negative time', () => {
    expect(clock(8)).toContain('class="setup low"');
    expect(clock(40)).toContain('class="setup"');
    expect(clock(-5)).toContain('<b class="time">0s</b>');
  });

  it('allows for a room clock ahead of this one', () => {
    expect(clock(30, { clockAhead: 10_000 })).toContain('20s');
  });

  it('says calmly that the clock has not started while the player waits alone', () => {
    const markup = builder({ clockWaits: true });
    expect(markup).toContain('Take your time. You get 60 seconds once your friend joins.');
    expect(markup).not.toContain('role="timer"');
    expect(builder()).not.toContain('Take your time');
  });

  it('says whether the other player is still building, has used their board, or is away, never what it is', () => {
    expect(builder({ other: { name: 'Bob', ready: false, here: true } })).toContain(
      '<bdi>Bob</bdi> is still building.'
    );
    expect(builder({ other: { name: 'Bob', ready: true, here: true } })).toContain(
      '<bdi>Bob</bdi> has used their board.'
    );
    expect(builder({ other: { name: 'Bob', ready: false, here: false } })).toContain(
      '<bdi>Bob</bdi> is away.'
    );
  });
});

describe('the builder with nothing to start from', () => {
  it('starts empty, as a room saved before the builder does: no board number, Use turned off', () => {
    const markup = builder({ draft: null });
    expect(markup).toContain('Tap a square to place 1, then 2, and so on.');
    expect(markup).toContain('aria-label="row 1, column 1: empty"');
    expect(markup).toContain('The board has a number once every square is filled.');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Use this board/);
  });
});

describe('after the board is used', () => {
  const state = (extra: Partial<RoomState> = {}): RoomState => ({
    code: 'ABC234',
    word: 'BINGO',
    n: 5,
    fill: 'manual',
    phase: 'placing',
    lastByClock: false,
    missedNumber: null,
    calledOff: null,
    round: 1,
    you: 0,
    players: [player('Ann'), player('Bob', { placed: false })],
    board: BOARD,
    draft: null,
    jumblesLeft: 20,
    boardByClock: false,
    opponentBoard: null,
    called: [],
    calledBy: [],
    turn: null,
    deadline: NOW + 30_000,
    turnSeconds: 30,
    turnStartedAt: null,
    now: NOW,
    result: null,
    pause: null,
    started: false,
    ...extra,
  });
  const player = (name: string, extra: Partial<PlayerState> = {}): PlayerState => ({
    name,
    connected: true,
    score: 0,
    placed: true,
    wantsRematch: false,
    pauseUsed: false,
    missed: 0,
    account: null,
    ...extra,
  });
  const set = (extra: Partial<RoomState> = {}) =>
    show(h(BoardSet, { state: state(extra), clockAhead: 0 }));

  it('says this is your board, shows it, and what the room waits for, with the clock', () => {
    const markup = set();
    expect(markup).toContain('This is your board');
    expect(markup).toContain('Waiting for <bdi>Bob</bdi> to use their board.');
    expect(markup).toContain(
      '<b>30s</b> left. When time runs out their board on screen is played.'
    );
    expect(markup).toContain('>25<'); // the board is drawn
  });

  it('moves the keyboard to the heading when it replaces the builder, and not when the page just opens on it', () => {
    expect(show(h(BoardSet, { state: state(), clockAhead: 0, focusHeading: true }))).toContain(
      '<h2 id="set-heading" tabindex="-1">'
    );
  });

  it('says so when the other player is away, and has no clock with no limit', () => {
    const away = set({ players: [player('Ann'), player('Bob', { connected: false })] });
    expect(away).toContain('They are away right now.');
    const none = set({ deadline: null, turnSeconds: 0 });
    expect(none).not.toContain('role="timer"');
  });

  it('waits calmly for a friend who has not joined, and does not claim a clock', () => {
    const markup = set({ phase: 'waiting', players: [player('Ann'), null], deadline: null });
    expect(markup).toContain(
      'Your board is ready. The game starts when your friend has joined and used theirs.'
    );
    expect(markup).toContain('Your friend gets 60 seconds to use theirs once they join.');
    expect(markup).not.toContain('role="timer"');
  });
});

describe('what the builder does to a board', () => {
  it('swaps two squares and leaves the rest', () => {
    const swapped = swapCells([1, 2, 3, 4], 0, 3);
    expect(swapped).toEqual([4, 2, 3, 1]);
    expect(swapCells(swapped, 0, 3)).toEqual([1, 2, 3, 4]);
    expect(BOARD).toHaveLength(25); // the board it was given is not changed
    const before = [...BOARD];
    swapCells(BOARD, 3, 9);
    expect(BOARD).toEqual(before);
  });

  it('places 1, 2, 3 in turn from an empty board, and refuses a square that is taken', () => {
    let cells = emptyCells(5);
    expect(nextNumber(cells)).toBe(1);
    cells = placeNext(cells, 12)!;
    cells = placeNext(cells, 0)!;
    expect([cells[12], cells[0], nextNumber(cells)]).toEqual([1, 2, 3]);
    expect(placeNext(cells, 12)).toBeNull();
    expect(isFull(cells)).toBe(false);
  });

  it('fills the rest at random with exactly the numbers that are left', () => {
    let cells = emptyCells(5);
    cells = placeNext(placeNext(cells, 4)!, 7)!;
    const filled = fillRest(cells);
    expect(filled[4]).toBe(1);
    expect(filled[7]).toBe(2);
    expect([...filled].sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(isFull(filled)).toBe(true);
    // The order comes from the generator it is given: one that never moves anything leaves the numbers in order.
    expect(fillRest(emptyCells(4), (below) => below - 1)).toEqual(
      Array.from({ length: 16 }, (_, i) => i + 1)
    );
  });

  it('moves about by the arrow keys and stops at the edges, and Home and End go to the ends of the row', () => {
    expect([
      target(12, 'ArrowUp', 5),
      target(12, 'ArrowDown', 5),
      target(12, 'ArrowLeft', 5),
      target(12, 'ArrowRight', 5),
    ]).toEqual([7, 17, 11, 13]);
    expect([
      target(0, 'ArrowUp', 5),
      target(0, 'ArrowLeft', 5),
      target(24, 'ArrowDown', 5),
      target(24, 'ArrowRight', 5),
    ]).toEqual([0, 0, 24, 24]);
    expect([target(13, 'Home', 5), target(11, 'End', 5)]).toEqual([10, 14]);
  });

  it('says what each square is, and each swap, aloud', () => {
    expect(cellName(BOARD, 0, 5)).toBe('row 1, column 1: 7');
    expect(cellName(emptyCells(5), 6, 5)).toBe('row 2, column 2: empty');
    const said = swapSaid(BOARD, 0, 24, 5);
    expect(said.shown).toBe('Swapped 7 and 17.');
    expect(said.spoken).toBe(
      'Swapped 7 and 17. 17 is now in row 1, column 1, and 7 in row 5, column 5.'
    );
    expect(pickedSaid(BOARD, 1, 5).spoken).toContain('12 in row 1, column 2 picked.');
    expect(swapSaid([0, 5], 0, 1, 1).shown).toBe('Swapped an empty square and 5.');
  });
});

describe('what a tap does', () => {
  it('picks a square up, then swaps it with the next one tapped, or puts it back when tapped twice', () => {
    expect(tapOn(BOARD, null, 4, 5)).toMatchObject({ kind: 'pick' });
    expect(tapOn(BOARD, 4, 9, 5)).toEqual({ kind: 'swap', from: 4 });
    expect(tapOn(BOARD, 4, 4, 5)).toMatchObject({ kind: 'put-back' });
  });

  it('places the next number in an empty square, and says when the board is full', () => {
    const empty = emptyCells(5);
    const first = tapOn(empty, null, 12, 5);
    expect(first).toMatchObject({ kind: 'place', said: { shown: '1 placed. Next is 2.' } });
    const almost = fillRest(empty).map((value, index) => (index === 3 ? 0 : value));
    const last = tapOn(almost, null, 3, 5);
    expect(last).toMatchObject({ kind: 'place', said: { shown: expect.stringContaining('full') } });
  });
});

describe('choosing the pattern that is already the board the room gave', () => {
  it('is put back on screen without asking the room, and any other pattern is asked for', () => {
    const snake = { board: patternBoard('snake', 5)! };
    expect(isDraftPattern(snake, 'snake', 5)).toBe(true);
    expect(isDraftPattern(snake, 'gallop', 5)).toBe(false);
    expect(isDraftPattern({ board: BOARD }, 'snake', 5)).toBe(false);
    expect(isDraftPattern(null, 'snake', 5)).toBe(false);
    expect(isDraftPattern(snake, 'big-bang', 4)).toBe(false); // not offered for the size
  });
});

describe('the notice after the setup clock', () => {
  const playing = { phase: 'playing' as const, round: 1, called: [], boardByClock: false };
  const sent = { round: 1, differed: true, completed: false };

  it('says what the room did, not what the browser hoped', () => {
    // The room played its own draft, and the board on screen was that draft.
    expect(clockNotice({ ...playing, boardByClock: true }, { ...sent, differed: false })).toBe(
      'Time ran out, so you are playing the board you had on screen.'
    );
    // The room played its draft because the last changes did not arrive.
    expect(clockNotice({ ...playing, boardByClock: true }, sent)).toBe(
      'Time ran out before your last changes reached the room, so you are playing the board it had for you.'
    );
    // The browser sent nothing (a background tab): only what the room did is known.
    expect(clockNotice({ ...playing, boardByClock: true }, null)).toBe(
      'Time ran out, so you are playing the board the room had for you.'
    );
    // The board on screen arrived in time, whole or completed at random.
    expect(clockNotice(playing, sent)).toBe(
      'Time ran out, so you are playing the board you had on screen.'
    );
    expect(clockNotice(playing, { ...sent, completed: true })).toBe(
      'Time ran out, so the rest of your board was filled at random.'
    );
  });

  it('says nothing when the clock was not involved, once a number is called, or in a later round', () => {
    expect(clockNotice(playing, null)).toBeNull();
    expect(clockNotice({ ...playing, boardByClock: true, called: [7] }, sent)).toBeNull();
    expect(clockNotice({ ...playing, phase: 'finished' as never }, sent)).toBeNull();
    // The same browser state in round 2: what was sent in round 1 is not this round's, and the room's flag was reset.
    expect(clockNotice({ ...playing, round: 2 }, sent)).toBeNull();
    expect(clockNotice({ ...playing, round: 2, boardByClock: true }, sent)).toBe(
      'Time ran out, so you are playing the board the room had for you.'
    );
  });
});

describe('the board kept for a refresh', () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    };
  };
  const swapped = swapCells(BOARD, 0, 1);

  it('comes back for the board the room still gives, and not for another', () => {
    const store = memory();
    saveWork(store, 'abc234:1', BOARD, { cells: swapped, empty: false });
    expect(loadWork(store, 'abc234:1', BOARD, 5)).toEqual({ cells: swapped, empty: false });
    expect(loadWork(store, 'abc234:1', swapCells(BOARD, 3, 4), 5)).toBeNull(); // the room jumbled it
    expect(loadWork(store, 'abc234:2', BOARD, 5)).toBeNull(); // another round
    clearWork(store, 'abc234:1');
    expect(loadWork(store, 'abc234:1', BOARD, 5)).toBeNull();
  });

  it('keeps a board begun from empty, and trusts nothing that is not a board in the making', () => {
    const store = memory();
    const partly = placeNext(emptyCells(5), 3)!;
    saveWork(store, 'r', null, { cells: partly, empty: true });
    expect(loadWork(store, 'r', null, 5)).toEqual({ cells: partly, empty: true });
    for (const bad of [
      '{',
      'null',
      '{"base":null,"cells":[1,2],"empty":true}',
      JSON.stringify({ base: null, cells: [...partly.slice(0, 24), 1], empty: true }),
      JSON.stringify({ base: null, cells: partly.map(() => 99), empty: true }),
    ]) {
      store.setItem('bingo-building-r', bad);
      expect(loadWork(store, 'r', null, 5)).toBeNull();
    }
    expect(loadWork(null, 'r', null, 5)).toBeNull();
  });
});

describe('the last board, for the board index page', () => {
  it('is kept in the format the page reads, and reads back as the same number', () => {
    let kept: string | null = null;
    rememberLastBoard(BOARD, (text) => (kept = text));
    expect(kept).toBe(JSON.stringify(BOARD));
    expect(lastBoardRank(() => kept)).toBe(rankOf(BOARD));
    expect(LAST_BOARD).toBe('bingo-last-board');
    const typewriter = patternBoard('typewriter', 5)!;
    rememberLastBoard(typewriter, (text) => (kept = text));
    expect(lastBoardRank(() => kept)).toBe(0n);
  });

  it('keeps only a 5 by 5 board, which is all the page reads, and survives a full store', () => {
    const written: string[] = [];
    rememberLastBoard(patternBoard('snake', 4)!, (text) => written.push(text));
    rememberLastBoard([1, 2, 3], (text) => written.push(text));
    expect(written).toEqual([]);
    expect(() =>
      rememberLastBoard(BOARD, () => {
        throw new Error('full');
      })
    ).not.toThrow();
  });
});

describe('Quick and Build on the front page', () => {
  it('shows both in plain sight, Quick chosen by default, with one line for the chosen one', () => {
    const quick = show(h(Ways, { fill: 'random', onChange: () => {} }));
    expect(quick).toMatch(/<label class="on"><input[^>]*checked=""[^>]*\/>Quick<\/label>/);
    expect(quick).toContain('>Build</label>');
    expect(quick).toContain('Boards are dealt and the game starts at once.');
    expect(quick).not.toContain('jumble');
    const build = show(h(Ways, { fill: 'manual', onChange: () => {} }));
    expect(build).toMatch(/<label class="on"><input[^>]*checked=""[^>]*\/>Build<\/label>/);
    expect(build).toContain('jumble it, pick a pattern or swap squares. 60 seconds.');
  });
});
