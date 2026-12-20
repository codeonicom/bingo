import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';

it('has the history tables, the abandons, the board index and the epoch, and no others of ours', async () => {
  const { results } = await env
    .DB!.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' AND name != 'd1_migrations' ORDER BY name"
    )
    .all();
  expect(results.map((row) => row.name)).toEqual([
    'abandons',
    'board_counts',
    'board_dead',
    'board_firsts',
    'board_flushes',
    'boards',
    'deals',
    'game_players',
    'games',
    'merged',
    'meta',
    'players',
  ]);
});
it('refuses a mode, reason or outcome outside the design', async () => {
  const game = (mode: string, reason: string) =>
    env
      .DB!.prepare(
        "INSERT INTO games (id, finished_at, mode, word, fill, reason, calls, called) VALUES (?, 1, ?, 'BINGO', 'random', ?, 0, '[]')"
      )
      .bind(crypto.randomUUID(), mode, reason)
      .run();
  await expect(game('blitz', 'win')).rejects.toThrow();
  await expect(game('link', 'timeout')).rejects.toThrow();
  await game('ranked', 'resign');
  await expect(
    env
      .DB!.prepare(
        "INSERT INTO game_players (game_id, seat, finished_at, outcome) VALUES ('x', 0, 1, 'lost')"
      )
      .run()
  ).rejects.toThrow();
});
it('indexes the lookups a merge or a forget makes', async () => {
  const { results } = await env
    .DB!.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('game_players_opponent', 'merged_to')"
    )
    .all();
  expect(results.map((row) => row.name).sort()).toEqual(['game_players_opponent', 'merged_to']);
});
it('starts at epoch 1, with no seed in the totals', async () => {
  const meta = await env.DB!.prepare("SELECT value FROM meta WHERE key = 'epoch'").first();
  expect(meta).toEqual({ value: 1 });
  for (const table of ['board_counts', 'board_firsts', 'boards', 'deals'])
    expect(await env.DB!.prepare('SELECT COUNT(*) AS n FROM ' + table).first<number>('n')).toBe(0);
});
it('keeps a row written the old way, with the new columns empty', async () => {
  const id = crypto.randomUUID();
  await env
    .DB!.prepare(
      "INSERT INTO games (id, finished_at, mode, word, fill, reason, calls, called) VALUES (?, 1, 'link', 'BINGO', 'random', 'win', 0, '[]')"
    )
    .bind(id)
    .run();
  await env
    .DB!.prepare(
      "INSERT INTO game_players (game_id, seat, finished_at, outcome) VALUES (?, 0, 1, 'win')"
    )
    .bind(id)
    .run();
  expect(
    await env
      .DB!.prepare(
        'SELECT rules, starts, turn_seconds, first_seat, moves, engine, dealt_in FROM games WHERE id = ?'
      )
      .bind(id)
      .first()
  ).toEqual({
    rules: null,
    starts: null,
    turn_seconds: null,
    first_seat: null,
    moves: null,
    engine: null,
    dealt_in: null,
  });
  expect(
    await env
      .DB!.prepare(
        'SELECT board_how, board_pattern, board_path, edited FROM game_players WHERE game_id = ?'
      )
      .bind(id)
      .first()
  ).toEqual({
    board_how: null,
    board_pattern: null,
    board_path: null,
    edited: null,
  });
});
it('refuses a board key of the wrong width or a place that is neither server nor browser', async () => {
  const board = (rank: string) =>
    env
      .DB!.prepare(
        'INSERT INTO boards (n, rank, shape, first_at, server_times, browser_times) VALUES (5, ?, ?, 1, 1, 0)'
      )
      .bind(rank, rank)
      .run();
  await expect(board('123')).rejects.toThrow();
  await expect(board('x'.repeat(26))).rejects.toThrow();
  await board('1'.repeat(26));
  await expect(
    env
      .DB!.prepare(
        "INSERT INTO board_counts (n, dealt_in, name, value) VALUES (5, 'cloud', 'seen', 1)"
      )
      .run()
  ).rejects.toThrow();
});
