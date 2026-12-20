import { describe, expect, it } from 'vitest';
import { ROOM_BOARD_CAP, SEAT_BOARD_CAP } from './board-log';
import {
  ALL_DEALT,
  buildRefusal,
  cellsChanged,
  choosePattern,
  jumble,
  JUMBLES_PER_ROUND,
  NO_JUMBLES,
  NO_SUCH_PATTERN,
  SETUP_GRACE_MS,
  SETUP_SECONDS,
} from './builder';
import {
  call,
  FIRST_MOVE_SECONDS,
  type Game,
  join,
  newGame,
  place,
  rematch,
  type Seat,
  stateFor,
  turnTimedOut,
} from './game';
import { PATTERNS, patternBoard } from './patterns';
import { type Board, isValidBoard } from './rules';

const NOW = 1_000_000;
/** When the room acts on a setup clock that began at NOW. */
const DUE = NOW + SETUP_SECONDS * 1000 + SETUP_GRACE_MS;
const inOrder: Board = Array.from({ length: 25 }, (_, index) => index + 1);

/** Two players seated in a Build room, both still building. */
function building(
  extra: { word?: string; turnSeconds?: 0 | 30 | 60; fill?: 'manual' | 'random' } = {}
) {
  const game = newGame('abc234', {
    word: extra.word ?? 'BINGO',
    fill: extra.fill ?? 'manual',
    starts: 'creator',
    turnSeconds: extra.turnSeconds ?? 30,
  });
  join(game, 'key-a', 'Ann', NOW);
  join(game, 'key-b', 'Bob', NOW);
  return game;
}

const logged = (game: Game, seat: Seat) =>
  (game.boardLog ?? []).filter((entry) => entry.seat === seat && entry.round === game.round);
const draftBoard = (game: Game, seat: Seat): Board => game.drafts![seat]!.board;
const swapped = (board: Board, a: number, b: number): Board => {
  const copy = [...board];
  [copy[a], copy[b]] = [copy[b], copy[a]];
  return copy;
};

describe('a Build room deals each seat a board to work on', () => {
  it('gives every seat a draft, logs it as dealt, and fills no board yet', () => {
    const game = building();
    expect(game.players.map((player) => player!.board)).toEqual([null, null]);
    expect(isValidBoard(draftBoard(game, 0), 5)).toBe(true);
    expect(isValidBoard(draftBoard(game, 1), 5)).toBe(true);
    expect(logged(game, 0).map((entry) => [entry.how, entry.pattern])).toEqual([['dealt', null]]);
    expect(game.boardsLogged).toBe(2);
    expect(game.phase).toBe('placing');
  });

  it('leaves a Quick room as it was: no draft, no jumbles, no clock', () => {
    const game = building({ fill: 'random' });
    expect(game.drafts).toBeUndefined();
    expect(game.phase).toBe('playing');
    expect(jumble(game, 0, NOW)).toBe('This game deals the boards for you.');
    expect(choosePattern(game, 0, 'snake', NOW)).toBe('This game deals the boards for you.');
    expect(stateFor(game, 0, [true, true], NOW)).toMatchObject({ draft: null, jumblesLeft: 0 });
  });

  it("tells a player their own draft, and never the other player's", () => {
    const game = building();
    const [mine, theirs] = [
      stateFor(game, 0, [true, true], NOW),
      stateFor(game, 1, [true, true], NOW),
    ];
    expect(mine.draft).toEqual({ board: draftBoard(game, 0), how: 'dealt', pattern: null });
    expect(theirs.draft!.board).toEqual(draftBoard(game, 1));
    expect(JSON.stringify(mine)).not.toContain(JSON.stringify(draftBoard(game, 1)));
    expect(mine.board).toBeNull();
    expect(mine.opponentBoard).toBeNull();
    expect(mine.jumblesLeft).toBe(JUMBLES_PER_ROUND);
  });
});

