import { describe, expect, it } from 'vitest';
import { settleLog } from './board-log';
import { choosePattern, jumble } from './builder';
import { builtGame, playOut, seeded } from './computer.test-helpers';
import { COMPUTER, computerPlaces, endRound, PLAYER, startComputerGame } from './computer-game';
import { computerReportFor } from './computer-report';
import { giveUp, place, rematch } from './game';
import { patternBoard } from './patterns';
import { rankKey, rankOf } from './rank';

const keyOf = (board: number[]) => rankKey(rankOf(board)!, 5);

describe('a game against the computer', () => {
  it('opens in the builder: the player has a board to work on and no clock runs, the computer has used its own', () => {
    const game = startComputerGame('Ann', 1000, seeded(1));
    expect(game.phase).toBe('placing');
    expect(game.deadline).toBeNull();
    expect(game.drafts![PLAYER]).not.toBeNull();
    expect(game.players[PLAYER]!.board).toBeNull();
    expect(game.players[COMPUTER]!.board).toEqual(game.boardLog![1]!.board);
    // one board logged for each seat so far: what they were dealt
    expect(game.boardLog!.map((entry) => [entry.seat, entry.how])).toEqual([
      [0, 'dealt'],
      [1, 'dealt'],
    ]);
  });

  it('starts when the player uses a board, and never on a clock', () => {
    const game = startComputerGame('Ann', 1000, seeded(2));
    expect(place(game, PLAYER, game.drafts![PLAYER]!.board, 5000)).toBeNull();
    expect(game.phase).toBe('playing');
    expect(game.startedBy).toBe(PLAYER);
  });

  it('refuses a jumble past twenty and a pattern that is not offered, in the words of a room', () => {
    const game = startComputerGame('Ann', 1000, seeded(3));
    for (let count = 0; count < 20; count++) jumble(game, PLAYER, 1000, seeded(count + 10));
    expect(jumble(game, PLAYER, 1000)).toBe('No jumbles left. Swap cells or pick a pattern.');
    expect(choosePattern(game, PLAYER, 'nope', 1000)).toBe(
      'That pattern is not offered for this board size.'
    );
  });

  it('reports the boards it went through, each once, the one played last', () => {
    const game = builtGame(4);
    const report = computerReportFor(game, '3f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b', 0);
    const [mine, theirs] = report.boardLogs!;
    expect(mine.map((entry) => entry.how)).toEqual([
      'dealt',
      'jumbled',
      'pattern',
      'jumbled',
      'edited',
    ]);
    expect(mine.at(-1)!.rank).toBe(keyOf(report.boards[0]));
    expect(mine.find((entry) => entry.how === 'pattern')).toEqual({
      rank: keyOf(patternBoard('snake', 5)!),
      how: 'pattern',
      pattern: 'snake',
    });
    expect(theirs).toEqual([{ rank: keyOf(report.boards[1]), how: 'dealt', pattern: null }]);
    expect(new Set(mine.map((entry) => entry.rank)).size).toBe(mine.length);
  });

  it('puts a board the player came back to last, and still logs it once', () => {
    const game = startComputerGame('Ann', 1000, seeded(5));
    const first = [...game.drafts![PLAYER]!.board];
    jumble(game, PLAYER, 1000, seeded(6));
    place(game, PLAYER, first, 2000); // the board it was first dealt
    playOut(game, seeded(9));
    const [mine] = computerReportFor(game, '3f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b', 0).boardLogs!;
    expect(mine.map((entry) => entry.how)).toEqual(['jumbled', 'dealt']);
    expect(mine.at(-1)!.rank).toBe(keyOf(first));
  });

  it('builds again after a rematch with a fresh log, and a settled round leaves nothing to carry', () => {
    const game = builtGame(6);
    expect(settleLog(game).length).toBeGreaterThan(2);
    rematch(game, COMPUTER, 9000);
    rematch(game, PLAYER, 9000);
    computerPlaces(game, 9000);
    expect(game.phase).toBe('placing');
    expect(game.boardLog!.map((entry) => entry.round)).toEqual([2, 2]);
    expect(game.jumbles).toEqual([0, 0]);
  });
});

describe('the rounds of a game against the computer, as the screen plays them', () => {
  const ID = '3f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b';
  it('builds, plays, reports its boards, and builds again with a fresh log', () => {
    const game = startComputerGame('Ann', 1000, seeded(8));
    jumble(game, PLAYER, 1000, seeded(9));
    const used = [...game.drafts![PLAYER]!.board];
    expect(place(game, PLAYER, used, 2000)).toBeNull();
    playOut(game, seeded(10));
    const report = endRound(game, ID, 2000)!;
    expect(report.boardLogs![0].map((entry) => entry.how)).toEqual(['dealt', 'jumbled']);
    expect(report.boardLogs![0].at(-1)!.rank).toBe(keyOf(used));
    // settled: nothing is carried to the next round, and the room's cap starts afresh
    expect(game.boardLog).toEqual([]);
    expect(game.boardsLogged).toBe(0);
    rematch(game, COMPUTER, 3000);
    rematch(game, PLAYER, 3000);
    computerPlaces(game, 3000);
    expect(game.boardLog!.map((entry) => [entry.round, entry.how])).toEqual([
      [2, 'dealt'],
      [2, 'dealt'],
    ]);
    place(game, PLAYER, game.drafts![PLAYER]!.board, 4000);
    playOut(game, seeded(11));
    const second = endRound(game, ID, 4000)!;
    expect(second.boardLogs![0]).toHaveLength(1);
    expect(second.boardLogs![0][0]!.rank).not.toBe(report.boardLogs![0][0]!.rank);
  });

  it('sends nothing for a game called off, and still settles it', () => {
    const game = startComputerGame('Ann', 1000, seeded(12));
    place(game, PLAYER, game.drafts![PLAYER]!.board, 2000);
    giveUp(game, PLAYER, true);
    expect(game.result!.reason).toBe('abandoned');
    expect(endRound(game, ID, 2000)).toBeNull();
    expect(game.boardLog).toEqual([]);
  });
});
