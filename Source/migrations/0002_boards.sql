-- The board index and the replay details. Only adds: the code that ran before this keeps working with it applied.

-- One row per different board ever seen. rank: decimal, zero-padded to the width of (n*n)! - 1.
CREATE TABLE boards (
  n INTEGER NOT NULL CHECK (n BETWEEN 4 AND 8),
  rank TEXT NOT NULL CHECK (rank NOT GLOB '*[^0-9]*' AND length(rank) =
    CASE n WHEN 4 THEN 14 WHEN 5 THEN 26 WHEN 6 THEN 42 WHEN 7 THEN 63 ELSE 90 END),
  shape TEXT NOT NULL,                -- the smallest rank among its rearrangements that keep every line a line, same width
  first_at INTEGER NOT NULL,          -- the start of the UTC day it was first seen from either place, ms since 1970
  server_times INTEGER NOT NULL,      -- how many times the server dealt or accepted it
  browser_times INTEGER NOT NULL,     -- how many times a computer game reported it
  PRIMARY KEY (n, rank)
) WITHOUT ROWID;
CREATE INDEX boards_shape ON boards(n, shape);

-- One row per sighting. Anonymous: no game id, room id, seat or account. flush is a random batch id
-- ('c:' + report id for a computer game).
CREATE TABLE deals (
  flush TEXT NOT NULL,
  seq INTEGER NOT NULL,
  n INTEGER NOT NULL,
  rank TEXT NOT NULL,
  at INTEGER NOT NULL,                -- the start of the UTC day, ms since 1970: no moment, so no game can be found by its time
  dealt_in TEXT NOT NULL CHECK (dealt_in IN ('server', 'browser')),
  how TEXT NOT NULL CHECK (how IN ('dealt', 'jumbled', 'pattern', 'edited', 'placed')),
  pattern TEXT,                       -- a pattern id, or NULL
  played INTEGER NOT NULL CHECK (played IN (0, 1)),   -- the board of a counted game
  PRIMARY KEY (flush, seq)
) WITHOUT ROWID;

-- Running totals, so the dashboard never counts a table, kept apart by where the board was dealt.
-- name: 'seen', 'distinct', 'shapes', 'played', 'how:<how>', 'pattern:<id>', and 'line:<0..99>' (the number
-- line, counted only for boards made by chance: how 'dealt' or 'jumbled').
CREATE TABLE board_counts (
  n INTEGER NOT NULL,
  dealt_in TEXT NOT NULL CHECK (dealt_in IN ('server', 'browser')),
  name TEXT NOT NULL,
  value INTEGER NOT NULL,
  PRIMARY KEY (n, dealt_in, name)
) WITHOUT ROWID;

-- The first board seen for each size and place, written once.
CREATE TABLE board_firsts (
  n INTEGER NOT NULL,
  dealt_in TEXT NOT NULL,
  rank TEXT NOT NULL,
  at INTEGER NOT NULL,                -- the start of its UTC day
  PRIMARY KEY (n, dealt_in)
) WITHOUT ROWID;

-- Batches already written, so a retried batch changes nothing.
CREATE TABLE board_flushes (id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID; -- at: the start of the UTC day written

-- Batches that could not be written after 12 tries; body is the batch as JSON; at is the start of the UTC day.
CREATE TABLE board_dead (id TEXT PRIMARY KEY, at INTEGER NOT NULL, tries INTEGER NOT NULL, error TEXT, body TEXT NOT NULL) WITHOUT ROWID;

-- Which generation of data this is. The reset adds 1; a room remembers the value it was made under.
CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO meta (key, value) VALUES ('epoch', 1);

-- What a game needs to be replayed exactly. All of them are NULL on a game recorded before this.
ALTER TABLE games ADD COLUMN rules INTEGER;          -- RULES_VERSION in shared/game.ts, 1 from this merge
ALTER TABLE games ADD COLUMN starts TEXT CHECK (starts IN ('creator', 'opponent', 'random'));
ALTER TABLE games ADD COLUMN turn_seconds INTEGER CHECK (turn_seconds IN (0, 30, 60));
ALTER TABLE games ADD COLUMN first_seat INTEGER CHECK (first_seat IN (0, 1));
ALTER TABLE games ADD COLUMN moves TEXT;             -- JSON, one entry per call, in the order of `called`:
                                                     -- [seat, ran_ms, flags]; flags 1: the clock called it;
                                                     -- 2: the turn was paused at least once
ALTER TABLE games ADD COLUMN engine TEXT;            -- computer games: which computer player
ALTER TABLE games ADD COLUMN dealt_in TEXT CHECK (dealt_in IN ('server', 'browser'));
ALTER TABLE game_players ADD COLUMN board_how TEXT CHECK (board_how IN ('dealt', 'jumbled', 'pattern', 'edited', 'placed'));
ALTER TABLE game_players ADD COLUMN board_pattern TEXT;
ALTER TABLE game_players ADD COLUMN board_path TEXT; -- JSON: every board this seat went through this round, in order,
                                                     -- as [rank, how, pattern]; the last is the board played.
ALTER TABLE game_players ADD COLUMN edited INTEGER;  -- cells that differ from the last board the server gave this seat