describe('jumble', () => {
  it('replaces the draft with a new board, logs it as jumbled, and counts it', () => {
    const game = building();
    const before = draftBoard(game, 0);
    expect(jumble(game, 0, NOW + 5)).toBeNull();
    expect(draftBoard(game, 0)).not.toEqual(before);
    expect(game.drafts![0]!.how).toBe('jumbled');
    expect(logged(game, 0).map((entry) => entry.how)).toEqual(['dealt', 'jumbled']);
    expect(stateFor(game, 0, [true, true], NOW).jumblesLeft).toBe(JUMBLES_PER_ROUND - 1);
    expect(draftBoard(game, 1)).toBeDefined();
    expect(logged(game, 1)).toHaveLength(1); // the other seat is untouched
  });

  it('allows 20 a round and refuses the 21st with a message, changing nothing', () => {
    const game = building();
    const results = Array.from({ length: JUMBLES_PER_ROUND }, () => jumble(game, 0, NOW));
    const lastDraft = draftBoard(game, 0);
    const refused = jumble(game, 0, NOW);
    expect(results.filter((result) => result !== null)).toEqual([]);
    expect(refused).toBe(NO_JUMBLES);
    expect(draftBoard(game, 0)).toEqual(lastDraft);
    expect(logged(game, 0)).toHaveLength(1 + JUMBLES_PER_ROUND);
    expect(stateFor(game, 0, [true, true], NOW).jumblesLeft).toBe(0);
    expect(jumble(game, 1, NOW)).toBeNull(); // the cap is per seat
  });

  it('is refused out of phase, once the board is set, and for no seat', () => {
    const game = building();
    place(game, 0, draftBoard(game, 0), NOW);
    expect(jumble(game, 0, NOW)).toBe('Your board is already set.');
    place(game, 1, draftBoard(game, 1), NOW);
    expect(game.phase).toBe('playing');
    expect(jumble(game, 1, NOW)).toBe('The game has already started.');
    const alone = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    expect(jumble(alone, 0, NOW)).toBe('This game deals the boards for you.'); // no player in that seat
  });

  it('works before the other player has joined', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW);
    expect(jumble(game, 0, NOW)).toBeNull();
    expect(game.phase).toBe('waiting');
    expect(game.deadline).toBeNull();
  });

  it('is refused once the room has logged all its boards', () => {
    const game = building();
    game.boardsLogged = ROOM_BOARD_CAP;
    expect(jumble(game, 0, NOW)).toBe(ALL_DEALT);
    expect(buildRefusal(game, 0, { jumble: true })).toBe(ALL_DEALT);
    expect(logged(game, 0)).toHaveLength(1);
  });
});

