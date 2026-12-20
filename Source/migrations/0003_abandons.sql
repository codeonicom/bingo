-- The games a player abandoned, for the count of the last 30 days. Only adds: the code that ran before this keeps working with it applied.
-- An abandoned game is not a game, so it leaves no game record; this is its only trace, one row for the one account charged,
-- written once per game. The count is read at read time (at > now - 30 days); a daily run deletes the older rows.
CREATE TABLE abandons (
  game_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  at INTEGER NOT NULL                 -- when the game was abandoned, ms since 1970
) WITHOUT ROWID;
CREATE INDEX abandons_account ON abandons(account_id, at);
