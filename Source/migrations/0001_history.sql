-- One row per recorded game. id: the room's uid + ':' + round, or 'c:' + a uuid for a game against the computer.
CREATE TABLE games (
  id TEXT PRIMARY KEY,
  started_at INTEGER,                 -- when both players were seated for this round; NULL for a game that began before recording existed
  finished_at INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('computer', 'link', 'casual', 'ranked')),
  word TEXT NOT NULL,
  fill TEXT NOT NULL CHECK (fill IN ('random', 'manual')),
  reason TEXT NOT NULL CHECK (reason IN ('win', 'draw', 'forfeit', 'resign', 'abandoned')),
  winner_seat INTEGER CHECK (winner_seat IN (0, 1)),
  calls INTEGER NOT NULL,
  called TEXT NOT NULL,               -- JSON array of the numbers called, in order, so a history can draw the final boards
  waited_ms INTEGER                   -- quick-match waiting time; the lobby (phase 5) fills it
);
CREATE INDEX games_finished ON games(finished_at);
-- Each seat of a game. finished_at is copied from games so one player's history is one index.
CREATE TABLE game_players (
  game_id TEXT NOT NULL,
  seat INTEGER NOT NULL CHECK (seat IN (0, 1)),
  finished_at INTEGER NOT NULL,
  account_id TEXT,                    -- NULL: no account (no ticket, or the computer); 'gone-…': deleted or lapsed
  account_kind TEXT CHECK (account_kind IN ('guest', 'full')),   -- as it was at the time of the game
  opponent_id TEXT,
  name TEXT,                          -- the name shown in that game; NULL once the account is gone
  outcome TEXT NOT NULL CHECK (outcome IN ('win', 'loss', 'draw', 'abandoned')),
  board TEXT,                         -- JSON; NULL when the board was never placed
  rating_before INTEGER,              -- ranking (phase 6)
  rating_after INTEGER,
  PRIMARY KEY (game_id, seat)
);
CREATE INDEX game_players_account ON game_players(account_id, finished_at);
CREATE INDEX game_players_pair ON game_players(account_id, opponent_id);
CREATE INDEX game_players_opponent ON game_players(opponent_id);
-- An id that no longer exists, and where its games went: a full account after a merge, or a 'gone-…' id after a deletion or lapse.
CREATE TABLE merged (from_id TEXT PRIMARY KEY, to_id TEXT NOT NULL);
CREATE INDEX merged_to ON merged(to_id);
-- Each account as last seen on a ticket, so a profile can be found by username. Removed when the account is forgotten.
CREATE TABLE players (
  account_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('guest', 'full')),
  name TEXT NOT NULL,
  handle TEXT COLLATE NOCASE,
  updated INTEGER NOT NULL
);
CREATE INDEX players_handle ON players(handle);