describe('pattern', () => {
  it('replaces the draft with the pattern, logged as a pattern with its id', () => {
    const game = building();
    expect(choosePattern(game, 0, 'snake', NOW)).toBeNull();
    expect(draftBoard(game, 0)).toEqual(patternBoard('snake', 5));
    expect(game.drafts![0]).toMatchObject({ how: 'pattern', pattern: 'snake' });
    expect(logged(game, 0).map((entry) => [entry.how, entry.pattern])).toEqual([
      ['dealt', null],
      ['pattern', 'snake'],
    ]);
  });

  it('logs a pattern once however often it is chosen, and costs no jumble', () => {
    const game = building();
    const results = [
      choosePattern(game, 0, 'gallop', NOW),
      choosePattern(game, 0, 'snake', NOW),
      choosePattern(game, 0, 'gallop', NOW),
      choosePattern(game, 0, 'gallop', NOW),
    ];
    expect(results).toEqual([null, null, null, null]);
    expect(logged(game, 0)).toHaveLength(3);
    expect(game.drafts![0]).toMatchObject({ pattern: 'gallop' });
    expect(stateFor(game, 0, [true, true], NOW).jumblesLeft).toBe(JUMBLES_PER_ROUND);
  });

  it('offers a pattern only where the pattern exists for the size, and knows no others', () => {
    const small = building({ word: 'BING' });
    expect(choosePattern(small, 0, 'big-bang', NOW)).toBe(NO_SUCH_PATTERN);
    expect(choosePattern(small, 0, 'gallop', NOW)).toBe(NO_SUCH_PATTERN); // no knight's tour on 4 by 4
    expect(choosePattern(small, 0, 'snake', NOW)).toBeNull();
    const game = building();
    const refusals = [undefined, null, 5, {}, ['snake'], 'nonsense', '', '__proto__'].map((id) =>
      choosePattern(game, 0, id, NOW)
    );
    expect(refusals).toEqual(new Array(8).fill(NO_SUCH_PATTERN));
    expect(logged(game, 0)).toHaveLength(1);
  });

  it('can be chosen for every pattern the size offers, and the seat still stays within its cap', () => {
    const game = building();
    const offered = PATTERNS.filter((pattern) => patternBoard(pattern.id, 5));
    expect(offered).toHaveLength(9);
    const results = offered.map((pattern) => choosePattern(game, 0, pattern.id, NOW));
    const jumbles = Array.from({ length: JUMBLES_PER_ROUND }, () => jumble(game, 0, NOW));
    const handedIn = place(game, 0, swapped(draftBoard(game, 0), 0, 1), NOW);
    expect([...results, ...jumbles, handedIn].filter((result) => result !== null)).toEqual([]);
    expect(logged(game, 0)).toHaveLength(SEAT_BOARD_CAP); // 1 dealt + 9 patterns + 20 jumbles + 1 edit
  });

  it('is refused at the room cap unless the seat has tried that pattern already', () => {
    const game = building();
    choosePattern(game, 0, 'snake', NOW);
    game.boardsLogged = ROOM_BOARD_CAP;
    expect(choosePattern(game, 0, 'rainfall', NOW)).toBe(ALL_DEALT);
    expect(choosePattern(game, 0, 'snake', NOW)).toBeNull();
    expect(game.drafts![0]!.pattern).toBe('snake');
  });
});

describe('handing in a board', () => {
  it('keeps the label the draft was logged with, and logs nothing new, for the board as it was given', () => {
    const game = building();
    jumble(game, 0, NOW);
    const draft = [...draftBoard(game, 0)];
    expect(place(game, 0, draft, NOW)).toBeNull();
    expect(logged(game, 0).map((entry) => entry.how)).toEqual(['dealt', 'jumbled']);
    expect(game.edits![0]).toBe(0);
    expect(game.drafts![0]).toBeNull();
    expect(game.players[0]!.board).toEqual(draft);
  });

  it('logs a changed board as edited, with the cells that differ, and carries no pattern, since it is no longer one', () => {
    const game = building();
    choosePattern(game, 0, 'whirlpool', NOW);
    const edited = swapped(draftBoard(game, 0), 3, 17);
    expect(place(game, 0, edited, NOW + 9)).toBeNull();
    const entry = logged(game, 0).at(-1)!;
    expect(entry).toMatchObject({ how: 'edited', pattern: null, at: NOW + 9 });
    expect(entry.board).toEqual(edited);
    expect(game.edits![0]).toBe(2);
  });

  it('logs a board built from an empty one as placed, with no pattern', () => {
    const game = building();
    choosePattern(game, 0, 'snake', NOW);
    expect(place(game, 0, inOrder, NOW, undefined, true)).toBeNull();
    expect(logged(game, 0).at(-1)).toMatchObject({ how: 'placed', pattern: 'typewriter' }); // it IS Typewriter
    expect(game.edits![0]).toBe(cellsChanged(patternBoard('snake', 5)!, inOrder));
  });

  it('cannot claim a pattern or a deal it was not given: a pattern board it never chose is edited', () => {
    const game = building();
    expect(place(game, 0, patternBoard('typewriter', 5)!, NOW)).toBeNull();
    expect(logged(game, 0).at(-1)).toMatchObject({ how: 'edited', pattern: 'typewriter' }); // labelled by what it is, not as a pattern chosen
    const other = building();
    expect(place(other, 1, patternBoard('countdown', 5)!, NOW, undefined, true)).toBeNull();
    expect(logged(other, 1).at(-1)).toMatchObject({ how: 'placed', pattern: 'countdown' });
  });

  it('reuses the entry of a pattern chosen earlier this round, however the board comes back', () => {
    const game = building();
    choosePattern(game, 0, 'staircase', NOW);
    jumble(game, 0, NOW);
    const given = draftBoard(game, 0);
    expect(place(game, 0, patternBoard('staircase', 5)!, NOW)).toBeNull();
    expect(logged(game, 0).map((entry) => entry.how)).toEqual(['dealt', 'pattern', 'jumbled']);
    expect(game.edits![0]).toBe(cellsChanged(given, patternBoard('staircase', 5)!));
  });

  it('refuses a board that is not a permutation, and does not set it', () => {
    const game = building();
    const bad = [
      inOrder.slice(0, 24),
      [...inOrder.slice(0, 24), 24],
      [...inOrder.slice(0, 24), 26],
      [...inOrder.slice(0, 24), 1.5],
      [...inOrder.slice(0, 24), '25'],
      'not a board',
      null,
    ].map((board) => place(game, 0, board, NOW));
    expect(new Set(bad)).toEqual(new Set(['A board needs every number from 1 to 25, each once.']));
    expect(game.players[0]!.board).toBeNull();
    expect(draftBoard(game, 0)).toBeDefined();
    expect(logged(game, 0)).toHaveLength(1);
  });

  it('refuses a second board, and a board once the game is being played', () => {
    const game = building();
    place(game, 0, draftBoard(game, 0), NOW);
    expect(place(game, 0, inOrder, NOW)).toBe('Your board is already set.');
    place(game, 1, draftBoard(game, 1), NOW);
    expect(place(game, 1, inOrder, NOW)).toBe('The game has already started.');
  });

  it('starts the game when both have handed in, and gives each the label of what it kept', () => {
    const game = building();
    place(game, 0, draftBoard(game, 0), NOW);
    expect(game.phase).toBe('placing');
    place(game, 1, draftBoard(game, 1), NOW + 3);
    expect(game.phase).toBe('playing');
    expect(game.startedBy).toBe(1);
    expect(game.deadline).toBe(NOW + 3 + FIRST_MOVE_SECONDS * 1000);
  });
});

