import { describe, expect, it } from 'vitest';
import { settleLog } from './board-log';
import { choosePattern, jumble } from './builder';
import { builtGame, playOut, seeded } from './computer.test-helpers';
import { COMPUTER, computerPlaces, PLAYER, startComputerGame } from './computer-game';
import { computerReportFor } from './computer-report';
import { place, rematch } from './game';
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
