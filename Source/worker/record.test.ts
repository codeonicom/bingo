import { describe, expect, it } from 'vitest';
import { call, type Game, join, newGame, type PlayerAccount, type Result } from '../shared/game';
import { rankKey, rankOf } from '../shared/rank';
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
        {
          account: full,
          name: 'Ann',
          outcome: 'win',
          board: game.players[0]!.board,
          boardHow: null,
          boardPattern: null,
          boardPath: null,
          edited: null,
        },
        {
          account: guest,
          name: 'Bob',
          outcome: 'loss',
          board: game.players[1]!.board,
          boardHow: null,
          boardPattern: null,
          boardPath: null,
          edited: null,
        },
      ],
      rules: 1,
      starts: 'creator',
      turnSeconds: 30,
      firstSeat: 0,
      moves: null,
      dealtIn: 'server',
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

  it('records a given-up game as a resignation', () => {
    const resigned = gameRecord(
      finishedGame({ winner: 1, reason: 'resign' }, full, guest),
      'u',
      1
    )!;
    expect([resigned.reason, resigned.winnerSeat, ...resigned.seats.map((s) => s.outcome)]).toEqual(
      ['resign', 1, 'loss', 'win']
    );
  });

  it('records a forfeit as a counted loss for the slow player', () => {
    const forfeited = gameRecord(
      finishedGame({ winner: 1, reason: 'forfeit' }, full, guest),
      'u',
      1
    )!;
    expect([forfeited.reason, ...forfeited.seats.map((s) => s.outcome)]).toEqual([
      'forfeit',
      'loss',
      'win',
    ]);
  });

  it('records no game for a game called off: it is not a game', () => {
    for (const by of [0, 1, null] as const)
      expect(
        gameRecord(finishedGame({ winner: null, reason: 'abandoned', by }, full, guest), 'u', 1)
      ).toBeNull();
  });

  it('records no game for a round still being placed or played, or one that never started', () => {
    const game = newGame('abc234', {
      word: 'BINGO',
      fill: 'manual',
      starts: 'creator',
      turnSeconds: 30,
    });
    expect(gameRecord(game, 'u', 9)).toBeNull();
    join(game, 'a', 'Ann', 1, Math.random, full);
    join(game, 'b', 'Bob', 2);
    expect(gameRecord(game, 'u', 9)).toBeNull(); // placing
    const playing = newGame('abc234', {
      word: 'BINGO',
      fill: 'random',
      starts: 'creator',
      turnSeconds: 0,
    });
    join(playing, 'a', 'Ann', 1, Math.random, full);
    join(playing, 'b', 'Bob', 2);
    call(playing, playing.turn, 7, 3);
    expect(gameRecord(playing, 'u', 9)).toBeNull(); // playing, left behind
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

  describe('what a replay needs', () => {
    const none: PlayerAccount | null = null;
    const played = () => {
      const game = newGame('abc234', {
        word: 'BINGO',
        fill: 'random',
        starts: 'opponent',
        turnSeconds: 60,
      });
      join(game, 'a', 'Ann', 100, undefined, full);
      join(game, 'b', 'Bob', 200, undefined, none);
      call(game, game.turn, 7, 300);
      call(game, game.turn, 9, 350);
      game.phase = 'finished';
      game.result = { winner: 0, reason: 'resign' };
      return game;
    };
    it('keeps who started, the settings, the rules version and one move per call', () => {
      const game = played();
      const record = gameRecord(game, 'u', 1)!;
      expect(record).toMatchObject({ rules: 1, starts: 'opponent', turnSeconds: 60, firstSeat: 1 });
      expect(record.moves).toEqual([
        [1, 100, 0],
        [0, 50, 0],
      ]);
    });
    it('keeps the boards each seat went through, as numbers in text, with how the played one was made', () => {
      const game = played();
      const record = gameRecord(game, 'u', 1)!;
      const [first] = record.seats[0].boardPath!;
      expect(first![0]).toBe(rankKey(rankOf(game.players[0]!.board!)!, 5));
      expect(record.seats[0]).toMatchObject({ boardHow: 'dealt', boardPattern: null, edited: 0 });
    });
    it('leaves the moves out when the round began before they were kept', () => {
      const old = played();
      old.moves = [[1, 100, 0]]; // one call kept of two
      expect(gameRecord(old, 'u', 1)!.moves).toBeNull();
    });
  });
});