describe('the setup clock', () => {
  it('starts when the second player joins and runs for 60 seconds, for both seats', () => {
    const game = building();
    expect(game.deadline).toBe(NOW + SETUP_SECONDS * 1000);
    expect(stateFor(game, 0, [true, true], NOW).deadline).toBe(NOW + 60_000);
  });

  it('does not run while one player waits alone', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'key-a', 'Ann', NOW);
    expect(game.deadline).toBeNull();
    join(game, 'key-b', 'Bob', NOW + 50_000);
    expect(game.deadline).toBe(NOW + 50_000 + 60_000);
  });

  it('is not moved by a player handing in their board', () => {
    const game = building();
    place(game, 0, draftBoard(game, 0), NOW + 20_000);
    expect(game.deadline).toBe(NOW + 60_000);
  });

  it('is not there with no turn limit, in a Quick room, or for a seat saved without a draft', () => {
    expect(building({ turnSeconds: 0 }).deadline).toBeNull();
    const old = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(old, 'key-a', 'Ann', NOW);
    delete old.drafts; // a seat seated before the builder existed
    join(old, 'key-b', 'Bob', NOW);
    expect(old.phase).toBe('placing');
    expect(old.deadline).toBeNull();
    expect(turnTimedOut(old, NOW + 10 * 60_000)).toBe(false);
  });

  it('does nothing before it is due, and waits out the grace window after the deadline the players see', () => {
    const game = building();
    expect(turnTimedOut(game, NOW + 59_999)).toBe(false);
    expect(turnTimedOut(game, NOW + 60_000 + SETUP_GRACE_MS - 1)).toBe(false);
    expect(place(game, 0, draftBoard(game, 0), NOW + 61_500)).toBeNull(); // a board sent in the last second still arrives
    expect(game.players[0]!.board).not.toBeNull();
    expect(game.phase).toBe('placing');
  });

  it('plays both drafts as they stand when it runs out, charges nobody, and logs nothing new', () => {
    const game = building();
    jumble(game, 0, NOW);
    choosePattern(game, 1, 'rainfall', NOW);
    const [first, second] = [draftBoard(game, 0), draftBoard(game, 1)];
    const logLength = game.boardLog!.length;
    expect(turnTimedOut(game, DUE)).toBe(true);
    expect(game.phase).toBe('playing');
    expect(game.players.map((player) => player!.board)).toEqual([first, second]);
    expect(game.boardLog).toHaveLength(logLength);
    expect(game.byClock).toEqual([true, true]);
    expect(game.edits).toEqual([0, 0]);
    expect(game.startedBy).toBeUndefined();
    expect(game.deadline).toBe(DUE + FIRST_MOVE_SECONDS * 1000);
    expect(stateFor(game, 0, [true, true], NOW).boardByClock).toBe(true);
    // The first move then runs out: nobody was shown to be absent, so nobody is charged.
    turnTimedOut(game, game.deadline!);
    expect(game.result).toEqual({ winner: null, reason: 'abandoned', by: null });
  });

  it('plays only the draft of the seat that had not handed in, and still charges nobody', () => {
    const game = building();
    const mine = draftBoard(game, 1);
    place(game, 0, swapped(draftBoard(game, 0), 0, 1), NOW + 5_000);
    turnTimedOut(game, DUE);
    expect(game.byClock).toEqual([false, true]);
    expect(game.players[1]!.board).toEqual(mine);
    expect(game.startedBy).toBeUndefined();
    expect(game.edits).toEqual([2, 0]);
    // Seat 0 placed at once and then left; the first move is theirs and never comes. The clock began the round, so
    // nobody is charged.
    expect(game.turn).toBe(0);
    turnTimedOut(game, game.deadline!);
    expect(game.result).toEqual({ winner: null, reason: 'abandoned', by: null });
  });

  it('starts a game that can be played on', () => {
    const game = building();
    turnTimedOut(game, DUE);
    expect(call(game, game.turn, 7, NOW + 61_000)).toBeNull();
    expect(game.called).toEqual([7]);
  });
});

