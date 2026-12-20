import { describe, expect, it } from 'vitest';
import { builtGame, realGame, seeded } from '../shared/computer.test-helpers';
import { computerReportFor } from '../shared/computer-report';
import type { BoardLogged } from '../shared/messages';
import { PATTERNS, patternBoard } from '../shared/patterns';
import { rankKey, rankOf } from '../shared/rank';
import { type Board, randomBoard } from '../shared/rules';
import { computerBatch, checkBoardLogs, dealtLogs } from './computer-boards';

const UUID = '3f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b';
const keyOf = (board: Board) => rankKey(rankOf(board)!, 5)!;
const entry = (
  board: Board,
  how: BoardLogged['how'] = 'jumbled',
  pattern: string | null = null
): BoardLogged => ({ rank: keyOf(board), how, pattern });

const random = seeded(7);
/** Boards made by chance, different from each other. */
const chance = (count: number): Board[] =>
  Array.from({ length: count }, () => randomBoard(5, random));
const [played, computers] = chance(2) as [Board, Board];
const ONE_EACH: [BoardLogged[], BoardLogged[]] = [
  [entry(played, 'dealt')],
  [entry(computers, 'dealt')],
];
const check = (mine: BoardLogged[], theirs = ONE_EACH[1]) =>
  checkBoardLogs([mine, theirs], [played, computers]);
/** A log of one board dealt, `jumbles` jumbled, and the patterns given, with the played board last. */
const logOf = (
  jumbles: number,
  patterns: string[],
  last: BoardLogged = entry(played, 'edited')
) => [
  entry(chance(1)[0]!, 'dealt'),
  ...chance(jumbles).map((board) => entry(board)),
  ...patterns.map((id) => entry(patternBoard(id, 5)!, 'pattern', id)),
  last,
];
const nine = PATTERNS.map((pattern) => pattern.id);

describe('the boards of an honest game against the computer', () => {
  it('are accepted: the log the builder wrote, the played board last, nothing in the log twice', () => {
    const game = builtGame();
    const report = computerReportFor(game, UUID, 0);
    const steps = checkBoardLogs(report.boardLogs, report.boards)!;
    expect(steps[0].length).toBeGreaterThan(3);
    expect(steps[0].at(-1)![0]).toBe(keyOf(report.boards[0]));
    expect(steps[1]).toEqual([[keyOf(report.boards[1]), 'dealt', null]]);
    expect(new Set(steps[0].map((step) => step[0])).size).toBe(steps[0].length);
  });

  it('are accepted when only dealt, and when an old tab sent no log', () => {
    const game = realGame();
    const report = computerReportFor(game, UUID, 0);
    expect(checkBoardLogs(report.boardLogs, report.boards)).not.toBeNull();
    expect(checkBoardLogs(dealtLogs(report.boards), report.boards)).not.toBeNull();
  });

  it('are accepted at the most a round can make, and over it by one board are not', () => {
    const most = logOf(20, nine);
    expect(most).toHaveLength(31);
    expect(check(most)).not.toBeNull();
    expect(check([...most.slice(0, -1), entry(chance(1)[0]!), most.at(-1)!])).toBeNull();
  });

  it('keep the label the server finds: a board built by hand that is a pattern says so', () => {
    const snake = patternBoard('snake', 5)!;
    const steps = checkBoardLogs(
      [[entry(played, 'dealt'), entry(snake, 'placed', 'snake')], ONE_EACH[1]],
      [snake, computers]
    )!;
    expect(steps[0].at(-1)).toEqual([keyOf(snake), 'placed', 'snake']);
  });
});

describe('a log that is not one a round could have made is refused', () => {
  const snake = patternBoard('snake', 5)!;
  const other = chance(1)[0]!;
  // [what is wrong, the player's log, the board the report says was played]
  const lies: [string, unknown, Board][] = [
    ['a log of nothing', [], played],
    ['a log that is not a list', 'x', played],
    ['a last board that is not the one played', [entry(played, 'dealt'), entry(other)], played],
    ['the same board twice', [entry(played, 'dealt'), entry(played, 'jumbled')], played],
    ['twenty-one jumbles', logOf(21, []), played],
    ['two boards dealt', [entry(other, 'dealt'), entry(played, 'dealt')], played],
    [
      'two boards edited by hand',
      [entry(other, 'edited'), entry(chance(1)[0]!, 'placed'), entry(played, 'dealt')],
      played,
    ],
    ['a how that is no way to make a board', [entry(played, 'stolen' as never)], played],
    ['a rank of the wrong width', [{ ...entry(played, 'dealt'), rank: '12' }], played],
    ['a rank that is not digits', [{ ...entry(played, 'dealt'), rank: 'x'.repeat(26) }], played],
    ['a rank past the last board', [{ ...entry(played, 'dealt'), rank: '9'.repeat(26) }], played],
    ['an entry that is not an object', [entry(other, 'dealt'), 'x'], played],
    ['a pattern that is not a string', [{ ...entry(played, 'dealt'), pattern: 5 }], played],
    ['a board called a pattern that is not one', [entry(played, 'pattern', 'snake')], played],
    ['a pattern named for a board that is not it', [entry(played, 'edited', 'typewriter')], played],
    ['a pattern board called another pattern', [entry(snake, 'pattern', 'typewriter')], snake],
    ['a pattern board dealt by chance, with no pattern named', [entry(snake, 'dealt')], snake],
    ['a pattern board jumbled, with its pattern named', [entry(snake, 'jumbled', 'snake')], snake],
  ];
  it.each(lies)('%s', (_, log, board) => {
    expect(checkBoardLogs([log, ONE_EACH[1]], [board, computers])).toBeNull();
  });

  const computerLies = {
    'two boards for the computer': [entry(computers, 'dealt'), entry(computers, 'dealt')],
    'a jumble for the computer': [entry(computers, 'jumbled')],
    'a pattern for the computer': [entry(computers, 'pattern', null)],
    'a computer log that is not its board': [entry(played, 'dealt')],
    'an empty computer log': [],
  };
  it.each(Object.entries(computerLies))('%s', (_, theirs) => {
    expect(check(ONE_EACH[0], theirs)).toBeNull();
  });

  it('is refused when there are not two logs', () => {
    for (const logs of [undefined, null, 'x', [], [ONE_EACH[0]], [...ONE_EACH, ONE_EACH[0]]])
      expect(checkBoardLogs(logs, [played, computers])).toBeNull();
  });
});

describe('the batch of a checked report', () => {
  const steps = checkBoardLogs([logOf(3, ['snake']), ONE_EACH[1]], [played, computers])!;
  const batch = computerBatch('c:' + UUID, steps, 1_700_000_123_456);

  it('is one batch under the report id, of browser boards, with the server own day', () => {
    expect(batch).toMatchObject({ id: 'c:' + UUID, n: 5, dealtIn: 'browser' });
    expect(batch.deals).toHaveLength(steps[0].length + 1);
    expect(
      batch.deals.every((deal) => deal.at === 1_700_000_123_456 - (1_700_000_123_456 % 86_400_000))
    ).toBe(true);
  });

  it('marks only the board each seat played as played, and counts a pattern board as no chance board', () => {
    expect(batch.deals.filter((deal) => deal.played)).toHaveLength(2);
    const snake = batch.deals.find((deal) => deal.pattern === 'snake')!;
    expect(snake).toMatchObject({ how: 'pattern', line: null, played: false });
  });
});
