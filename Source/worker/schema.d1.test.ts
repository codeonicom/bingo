import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';

it('has the phase 2 tables and no others of ours', async () => {
  const { results } = await env
    .DB!.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' AND name != 'd1_migrations' ORDER BY name"
    )
    .all();
  expect(results.map((row) => row.name)).toEqual(['game_players', 'games', 'merged', 'players']);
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
