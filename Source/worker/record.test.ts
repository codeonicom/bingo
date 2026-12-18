import { describe, expect, it } from 'vitest';
import {
  call,
  type Game,
  join,
  newGame,
  type PlayerAccount,
  rematch,
  type Result,
} from '../shared/game';
import { gameRecord } from './record';

const full: PlayerAccount = { id: 'f-1', kind: 'full', handle: 'ann' };
const guest: PlayerAccount = { id: 'g-1', kind: 'guest', handle: null };

/** Both players seated with the given accounts and the game over, as if called through to the result. */
function finishedGame(result: Result, a: PlayerAccount | null, b: PlayerAccount | null): Game {
  const game = newGame('abc234', {
    word: 'BINGO',
    fill: 'manual',
    starts: 'creator',
    turnSeconds: 30,
  });
  join(game, 'a', 'Ann', 100, Math.random, a);
  join(game, 'b', 'Bob', 200, Math.random, b);
  const board = Array.from({ length: 25 }, (_, index) => index + 1);
  game.players[0]!.board = board;
  game.players[1]!.board = [...board].reverse();
  game.startedAt = 200;
  game.called = Array.from({ length: 12 }, (_, index) => index + 1);
  game.phase = 'finished';
  game.result = result;
  return game;
}

describe('a game record', () => {
  it('records a won game for both seats', () => {
    const game = finishedGame({ winner: 0, reason: 'win' }, full, guest);
    expect(gameRecord(game, 'room-uid', 5000)).toEqual({
      id: 'room-uid:1',
      startedAt: 200,
      finishedAt: 5000,
      mode: 'link',
      word: 'BINGO',
      fill: 'manual',
      reason: 'win',
      winnerSeat: 0,
      called: game.called,
      seats: [
        { account: full, name: 'Ann', outcome: 'win', board: game.players[0]!.board },
        { account: guest, name: 'Bob', outcome: 'loss', board: game.players[1]!.board },
      ],
    });
  });

  it('records a loss on the clock as a forfeit, and a draw for both', () => {
    expect(
      gameRecord(finishedGame({ winner: 1, reason: 'forfeit' }, full, guest), 'u', 1)!.seats.map(
        (s) => s.outcome
      )
    ).toEqual(['loss', 'win']);
    const draw = gameRecord(finishedGame({ winner: null, reason: 'draw' }, full, guest), 'u', 1)!;
    expect([draw.winnerSeat, draw.seats[0].outcome, draw.seats[1].outcome]).toEqual([
      null,
      'draw',
      'draw',
    ]);
  });

  it('records a given-up game as a resignation, and a game called off as abandoned for both, in a round of its own', () => {
    const resigned = gameRecord(
      finishedGame({ winner: 1, reason: 'resign' }, full, guest),
      'u',
      1
    )!;
    expect([resigned.reason, resigned.winnerSeat, ...resigned.seats.map((s) => s.outcome)]).toEqual(
      ['resign', 1, 'loss', 'win']
    );

    const game = finishedGame({ winner: null, reason: 'abandoned' }, full, guest);
    const calledOff = gameRecord(game, 'u', 1)!;
    expect([
      calledOff.reason,
      calledOff.winnerSeat,
      ...calledOff.seats.map((s) => s.outcome),
    ]).toEqual(['abandoned', null, 'abandoned', 'abandoned']);
    expect(calledOff.id).toBe('u:1');

    // The same round played again is a new game with a new record.
    rematch(game, 0, 10);
    rematch(game, 1, 11);
    game.phase = 'finished';
    game.result = { winner: null, reason: 'abandoned' };
    expect(gameRecord(game, 'u', 20)!.id).toBe('u:2');
  });

  it('records an unfinished game with both players as abandoned', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'a', 'Ann', 1, Math.random, full);
    join(game, 'b', 'Bob', 2);
    expect(gameRecord(game, 'u', 9)).toMatchObject({
      reason: 'abandoned',
      winnerSeat: null,
      seats: [
        { outcome: 'abandoned', board: null },
        { outcome: 'abandoned', account: null },
      ],
    });
  });

  it('records an unfinished game that is being played as abandoned', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(game, 'a', 'Ann', 1, Math.random, full);
    join(game, 'b', 'Bob', 2);
    call(game, game.turn, 7, 3);
    expect(gameRecord(game, 'u', 9)).toMatchObject({
      reason: 'abandoned',
      winnerSeat: null,
      called: [7],
    });
  });

  it('records a game with no limit that was left behind as abandoned', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 0,
    });
    join(game, 'a', 'Ann', 1, Math.random, full);
    join(game, 'b', 'Bob', 2);
    call(game, game.turn, 7, 3);
    expect(game).toMatchObject({ phase: 'playing', deadline: null });
    expect(gameRecord(game, 'u', 9)).toMatchObject({
      reason: 'abandoned',
      winnerSeat: null,
      called: [7],
    });
  });

  it('records nothing with one player, or with no account in either seat', () => {
    const alone = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 30,
    });
    join(alone, 'a', 'Ann', 1, Math.random, full);
    expect(gameRecord(alone, 'u', 9)).toBeNull();
    expect(gameRecord(finishedGame({ winner: 0, reason: 'win' }, null, null), 'u', 9)).toBeNull();
  });

  it('copies the boards, so the record does not change with the game', () => {
    const game = finishedGame({ winner: 0, reason: 'win' }, full, guest);
    const record = gameRecord(game, 'u', 9)!;
    expect(record.seats[0].board).toEqual(game.players[0]!.board);
    expect(record.seats[0].board).not.toBe(game.players[0]!.board);
  });

  it('records nothing for a game still waiting for its second player or a finished one with no result', () => {
    const noResult = finishedGame({ winner: 0, reason: 'win' }, full, guest);
    noResult.result = null;
    expect(gameRecord(noResult, 'u', 9)).toBeNull();
  });

  it('names each round apart', () =>
    expect(
      gameRecord({ ...finishedGame({ winner: 0, reason: 'win' }, full, guest), round: 3 }, 'u', 9)!
        .id
    ).toBe('u:3'));

  it('reads a game saved before start times existed as null', () => {
    const game = finishedGame({ winner: 0, reason: 'win' }, full, guest);
    delete game.startedAt;
    expect(gameRecord(game, 'u', 9)!.startedAt).toBeNull();
  });
});
