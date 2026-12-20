import { describe, expect, it } from 'vitest';
import { place } from '../shared/game';
import { builtGame, realGame } from '../shared/computer.test-helpers';
import { computerReportFor } from '../shared/computer-report';
import { checkComputerReport, COMPUTER_GAMES_PER_HOUR } from './computer-report';
import type { GameRecord } from './record';

const UUID = '3f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b';
const NOW = 2_000_000_000_000;
const HOUR = 3_600_000;
const ann = { account: { id: 'f-1', kind: 'full' as const, handle: 'ann' }, name: 'Ann' };
const CANNOT = 'That game report could not be read.';

it('allows sixty a hour', () => expect(COMPUTER_GAMES_PER_HOUR).toBe(60));

describe('checking a report of a game against the computer', () => {
  it('accepts a game that was really played', () => {
    const game = builtGame();
    const record = checkComputerReport(
      computerReportFor(game, UUID, NOW - 60_000),
      ann,
      NOW
    ) as GameRecord;
    expect(record).toMatchObject({
      id: 'c:' + UUID,
      mode: 'computer',
      fill: 'manual',
      dealtIn: 'browser',
      reason: game.result!.reason,
      winnerSeat: game.result!.winner,
      startedAt: NOW - 60_000,
      finishedAt: NOW,
    });
    expect(record.seats[0]).toMatchObject({ account: ann.account, name: 'Ann' });
    expect(record.seats[1]).toMatchObject({ account: null, name: 'Computer' });
  });

  it('keeps how each board was made, and the boards each seat went through', () => {
    const report = computerReportFor(builtGame(), UUID, NOW);
    const record = checkComputerReport(report, ann, NOW) as GameRecord;
    const [mine, computers] = report.boardLogs!;
    expect(record.seats[0]).toMatchObject({
      boardHow: 'edited',
      boardPattern: null,
      boardPath: mine.map((entry) => [entry.rank, entry.how, entry.pattern]),
    });
    expect(record.seats[1]).toMatchObject({
      boardHow: 'dealt',
      edited: 0,
      boardPath: [[computers[0]!.rank, 'dealt', null]],
    });
  });

  it('is a manual fill only when the played board was made by hand, and edited is 0 otherwise', () => {
    const handMade = checkComputerReport(computerReportFor(builtGame(), UUID, NOW), ann, NOW);
    expect(handMade).toMatchObject({ fill: 'manual', seats: [{ edited: null }, { edited: 0 }] });
    const asDealt = builtGame(2, (game) => {
      place(game, 0, game.drafts![0]!.board, 1000);
    });
    expect(checkComputerReport(computerReportFor(asDealt, UUID, NOW), ann, NOW)).toMatchObject({
      fill: 'random',
      seats: [{ boardHow: 'dealt', edited: 0 }, { edited: 0 }],
    });
  });

  it('takes a report with no log, from a tab that is older than the builder, as two dealt boards', () => {
    const { boardLogs, ...old } = computerReportFor(realGame(), UUID, NOW);
    expect(boardLogs).toBeDefined();
    const record = checkComputerReport(old, ann, NOW) as GameRecord;
    expect(record).toMatchObject({ fill: 'random', dealtIn: 'browser' });
    expect(record.seats.map((seat) => seat.boardPath!.map((step) => step[1]))).toEqual([
      ['dealt'],
      ['dealt'],
    ]);
  });

  it('refuses a report whose log is not a log, even when everything else is right', () => {
    const good = computerReportFor(builtGame(), UUID, NOW);
    for (const boardLogs of [null, 'x', [], [[], []], [good.boardLogs![0]], { 0: [], 1: [] }])
      expect(checkComputerReport({ ...good, boardLogs }, ann, NOW)).toBe(CANNOT);
  });

  it('accepts real games whoever won, and a draw', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 80; seed++) {
      const game = realGame(seed);
      seen.add(String(game.result!.winner) + game.result!.reason);
      const record = checkComputerReport(
        computerReportFor(game, UUID, NOW),
        ann,
        NOW
      ) as GameRecord;
      expect(typeof record).toBe('object');
      expect(record.seats.map((seat) => seat.outcome)).toEqual(
        game.result!.winner === null
          ? ['draw', 'draw']
          : game.result!.winner === 0
            ? ['win', 'loss']
            : ['loss', 'win']
      );
    }
    expect(seen.has('0win') && seen.has('1win')).toBe(true);
  });

  it('refuses a claimed win the boards do not show, and calls after the end', () => {
    const report = computerReportFor(realGame(), UUID, NOW);
    const flipped = {
      ...report,
      result: { ...report.result, winner: report.result.winner === 0 ? 1 : 0 },
    };
    expect(typeof checkComputerReport(flipped, ann, NOW)).toBe('string');
    const extra = {
      ...report,
      called: [
        ...report.called,
        [...Array(25).keys()].map((i) => i + 1).find((n) => !report.called.includes(n))!,
      ],
    };
    expect(typeof checkComputerReport(extra, ann, NOW)).toBe('string');
  });

  it('refuses a game that ended earlier than its calls, and one that has not ended', () => {
    const report = computerReportFor(realGame(), UUID, NOW);
    expect(
      typeof checkComputerReport({ ...report, called: report.called.slice(0, -1) }, ann, NOW)
    ).toBe('string');
    expect(
      typeof checkComputerReport({ ...report, result: { winner: null, reason: 'draw' } }, ann, NOW)
    ).toBe('string');
  });

  it('refuses junk', () => {
    const good = computerReportFor(realGame(), UUID, NOW);
    for (const bad of [
      null,
      'x',
      [],
      { ...good, id: 'nope' },
      { ...good, id: UUID.toUpperCase() },
      { ...good, word: 'HELLO' },
      { ...good, called: [1, 1] },
      { ...good, called: [26] },
      { ...good, called: [1.5] },
      { ...good, called: 'x' },
      { ...good, boards: [[1], good.boards[1]] },
      { ...good, boards: 'x' },
      { ...good, result: null },
      { ...good, result: { winner: 2, reason: 'win' } },
      { ...good, result: { winner: 0, reason: 'resign' } },
    ])
      expect(checkComputerReport(bad, ann, NOW)).toBe(CANNOT);
  });

  it("takes a forfeit only as the player's loss", () => {
    const game = realGame();
    const base = computerReportFor(game, UUID, NOW);
    const forfeit = {
      ...base,
      called: base.called.slice(0, 3),
      result: { winner: 1, reason: 'forfeit' },
    };
    expect(checkComputerReport(forfeit, ann, NOW)).toMatchObject({
      reason: 'forfeit',
      winnerSeat: 1,
    });
    expect(
      checkComputerReport({ ...forfeit, result: { winner: 0, reason: 'forfeit' } }, ann, NOW)
    ).toBe(CANNOT);
    expect(
      checkComputerReport({ ...forfeit, result: { winner: null, reason: 'forfeit' } }, ann, NOW)
    ).toBe(CANNOT);
    // a forfeit cannot be claimed for a game that had already ended
    expect(checkComputerReport({ ...forfeit, called: base.called }, ann, NOW)).toBe(CANNOT);
  });

  it("takes a resignation like a forfeit: only as the player's loss, and not for a game that had already ended", () => {
    const base = computerReportFor(realGame(), UUID, NOW);
    const resign = {
      ...base,
      called: base.called.slice(0, 3),
      result: { winner: 1, reason: 'resign' },
    };
    expect(checkComputerReport(resign, ann, NOW)).toMatchObject({
      reason: 'resign',
      winnerSeat: 1,
      seats: [{ outcome: 'loss' }, { outcome: 'win' }],
    });
    expect(
      checkComputerReport({ ...resign, result: { winner: 0, reason: 'resign' } }, ann, NOW)
    ).toBe(CANNOT);
    expect(
      checkComputerReport({ ...resign, result: { winner: null, reason: 'resign' } }, ann, NOW)
    ).toBe(CANNOT);
    expect(checkComputerReport({ ...resign, called: base.called }, ann, NOW)).toBe(CANNOT);
  });

  it('refuses a game called off, which is never reported', () => {
    const base = computerReportFor(realGame(), UUID, NOW);
    expect(
      checkComputerReport(
        { ...base, called: [], result: { winner: null, reason: 'abandoned' } },
        ann,
        NOW
      )
    ).toBe(CANNOT);
  });

  it('drops a start time that is in the future or over 6 hours old', () => {
    const game = realGame();
    const at = (startedAt: unknown) =>
      (
        checkComputerReport(
          { ...computerReportFor(game, UUID, 0), startedAt },
          ann,
          NOW
        ) as GameRecord
      ).startedAt;
    expect(at(NOW + 1)).toBeNull();
    expect(at(NOW - 6 * HOUR - 1)).toBeNull();
    expect(at(NOW - 6 * HOUR)).toBe(NOW - 6 * HOUR);
    expect(at(NOW)).toBe(NOW);
    expect(at('soon')).toBeNull();
    expect(at(NaN)).toBeNull();
  });
});
