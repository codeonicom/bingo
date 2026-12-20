import { describe, expect, it } from 'vitest';
import { logBoard, ROOM_BOARD_CAP, SEAT_BOARD_CAP, settleLog } from './board-log';
import { type Game, join, newGame, place, rematch, type Seat } from './game';
import { randomBoard } from './rules';

const inOrder = (n: number) => Array.from({ length: n * n }, (_, index) => index + 1);
const settings = { word: 'BINGO', starts: 'creator', turnSeconds: 30 } as const;

/** Two people seated; `fill` decides whether the server deals the boards. */
function seated(fill: 'random' | 'manual' = 'random'): Game {
  const game = newGame('abc234', { ...settings, fill });
  join(game, 'key-a', 'Ann', 100);
  join(game, 'key-b', 'Bob', 200);
  return game;
}

/** Ends the round as a win for seat 0. */
function finishCounted(game: Game): void {
  game.phase = 'finished';
  game.result = { winner: 0, reason: 'win' };
}

describe('the board log', () => {
  it('logs the board each seat is dealt when it joins, once', () => {
    const game = seated();
    expect(
      game.boardLog!.map((entry) => [entry.seat, entry.round, entry.how, entry.pattern])
    ).toEqual([
      [0, 1, 'dealt', null],
      [1, 1, 'dealt', null],
    ]);
    expect(game.boardLog![0]!.board).toEqual(game.players[0]!.board);
    expect(game.boardsLogged).toBe(2);
  });
  it('logs a board a seat hands in once, after the board it was dealt to build from', () => {
    const game = seated('manual');
    expect(game.boardLog!.map((entry) => [entry.seat, entry.how])).toEqual([
      [0, 'dealt'],
      [1, 'dealt'],
    ]);
    place(game, 0, inOrder(5), 300);
    logBoard(game, 0, inOrder(5), 'placed', null, 400);
    expect(game.boardLog).toHaveLength(3);
    expect(game.boardLog![2]).toMatchObject({ seat: 0, how: 'edited', at: 300 });
  });
  it('reuses the entry when a seat gets a board it already has this round, keeping how it was first made', () => {
    const game = seated();
    const first = game.boardLog![0]!;
    const again = logBoard(game, 0, [...first.board], 'pattern', 'typewriter', 500);
    expect(again).toBe(first);
    expect(game.boardLog).toHaveLength(2);
    // The same board for the other seat is a different sighting.
    logBoard(game, 1, [...first.board], 'dealt', null, 500);
    expect(game.boardLog).toHaveLength(3);
  });
  it('stops logging a seat at its cap for the round, without refusing anything', () => {
    const game = seated();
    const boards = Array.from({ length: SEAT_BOARD_CAP + 5 }, () => randomBoard(5));
    const results = boards.map((board) => logBoard(game, 0, board, 'jumbled', null, 1));
    expect(game.boardLog!.filter((entry) => entry.seat === 0)).toHaveLength(SEAT_BOARD_CAP);
    expect(results.at(-1)).toBeNull();
  });
  it('stops logging a room at its cap across rounds, and refuses a rematch that would pass it', () => {
    const game = seated();
    game.boardsLogged = ROOM_BOARD_CAP - 2;
    game.phase = 'finished';
    game.result = { winner: 0, reason: 'win' };
    for (const seat of [0, 1] as Seat[]) expect(rematch(game, seat, 5)).toBeNull();
    expect(game.round).toBe(2);
    expect(game.boardsLogged).toBe(ROOM_BOARD_CAP);
    game.phase = 'finished';
    expect(rematch(game, 0, 6)).toBe('This game has dealt all its boards. Start a new game.');
    expect(game.players[0]!.wantsRematch).toBe(false);
    expect(logBoard(game, 0, randomBoard(5), 'jumbled', null, 7)).toBeNull();
  });
  it('does not hold a game against the computer to the room cap', () => {
    const game = seated();
    game.solo = true;
    game.boardsLogged = ROOM_BOARD_CAP;
    game.phase = 'finished';
    game.result = { winner: 0, reason: 'win' };
    expect(rematch(game, 0, 5)).toBeNull();
  });
  it('logs the boards of a rematch under the new round, and the old log is gone once settled', () => {
    const game = seated();
    finishCounted(game);
    expect(settleLog(game)).toHaveLength(2);
    for (const seat of [0, 1] as Seat[]) rematch(game, seat, 2000);
    expect(game.boardLog!.map((entry) => entry.round)).toEqual([2, 2]);
  });
});

describe('settling the log', () => {
  it('marks each seat final board as played when the game was counted, and empties the log', () => {
    const game = seated();
    logBoard(game, 0, randomBoard(5), 'jumbled', null, 150); // a board tried and passed over
    finishCounted(game);
    const entries = settleLog(game);
    expect(entries.map((entry) => [entry.seat, entry.how, entry.played]).sort()).toEqual([
      [0, 'dealt', true],
      [0, 'jumbled', false],
      [1, 'dealt', true],
    ]);
    expect(game.boardLog).toEqual([]);
    expect(settleLog(game)).toEqual([]);
  });
  it('marks none when the game was called off or never started', () => {
    const called = seated();
    called.phase = 'finished';
    called.result = { winner: null, reason: 'abandoned' };
    expect(settleLog(called).some((entry) => entry.played)).toBe(false);
    const waiting = newGame('abc234', { ...settings, fill: 'random' });
    join(waiting, 'key-a', 'Ann', 1);
    const entries = settleLog(waiting);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.played).toBe(false);
  });
  it('counts a forfeit and a resignation as counted games', () => {
    for (const reason of ['forfeit', 'resign'] as const) {
      const game = seated();
      game.phase = 'finished';
      game.result = { winner: 1, reason };
      expect(settleLog(game).every((entry) => entry.played)).toBe(true);
    }
  });
  it('works on a room saved before the log existed', () => {
    const game = seated();
    delete game.boardLog;
    delete game.boardsLogged;
    expect(settleLog(game)).toEqual([]);
    expect(logBoard(game, 0, inOrder(5), 'placed', null, 1)).not.toBeNull();
    expect(game.boardsLogged).toBe(1);
  });
});
