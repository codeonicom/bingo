import { describe, expect, it, vi } from 'vitest';
import { realGame } from '../shared/computer.test-helpers';
import { computerReportFor, newGameId, reportComputerGame } from './report';
import { forgetTickets } from './account';
import { rankKey, rankOf } from '../shared/rank';

const keyOf = (board: number[]) => rankKey(rankOf(board)!, 5);
const UUID = '3f1c2a4e-5b6d-4e8f-9a0b-1c2d3e4f5a6b';

it('describes a finished game against the computer for the server', () => {
  const game = realGame();
  expect(computerReportFor(game, UUID, 5)).toEqual({
    id: UUID,
    startedAt: 5,
    word: 'BINGO',
    boards: [game.players[0]!.board, game.players[1]!.board],
    called: game.called,
    result: game.result,
    boardLogs: [
      [{ rank: keyOf(game.players[0]!.board!), how: 'dealt', pattern: null }],
      [{ rank: keyOf(game.players[1]!.board!), how: 'dealt', pattern: null }],
    ],
  });
});

describe('reporting a game', () => {
  const report = computerReportFor(realGame(), UUID, 5);
  const known = (ticket: string | null) => ({
    ticket,
    expires: Date.now() + 600_000,
    account: ticket ? { id: 'g', kind: 'guest' as const, name: 'Ann', handle: null } : null,
  });

  it('asks for a ticket that makes a guest, then sends the report with it', async () => {
    forgetTickets();
    const calls: [string, RequestInit][] = [];
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return Response.json(url.endsWith('/api/ticket') ? known('tkt') : { recorded: true });
    });
    vi.stubGlobal('location', { hostname: '127.0.0.1' });
    vi.stubGlobal('fetch', fetcher);
    await reportComputerGame(report, 'Ann');
    vi.unstubAllGlobals();
    expect(JSON.parse(calls[0]![1].body as string)).toMatchObject({ create: true, name: 'Ann' });
    const [url, init] = calls[1]!;
    expect(url).toBe('/api/games/computer');
    expect(init).toMatchObject({
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tkt' },
    });
    expect(JSON.parse(init.body as string)).toEqual(JSON.parse(JSON.stringify(report)));
  });

  it('sends nothing when there is no ticket, and swallows every failure', async () => {
    forgetTickets();
    const fetcher = vi.fn(async () => Response.json(known(null)));
    vi.stubGlobal('location', { hostname: '127.0.0.1' });
    vi.stubGlobal('fetch', fetcher);
    await expect(reportComputerGame(report, 'Ann')).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    forgetTickets();
    const failing = vi.fn(async (url: string) => {
      if (url.endsWith('/api/ticket')) return Response.json(known('tkt'));
      throw new TypeError('offline');
    });
    vi.stubGlobal('fetch', failing);
    await expect(reportComputerGame(report, 'Ann')).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });
});

describe('a game id', () => {
  const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  it('uses randomUUID when there is one', () => {
    expect(
      newGameId({ randomUUID: () => UUID, getRandomValues: crypto.getRandomValues.bind(crypto) })
    ).toBe(UUID);
  });
  it('builds a v4 id when a plain-http page has no randomUUID', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const id = newGameId({ getRandomValues: crypto.getRandomValues.bind(crypto) });
      expect(id).toMatch(V4);
      ids.add(id);
    }
    expect(ids.size).toBe(50);
  });
});