describe('a rematch in a Build room', () => {
  it('deals new drafts, forgets the jumbles, and starts the setup clock again', () => {
    const game = building();
    jumble(game, 0, NOW);
    turnTimedOut(game, DUE);
    game.phase = 'finished';
    game.result = { winner: 0, reason: 'win' };
    game.boardLog = [];
    expect(rematch(game, 0, NOW + 100_000)).toBeNull();
    expect(rematch(game, 1, NOW + 100_000)).toBeNull();
    expect(game.round).toBe(2);
    expect(game.phase).toBe('placing');
    expect(game.players.map((player) => player!.board)).toEqual([null, null]);
    expect(game.drafts!.map((draft) => draft?.how)).toEqual(['dealt', 'dealt']);
    expect(game.jumbles).toEqual([0, 0]);
    expect(game.byClock).toEqual([false, false]);
    expect(game.edits).toEqual([null, null]);
    expect(game.deadline).toBe(NOW + 100_000 + 60_000);
    expect(logged(game, 0)).toHaveLength(1);
  });
});

describe('a room saved before the builder', () => {
  it('shows a seat with no draft nothing to work from, and lets it place a board of its own', () => {
    const game = building();
    delete game.drafts;
    delete game.jumbles;
    game.deadline = null;
    game.boardLog = [];
    const state = stateFor(game, 0, [true, true], NOW);
    expect(state).toMatchObject({
      draft: null,
      boardByClock: false,
      jumblesLeft: JUMBLES_PER_ROUND,
    });
    expect(place(game, 0, inOrder, NOW, undefined, true)).toBeNull();
    expect(logged(game, 0).map((entry) => entry.how)).toEqual(['placed']);
    expect(game.edits![0]).toBeNull();
    expect(place(game, 1, inOrder.slice().reverse(), NOW)).toBeNull();
    expect(game.phase).toBe('playing');
    expect(game.startedBy).toBe(1);
  });
});
