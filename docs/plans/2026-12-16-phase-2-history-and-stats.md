# Phase 2: History and Player Stats Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bingo records every finished game exactly once in its own D1 database, for guests and signed-in players alike, and shows each player their history, overall stats and head-to-head records; games against the computer are reported and counted; the CodeOni Passport tells Bingo when a guest merges, an account is deleted or a guest lapses, puts a player's games in their data download, removes guests unused for 3 months, and clears old rows.

**Architecture:** Two parts, shipped in order. **Part 1 (Bingo)** adds a D1 database `bingo`. A room builds a record when a game ends, keeps it in the room's own storage in the same write as the final state, then writes it to D1 with `INSERT OR IGNORE`, and clears its copy only after that. If the write fails the room's alarm retries, and the room never deletes itself while a record waits. New `/api/me`, `/api/me/games` and `/api/players/HANDLE` routes answer from D1, with the player named by a ticket in an `Authorization` header. The app gets `/me` and `/u/HANDLE` screens. A named entrypoint `Games` gives the CodeOni Passport three private calls: `mergeAccount`, `forgetAccount` and `exportAccount`. **Part 2 (Passport)** writes a row to a `game_notices` table in the same batch as each merge, deletion or lapse. It sends those rows to Bingo through a service binding and deletes each row once Bingo has it. A daily cron lapses old guests, clears old rows and sends any rows still waiting.

**Tech Stack:** TypeScript, Cloudflare Workers, D1, Durable Objects (SQLite storage, alarms), Workers RPC (`WorkerEntrypoint`, service bindings), Cron Triggers, Vitest 4 (+ `@cloudflare/vitest-plugin` for D1 tests, now in Bingo too), React 19, Node 22 for live tests.

**Spec:** `D:\Code\GitHub\bingo-nxn\docs\specs\2026-12-16-accounts-and-social-design.md`. Sections: "History and stats for a player", "Bingo database (D1)", "Recording a game exactly once", "Kinds of player", "Privacy", "Between the services", "Build order" (phase 2). Phase 1 (`docs/plans/2026-12-16-phase-1-accounts.md`) is merged and live in both repos.

## Global Constraints

- **Order:** Part 1 merges (Bingo deploys automatically on merge) before Part 2 deploys. The `Games` entrypoint Passport binds to must exist first. Remote migrations go on **before** the code that needs them merges or deploys (Owner steps).
- **Branches:** Bingo `features/history-and-stats`; Passport `features/game-records`. Both cut from `main`; work lands by pull request only.
- **Commits:** `feat:` / `fix:` / `chore:` / `docs:` + plain lowercase sentence. **No tool or AI attribution** in commits, code, comments, docs or PR text.
- **House style:** small single-purpose files, comments that say *why*, vitest units, a live `.mjs` test against a running copy.
- **Dependencies:** Bingo gains one devDependency, `@cloudflare/vitest-plugin` (install it first, then set `vitest` to the range its peer dependency names, as Passport did). Neither repo gets any new runtime dependency.
- **Times:** D1 columns hold milliseconds since 1970 (`Date.now()`).
- **Game ids:** a room's game is `uid + ':' + round` (`Saved.uid`, phase 0); a computer game is `'c:' + <uuid made by the browser>`.
- **What is recorded** (design "Recording a game exactly once"): a two-player game is recorded when at least one seat holds an account. A game with no account in either seat is not recorded. Every link game today is `mode = 'link'`. `casual` and `ranked` arrive with the lobby.
- **The vocabulary is fixed now, so later phases need no table rebuild:** `mode ∈ computer | link | casual | ranked`; `reason ∈ win | draw | forfeit | resign | abandoned`; seat `outcome ∈ win | loss | draw | abandoned`.
- **A forgotten account** (deleted, or a lapsed guest) is replaced everywhere by one id per account, `'gone-' + crypto.randomUUID()`, recorded in `merged(from_id → to_id)`. Its `name` in `game_players` becomes `NULL` and its `players` row is removed. Opponents see **"Deleted player"** when the seat's `account_kind` was `full`, and **"Former guest"** when it was `guest`. *(my call: an id that belongs to nobody instead of `NULL` keeps phase 3's distinct-player counts true, with no person attached.)*
- **Guest lapse:** a guest whose `last_seen` is older than **90 days** (`GUEST_LAPSE_DAYS = 90`; the design's "3 months") is **deleted** with its sessions, and Bingo is told to forget it. *(my call: `accounts.status` has no "disabled" state, and a deleted row is what "gone from the player's point of view" means.)*
- **Who may see what:** a full account's profile (`/u/HANDLE`) shows overall stats to anyone. A guest's stats are visible only to that guest on `/me`. A history list is shown only to its owner. Head-to-head shows on a full account's profile to a viewer who has an account (guest or full) and is not that player.
- **Never log** tickets, cookies, tokens or email addresses. Errors are logged by `error.name` only. The development ticket key is trusted only on `localhost`, `127.0.0.1` and `[::1]` (`ticketKeyFor`, phase 1).
- **Previews** (`wrangler preview`) get no `DB` binding. With no binding nothing is recorded, and the history routes answer `503 { error: 'Game history is not kept on this copy.' }`.
- **Plan fit:** a link game writes 1 `games` row + 2 `game_players` rows + at most 2 `players` upserts. Reading a player's stats reads one row per game they played.

### Columns that exist now for later phases (no backfill, no schema rewrite)

| Later need | Column(s) written from phase 2 on |
|---|---|
| Phase 3: active players per day/week/month, guests vs full | `game_players.account_id`, `account_kind` (as at the time of the game), `finished_at` |
| Phase 3: new players, coming back after 1/7/30 days | the first `finished_at` per `account_id`. Merges move rows and forgetting keeps one stable `gone-…` id, so first days survive. |
| Phase 3: games per day by type, length in calls and minutes | `games.mode`, `finished_at`, `started_at`, `calls` |
| Phase 3: abandoned games, losses on the clock | `games.reason` (`abandoned`, `forfeit`) |
| Phase 5: quick-match waiting time | `games.waited_ms` (NULL until then) |
| Phase 6: rating history | `game_players.rating_before`, `rating_after` (NULL until then). The `ratings` table is new in phase 6, so nothing is rewritten. |

The design's `activity` table is not created. Every number it was meant to hold can be counted from `game_players` *(my call; phase 3 may add it as a cache)*. `daily` belongs to the lobby (phase 5).

## Review Focus

1. **A D1 write that committed but whose reply was lost** (a network blip after commit). The room retries, and the game must still be recorded exactly once. Pinned: Task 3 "writing the same record twice changes nothing"; Task 6 live step "a write that succeeded but looked failed is not recorded twice".
2. **A room reaching its one-day clean-up while a record is still waiting** (D1 down for hours). The room must not delete itself or the record. Pinned: Task 6 `mayDelete` test "never lets a room delete itself while a record waits".
3. **A game finishing after one seat's guest was merged or its account deleted** (the room still holds the old id, and tickets stay good for 10 minutes). The game must land under the full account, or under the `gone-` id with no name. Pinned: Task 3 tests "maps a merged guest…" and "a forgotten id…".
4. **A computer-game report as a real browser sends it, sent twice, or forged.** The browser sends a same-origin `fetch` with `keepalive`, with headers `Origin: <site>`, `Sec-Fetch-Site: same-origin`, `Sec-Fetch-Mode: cors` and `Content-Type: application/json`. It must be accepted. The same report sent again must be counted once. A claimed win that the boards and calls do not show must be refused. Pinned: Task 7 route tests and `checkComputerReport` tests.
5. **Bingo unreachable while Passport merges, deletes or lapses.** Passport's own action must succeed. The notice must wait and later be delivered in order (merge before forget). Pinned: Task 10 "a throwing Bingo leaves the notices, and they go later in order".

---

## What phase 1 taught us: every task must respect these

- **Real browsers send `Origin: null`** on a page's own form posts under `Referrer-Policy: no-referrer`, which once broke every Passport form. Bingo sets no referrer policy, so a same-origin `fetch` POST carries the real `Origin`. Bingo's `originAllowed` refuses the literal `null` (a sandboxed page), and must keep doing so. Every new POST route gets a test with real-browser headers. Bingo must not add `Referrer-Policy: no-referrer`.
- **`merged_from` rides on every ticket** for the life of the session (up to 400 days). Moving rows from a guest id must be safe to repeat, and cheap when it has already happened.
- **Tickets are not withdrawn.** A deleted account's ticket still checks out for up to 10 minutes, so a game can finish and be recorded after `forgetAccount`. Recording maps ids through `merged`.
- **A signed-in account can have `handle: null`.** New signed-in accounts are named `Player` until they rename.
- **Names come from other people.** Render them inside `<bdi>`.
- **The development key must never be trusted live.** Use `ticketKeyFor(env, request.url)` for every ticket check, never `env.TICKET_PUBLIC_KEY` directly.
- **Running locally:** Passport `npx wrangler dev --port 8789 --local-upstream 127.0.0.1:8789`; Bingo `npx wrangler dev --port 8788 --local-upstream 127.0.0.1:8788`. Open both on the same host name (`127.0.0.1`). Two local `wrangler dev` sessions find each other's service bindings through Wrangler's local dev registry.
- **Local D1 state is keyed by database id.** Apply local migrations again whenever `database_id` changes: `npx wrangler d1 migrations apply bingo --local`.
- **The vitest plugin reads `wrangler.jsonc`.** In Passport, run the existing suite right after adding a new binding (here, `services` and `triggers`). If the plugin rejects it, stop and report rather than working around it.
- **Passport ships only by `npx wrangler deploy`**, with the owner's approval. **Bingo ships when its PR merges** (Workers Builds). Workers Builds does not apply D1 migrations.
- **Passport's `/api/ticket` allows only the `Content-Type` header** cross-origin. Bingo's own routes are same-origin, so the app may send `Authorization` to Bingo, never to Passport.

---

## Part 1: Bingo (`D:\Code\GitHub\bingo-nxn`, branch `features/history-and-stats`)

Needs Owner step 1 (the database id) before Task 1 Step 2. If the id is not there yet, use `00000000-0000-0000-0000-000000000000` and apply the local migrations again once the real id is in.

### Task 1: The database, and a way to test SQL where it runs

**Files:**
- Create: `Source/migrations/0001_history.sql`
- Create: `Source/vitest.workers.config.ts`, `Source/worker/apply-migrations.ts`, `Source/worker/test-env.d.ts`
- Create: `Source/worker/schema.d1.test.ts`
- Modify: `wrangler.jsonc` (D1 binding), `Source/vite.config.ts` (`test.exclude` adds `**/*.d1.test.ts`), `Source/package.json`, `Source/tsconfig.worker.json` (`types` adds the plugin's types entry), `Source/worker/index.ts` (`Env` gains `DB?: D1Database`)

**Interfaces:**
- Produces: `Env.DB?: D1Database`. It is optional, because previews have none.
- Produces: `npm test` runs `vitest run && vitest run --config vitest.workers.config.ts`. Files named `*.d1.test.ts` run inside workerd with a migrated `env.DB` (import `env` from `cloudflare:workers`, as Passport's tests do) and `env.TICKET_PUBLIC_KEY` = the development public key (`Source/tests/dev-ticket-key.json`).

- [ ] **Step 1: Install the plugin** — `cd Source && npm install -D @cloudflare/vitest-plugin`, then align `vitest` to its peer range. Write `vitest.workers.config.ts` from Passport's `Source/vitest.config.ts`: `include: ['worker/**/*.d1.test.ts']`, `setupFiles: ['./worker/apply-migrations.ts']`, miniflare `compatibilityDate: '2026-06-01'`, `d1Databases: ['DB']`, bindings `TEST_MIGRATIONS: await readD1Migrations('./migrations')`, `TICKET_PUBLIC_KEY: JSON.stringify(devKey.publicKey)`. Do **not** point it at `wrangler.jsonc`: the tests need only `DB`, and the plugin must not try to build the app's assets or the Room. If the plugin insists on a `main`, give it `worker/index.ts`. If that fails, stop and report.

- [ ] **Step 2: `wrangler.jsonc`** — add, with a plain comment (a game's record, players' names as last seen, and merges; local runs use a local copy):

```jsonc
"d1_databases": [{ "binding": "DB", "database_name": "bingo", "database_id": "<id from Owner step 1>", "migrations_dir": "Source/migrations" }],
```

Leave `previews` alone. A preview gets no database, and so records nothing.

- [ ] **Step 3: Write the failing test** `Source/worker/schema.d1.test.ts`

```ts
it('has the phase 2 tables and no others of ours', async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' AND name != 'd1_migrations' ORDER BY name").all();
  expect(results.map((row) => row.name)).toEqual(['game_players', 'games', 'merged', 'players']);
});
it('refuses a mode, reason or outcome outside the design', async () => {
  const game = (mode: string, reason: string) => env.DB.prepare("INSERT INTO games (id, finished_at, mode, word, fill, reason, calls, called) VALUES (?, 1, ?, 'BINGO', 'random', ?, 0, '[]')").bind(crypto.randomUUID(), mode, reason).run();
  await expect(game('blitz', 'win')).rejects.toThrow();
  await expect(game('link', 'timeout')).rejects.toThrow();
  await game('ranked', 'resign');
  await expect(env.DB.prepare("INSERT INTO game_players (game_id, seat, finished_at, outcome) VALUES ('x', 0, 1, 'lost')").run()).rejects.toThrow();
});
```

Run: `cd Source && npx vitest run --config vitest.workers.config.ts` — Expected: FAIL (no tables).

- [ ] **Step 4: Write `Source/migrations/0001_history.sql`**

```sql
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
-- An id that no longer exists, and where its games went: a full account after a merge, or a 'gone-…' id after a deletion or lapse.
CREATE TABLE merged (from_id TEXT PRIMARY KEY, to_id TEXT NOT NULL);
-- Each account as last seen on a ticket, so a profile can be found by username. Removed when the account is forgotten.
CREATE TABLE players (
  account_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('guest', 'full')),
  name TEXT NOT NULL,
  handle TEXT COLLATE NOCASE,
  updated INTEGER NOT NULL
);
CREATE INDEX players_handle ON players(handle);
```

(`players` is not in the design's list. It stands in for asking the CodeOni Passport for profiles, which needs a binding from Bingo to the CodeOni Passport; that comes with friends in phase 4. *(my call)*)

- [ ] **Step 5: Run** both suites: `npm test` — Expected: PASS. Then `npm run typecheck` — Expected: no errors.
- [ ] **Step 6: Apply locally** — repo root: `npx wrangler d1 migrations apply bingo --local` — Expected: `0001_history.sql` applied.
- [ ] **Step 7: Commit** — `git add -A && git commit -m "chore: give bingo a database for game records"`

---

### Task 2: What a game's record holds

**Files:**
- Create: `Source/shared/history.ts` (types only, for now)
- Create: `Source/worker/record.ts`, `Source/worker/record.test.ts`
- Modify: `Source/shared/game.ts` (`Game.startedAt`), `Source/shared/game.test.ts`

**Interfaces:**
- Produces, `Source/shared/history.ts`: `export type Mode = 'computer' | 'link' | 'casual' | 'ranked'`; `export type Reason = 'win' | 'draw' | 'forfeit' | 'resign' | 'abandoned'`; `export type SeatOutcome = 'win' | 'loss' | 'draw' | 'abandoned'`.
- Produces, `Source/shared/game.ts`: `Game.startedAt?: number | null`. It is optional, so a room saved earlier still reads. It is set to `now` by `startWhenReady` the first time both seats are filled in a round (`??=`), and set back to `null` by `rematch` before its `startWhenReady`.
- Produces, `Source/worker/record.ts`:
  - `export interface SeatRecord { account: PlayerAccount | null; name: string; outcome: SeatOutcome; board: Board | null }`
  - `export interface GameRecord { id: string; startedAt: number | null; finishedAt: number; mode: Mode; word: string; fill: Fill; reason: Reason; winnerSeat: Seat | null; called: number[]; seats: [SeatRecord, SeatRecord] }`
  - `export function gameRecord(game: Game, uid: string, now: number): GameRecord | null`. Rules: `null` unless both seats are filled and at least one holds an account. A finished game takes `reason` and `winnerSeat` from `game.result`: the winner gets `win` and the other seat `loss`; with no winner both get `draw`. A game that is not finished but has both seats filled, in `placing` or `playing`, gets `reason: 'abandoned'`, `winnerSeat: null` and both outcomes `abandoned`. `id = uid + ':' + game.round`, `mode: 'link'`, `finishedAt: now`, `startedAt: game.startedAt ?? null`, `called` copied.

- [ ] **Step 1: Write the failing tests**

```ts
// game.test.ts, describe('start time')
it('starts the clock when both players are seated, and again at a rematch', () => {
  const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
  join(game, 'key-a', 'Ann', 100);
  expect(game.startedAt ?? null).toBeNull();
  join(game, 'key-b', 'Bob', 200);
  expect(game.startedAt).toBe(200);
  /* play to the end with call(); */ rematch(game, 0, 900); rematch(game, 1, 1000);
  expect(game.startedAt).toBe(1000);
});
// record.test.ts — full = { id: 'f-1', kind: 'full', handle: 'ann' }, guest = { id: 'g-1', kind: 'guest', handle: null }
it('records a won game for both seats', () => {
  const game = finishedGame({ winner: 0, reason: 'win' }, full, guest); // helper: both seated with accounts, startedAt 200, called [1..12], result set
  expect(gameRecord(game, 'room-uid', 5000)).toEqual({
    id: 'room-uid:1', startedAt: 200, finishedAt: 5000, mode: 'link', word: 'BINGO', fill: 'manual', reason: 'win', winnerSeat: 0, called: game.called,
    seats: [{ account: full, name: 'Ann', outcome: 'win', board: game.players[0]!.board }, { account: guest, name: 'Bob', outcome: 'loss', board: game.players[1]!.board }],
  });
});
it('records a loss on the clock as a forfeit, and a draw for both', () => {
  expect(gameRecord(finishedGame({ winner: 1, reason: 'forfeit' }, full, guest), 'u', 1)!.seats.map((s) => s.outcome)).toEqual(['loss', 'win']);
  const draw = gameRecord(finishedGame({ winner: null, reason: 'draw' }, full, guest), 'u', 1)!;
  expect([draw.winnerSeat, draw.seats[0].outcome, draw.seats[1].outcome]).toEqual([null, 'draw', 'draw']);
});
it('records an unfinished game with both players as abandoned', () => {
  const game = newGame('abc234', { word: 'BINGO', fill: 'manual', starts: 'creator' });
  join(game, 'a', 'Ann', 1, Math.random, full); join(game, 'b', 'Bob', 2);
  expect(gameRecord(game, 'u', 9)).toMatchObject({ reason: 'abandoned', winnerSeat: null, seats: [{ outcome: 'abandoned', board: null }, { outcome: 'abandoned', account: null }] });
});
it('records nothing with one player, or with no account in either seat', () => {
  const alone = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
  join(alone, 'a', 'Ann', 1, Math.random, full);
  expect(gameRecord(alone, 'u', 9)).toBeNull();
  expect(gameRecord(finishedGame({ winner: 0, reason: 'win' }, null, null), 'u', 9)).toBeNull();
});
it('names each round apart', () => expect(gameRecord({ ...finishedGame({ winner: 0, reason: 'win' }, full, guest), round: 3 }, 'u', 9)!.id).toBe('u:3'));
it('reads a game saved before start times existed as null', () => { const g = finishedGame({ winner: 0, reason: 'win' }, full, guest); delete g.startedAt; expect(gameRecord(g, 'u', 9)!.startedAt).toBeNull(); });
```

- [ ] **Step 2: Run** `cd Source && npx vitest run shared worker/record.test.ts` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `startedAt` in `game.ts` and `gameRecord` in `record.ts`. `stateFor` does not send `startedAt`.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: describe a finished game as a record"`

---

### Task 3: Writing a record exactly once

**Files:**
- Create: `Source/worker/records-db.ts`, `Source/worker/records-db.d1.test.ts`

**Interfaces:**
- Consumes: `GameRecord` (Task 2).
- Produces, `Source/worker/records-db.ts`:
  - `export const GONE_PREFIX = 'gone-'`
  - `export function writeRecord(db: D1Database, record: GameRecord): Promise<void>`. One `db.batch` (one transaction), and every statement is safe to repeat:
    - `INSERT OR IGNORE INTO games …` with `calls = called.length`, and `called` and boards as JSON.
    - Two `INSERT OR IGNORE INTO game_players …` rows. Each `account_id` and `opponent_id` is mapped in SQL through `merged`, so a merge or deletion that lands between reading and writing cannot slip through. Use the expression `CASE WHEN EXISTS (SELECT 1 FROM merged WHERE from_id = ?N) THEN (SELECT to_id FROM merged WHERE from_id = ?N) ELSE ?N END`. `name` is `NULL` when the mapped id starts with `GONE_PREFIX`.
    - For each seat with an account whose id is **not** in `merged`, upsert `players` (`kind`, `name`, `handle` from the seat, `updated = finishedAt`) with `ON CONFLICT(account_id) DO UPDATE … WHERE excluded.updated >= players.updated`.

- [ ] **Step 1: Write the failing tests** (`record(overrides)` is a test helper that builds a GameRecord: id `'r-' + random`, Ann `f-1` full `@ann` wins against Bob `g-1` guest, called `[1..12]`, finishedAt `T`)

```ts
const count = async (sql: string, ...args: unknown[]) => (await env.DB.prepare(sql).bind(...args).first<number>('n'))!;
it('writes one game and two seats, and writing the same record twice changes nothing', async () => {
  const r = record();
  await writeRecord(env.DB, r);
  await writeRecord(env.DB, r);
  expect(await count('SELECT COUNT(*) AS n FROM games WHERE id = ?', r.id)).toBe(1);
  expect(await count('SELECT COUNT(*) AS n FROM game_players WHERE game_id = ?', r.id)).toBe(2);
  const row = await env.DB.prepare('SELECT calls, called FROM games WHERE id = ?').bind(r.id).first();
  expect(row).toEqual({ calls: 12, called: JSON.stringify(r.called) });
  expect(await env.DB.prepare('SELECT account_id, opponent_id, account_kind, name, outcome FROM game_players WHERE game_id = ? ORDER BY seat').bind(r.id).all().then((x) => x.results))
    .toEqual([{ account_id: 'f-1', opponent_id: 'g-1', account_kind: 'full', name: 'Ann', outcome: 'win' }, { account_id: 'g-1', opponent_id: 'f-1', account_kind: 'guest', name: 'Bob', outcome: 'loss' }]);
});
it('maps a merged guest to the full account, as a player and as an opponent', async () => {
  await env.DB.prepare("INSERT INTO merged VALUES ('g-2', 'f-2')").run();
  const r = record({ guestId: 'g-2' });
  await writeRecord(env.DB, r);
  expect(await count("SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND account_id = 'f-2' AND account_kind = 'guest'", r.id)).toBe(1);
  expect(await count("SELECT COUNT(*) AS n FROM game_players WHERE game_id = ? AND opponent_id = 'f-2'", r.id)).toBe(1);
  expect(await count("SELECT COUNT(*) AS n FROM players WHERE account_id IN ('g-2', 'f-2')")).toBe(0); // the old guest's name must not overwrite the full account's
});
it('lands a forgotten id on its gone id, with no name and no players row', async () => {
  await env.DB.prepare("INSERT INTO merged VALUES ('f-3', 'gone-abc')").run();
  const r = record({ fullId: 'f-3' });
  await writeRecord(env.DB, r);
  expect(await env.DB.prepare('SELECT account_id, name FROM game_players WHERE game_id = ? AND seat = 0').bind(r.id).first()).toEqual({ account_id: 'gone-abc', name: null });
  expect(await count("SELECT COUNT(*) AS n FROM players WHERE account_id IN ('f-3', 'gone-abc')")).toBe(0);
});
it('keeps the newest name for a player, and an older record does not overwrite it', async () => { /* write at T+10 with name 'Ann2', then at T with 'Ann' → players.name 'Ann2', handle 'ann' */ });
it('keeps a seat with no account by name only', async () => { /* seat 1 account null → account_id NULL, account_kind NULL, name 'Bob', opponent_id of seat 0 NULL, no players row for it */ });
```

(Write the bodies given as comments out in full.)

- [ ] **Step 2: Run** `npx vitest run --config vitest.workers.config.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `records-db.ts` per Interfaces. Comment on why every statement is "unless already there": the room may retry a write that actually landed.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: write a game record once, following merged and forgotten accounts"`

---

### Task 4: The calls the CodeOni Passport makes

**Files:**
- Create: `Source/worker/accounts-db.ts`, `Source/worker/accounts-db.d1.test.ts`
- Create: `Source/worker/passport-calls.ts`
- Modify: `Source/worker/index.ts` (`export { Games } from './passport-calls'`)

**Interfaces:**
- Consumes: `GONE_PREFIX`, `writeRecord` (Task 3).
- Produces, `Source/worker/accounts-db.ts`:
  - `export function mergeAccount(db: D1Database, fromId: string, toId: string): Promise<void>`. First it reads `merged` for `fromId`. If the row is already there with the same target, it returns without writing. That keeps the repeated `merged_from` on every ticket cheap. Otherwise, in one batch, with `target` = `toId` mapped through `merged`:
    - `INSERT OR IGNORE INTO merged (fromId, target)`
    - move `game_players.account_id` and `opponent_id` from `fromId` to `target`
    - `UPDATE merged SET to_id = target WHERE to_id = fromId`
    - `DELETE FROM players WHERE account_id = fromId`
  - `export function forgetAccount(db: D1Database, id: string): Promise<void>`. `gone` = the existing `merged.to_id` for `id` if that starts with `GONE_PREFIX`, else `GONE_PREFIX + crypto.randomUUID()`. One batch:
    - `INSERT OR REPLACE INTO merged (id, gone)`
    - set `account_id = gone, name = NULL` where `account_id = id`
    - set `opponent_id = gone` where `opponent_id = id`
    - `UPDATE merged SET to_id = gone WHERE to_id = id`
    - `DELETE FROM players WHERE account_id = id`
  - `export interface ExportedGame { id: string; startedAt: number | null; finishedAt: number; mode: Mode; word: string; reason: Reason; outcome: SeatOutcome; calls: number; called: number[]; board: Board | null; opponentBoard: Board | null; opponent: 'computer' | 'player' }`
  - `export function exportGames(db: D1Database, accountId: string): Promise<ExportedGame[]>`. Newest first. It holds nothing about the opponent beyond `'computer' | 'player'`: no name, no id, no handle.
- Produces, `Source/worker/passport-calls.ts`: `export class Games extends WorkerEntrypoint<Env>` with `forgetAccount(id: string): Promise<void>`, `mergeAccount(fromId: string, toId: string): Promise<void>` and `exportAccount(id: string): Promise<ExportedGame[]>`. Each throws `TypeError` for an id that is not a string of 1–64 characters, throws `Error('no database here')` without `env.DB`, and otherwise calls the function above. Comment: only Workers on this Cloudflare account that hold a service binding can call a named entrypoint; it has no public address.

- [ ] **Step 1: Write the failing tests**

```ts
it('moves a guest\'s games to the account it merged into, once', async () => {
  const r = record({ guestId: 'g-10', fullId: 'f-10' }); // g-10 vs f-10
  await writeRecord(env.DB, r);
  await mergeAccount(env.DB, 'g-10', 'f-20');
  await mergeAccount(env.DB, 'g-10', 'f-20');
  expect(await env.DB.prepare('SELECT seat, account_id, opponent_id, account_kind FROM game_players WHERE game_id = ? ORDER BY seat').bind(r.id).all().then((x) => x.results))
    .toEqual([{ seat: 0, account_id: 'f-10', opponent_id: 'f-20', account_kind: 'full' }, { seat: 1, account_id: 'f-20', opponent_id: 'f-10', account_kind: 'guest' }]);
  expect(await env.DB.prepare("SELECT to_id FROM merged WHERE from_id = 'g-10'").first('to_id')).toBe('f-20');
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM players WHERE account_id = 'g-10'").first('n')).toBe(0);
});
it('sends a game recorded after the merge to the full account', async () => {
  await mergeAccount(env.DB, 'g-11', 'f-21');
  const r = record({ guestId: 'g-11' });
  await writeRecord(env.DB, r);
  expect(await env.DB.prepare('SELECT account_id FROM game_players WHERE game_id = ? AND seat = 1').bind(r.id).first('account_id')).toBe('f-21');
});
it('forgets an account: one gone id everywhere, no names, no profile, and the guests merged into it follow', async () => {
  await writeRecord(env.DB, record({ fullId: 'f-30', guestId: 'g-30' }));
  await mergeAccount(env.DB, 'g-31', 'f-30');
  await forgetAccount(env.DB, 'f-30');
  const gone = await env.DB.prepare("SELECT to_id FROM merged WHERE from_id = 'f-30'").first<string>('to_id');
  expect(gone).toMatch(/^gone-[0-9a-f-]{36}$/);
  expect(await env.DB.prepare("SELECT to_id FROM merged WHERE from_id = 'g-31'").first('to_id')).toBe(gone);
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM game_players WHERE account_id = 'f-30' OR opponent_id = 'f-30'").first('n')).toBe(0);
  expect(await env.DB.prepare('SELECT name FROM game_players WHERE account_id = ?').bind(gone).first('name')).toBeNull();
  await forgetAccount(env.DB, 'f-30');
  expect(await env.DB.prepare("SELECT to_id FROM merged WHERE from_id = 'f-30'").first('to_id')).toBe(gone);
});
it('merges into a forgotten account onto its gone id', async () => { /* forget f-40; merge g-40 → f-40; merged g-40 → the gone id */ });
it('exports a player\'s own games and nothing that names the opponent', async () => {
  const r = record({ fullId: 'f-50', guestId: 'g-50', guestName: 'Secret Bob' });
  await writeRecord(env.DB, r);
  const games = await exportGames(env.DB, 'f-50');
  expect(games).toEqual([expect.objectContaining({ id: r.id, outcome: 'win', mode: 'link', opponent: 'player', calls: 12 })]);
  expect(JSON.stringify(games)).not.toMatch(/Secret Bob|g-50/);
});
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `accounts-db.ts` and `passport-calls.ts`. Export `Games` from `index.ts` beside `Room`.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — Expected: PASS, no errors.
- [ ] **Step 5: Commit** — `git commit -m "feat: let the codeoni passport merge, forget and export a player's games"`

---

### Task 5: Stats, history and profiles over the API

**Files:**
- Create: `Source/worker/stats.ts`, `Source/worker/stats.test.ts`
- Create: `Source/worker/history-db.ts`
- Create: `Source/worker/api.ts`, `Source/worker/api.d1.test.ts`
- Create: `Source/worker/test-tickets.ts` (test-only; signs with the development key imported from `../tests/dev-ticket-key.json`. Nothing imports it from `index.ts`, so the deployed Worker never contains it.)
- Modify: `Source/shared/history.ts` (reply types), `Source/worker/index.ts` (route to `apiRoute`; header comment lists the new addresses)

**Interfaces:**
- Consumes: `verifyTicket`, `ticketKeyFor` (phase 1); `mergeAccount` (Task 4); `GONE_PREFIX` (Task 3).
- Produces, `Source/shared/history.ts`:
  - `export interface StatsLine { played: number; wins: number; losses: number; draws: number; winRate: number | null; currentStreak: number; bestStreak: number; avgCallsInWin: number | null; lostOnClock: number }`
  - `export interface Opponent { kind: 'full' | 'guest' | 'computer' | 'none' | 'deleted' | 'former_guest'; name: string | null; handle: string | null }`
  - `export interface HistoryGame { id: string; startedAt: number | null; finishedAt: number; mode: Mode; word: string; reason: Reason; outcome: SeatOutcome; calls: number; called: number[]; board: Board | null; opponentBoard: Board | null; opponent: Opponent }`
  - `export interface MeReply { player: { name: string; kind: 'guest' | 'full'; handle: string | null }; people: StatsLine; computer: StatsLine }`
  - `export interface GamesPage { games: HistoryGame[]; next: number | null }` (`next` is the `before` value for the next page)
  - `export interface ProfileReply { player: { name: string; handle: string }; people: StatsLine; computer: StatsLine; headToHead: { wins: number; losses: number; draws: number } | null }` (counted from the viewer's side)
- Produces, `Source/worker/stats.ts`: `export function statsLine(rows: readonly { outcome: SeatOutcome; reason: Reason; calls: number }[]): StatsLine`. Rows come oldest first. `abandoned` rows are left out entirely. `played = wins + losses + draws`. `winRate = wins / played` (`null` at 0). A streak counts wins in a row, and a loss or a draw ends it. `avgCallsInWin` is the mean `calls` over wins (`null` with none). `lostOnClock` counts losses with reason `forfeit`. *(Rating over time arrives with ratings in phase 6.)*
- Produces, `Source/worker/history-db.ts`:
  - `export const PAGE_SIZE = 20`
  - `playerStats(db, accountId): Promise<{ people: StatsLine; computer: StatsLine }>`. One query over the player's rows, oldest first, split by `mode = 'computer'`.
  - `gamesPage(db, accountId, before: number | null): Promise<GamesPage>`. Newest first, `finished_at < before`. It joins the other seat and `players`. The opponent's kind is:
    - `computer` when the mode is `computer`;
    - `deleted` or `former_guest` when the other seat's id starts with `gone-` (by its `account_kind`);
    - `none` when that id is NULL;
    - otherwise the `players.kind`, with `players.handle` only for `full`.
    The name is the name from that game.
  - `findProfile(db, handle): Promise<{ accountId: string; name: string; handle: string } | null>`. Only `kind = 'full'`, newest `updated` first.
  - `headToHead(db, viewerId, otherId): Promise<{ wins: number; losses: number; draws: number }>`. Abandoned games are left out.
  - `seePlayer(db, claims: TicketClaims, now: number): Promise<void>`. With `merged_from` it calls `mergeAccount(db, claims.merged_from, claims.sub)` (cheap when already done). It then upserts `players` from the claims, writing only when kind, name or handle differ. This is what heals a merge Passport could not deliver, and what makes a newly chosen username findable.
- Produces, `Source/worker/api.ts`: `export function apiRoute(request: Request, env: Env): Promise<Response | null>`, with `null` for "not one of mine". The player is the ticket in `Authorization: Bearer <ticket>` (at most 2,000 characters), checked with `verifyTicket(ticket, ticketKeyFor(env, request.url), 'bingo', Date.now())`. All replies are JSON with `Cache-Control: no-store`. With no `env.DB`, every route below answers `503 { error: 'Game history is not kept on this copy.' }`.
  - `GET /api/me`: no valid ticket → `401 { error: 'Play a game or sign in first.' }`. Otherwise `seePlayer`, then `MeReply` (`player` from the ticket).
  - `GET /api/me/games?before=<ms>`: same check, then `GamesPage`. A `before` that is not a positive integer reads as none.
  - `GET /api/players/HANDLE` (`HANDLE` matches `/^[a-z0-9_]{3,20}$/i`): not found → `404 { error: 'No player by that name.' }`. Otherwise `ProfileReply`. `headToHead` is set only when a valid ticket is sent and its `sub` is not the profile's own.
  - The existing `originAllowed` check in `index.ts` still runs first for every `/api/` path.

- [ ] **Step 1: Write the failing tests**

```ts
// stats.test.ts
const row = (outcome: SeatOutcome, calls = 10, reason: Reason = outcome === 'draw' ? 'draw' : 'win') => ({ outcome, reason, calls });
it('counts a mixed run of games', () => {
  expect(statsLine([row('win', 12), row('win', 14), row('loss', 9, 'forfeit'), row('draw', 20), row('win', 10), row('abandoned', 3, 'abandoned')]))
    .toEqual({ played: 5, wins: 3, losses: 1, draws: 1, winRate: 0.6, currentStreak: 1, bestStreak: 2, avgCallsInWin: 12, lostOnClock: 1 });
});
it('shows nothing yet for no games', () =>
  expect(statsLine([])).toEqual({ played: 0, wins: 0, losses: 0, draws: 0, winRate: null, currentStreak: 0, bestStreak: 0, avgCallsInWin: null, lostOnClock: 0 }));
it('ends a streak with a draw', () => expect(statsLine([row('win'), row('win'), row('draw'), row('win')]).bestStreak).toBe(2));

// api.d1.test.ts — get(path, ticket?, host = 'http://127.0.0.1:8788') runs the default export's fetch with env
it('wants a ticket for your own page, and refuses the development key on the live address', async () => {
  expect((await get('/api/me')).status).toBe(401);
  const ann = await signTicket({ sub: 'api-ann', kind: 'full', name: 'Ann', handle: 'api_ann' });
  expect((await get('/api/me', ann)).status).toBe(200);
  expect((await get('/api/me', ann, 'https://bingo.codeoni.com')).status).toBe(401);
});
it('gives your stats, with games against the computer on their own line', async () => {
  // seed via writeRecord: api-ann beats api-bob twice, loses once on the clock; one computer game won
  const me = await (await get('/api/me', ann)).json<MeReply>();
  expect(me.people).toMatchObject({ played: 3, wins: 2, losses: 1, lostOnClock: 1 });
  expect(me.computer).toMatchObject({ played: 1, wins: 1 });
});
it('pages your history newest first, 20 at a time', async () => {
  // seed 25 games for api-pager at T+1 … T+25
  const first = await (await get('/api/me/games', pager)).json<GamesPage>();
  expect(first.games).toHaveLength(20);
  expect(first.games[0].finishedAt).toBe(T + 25);
  const second = await (await get('/api/me/games?before=' + first.next, pager)).json<GamesPage>();
  expect(second.games).toHaveLength(5);
  expect(second.next).toBeNull();
});
it('names a forgotten opponent by what they were', async () => {
  // api-cat (full) and api-dan (guest) each played api-eve; forgetAccount both
  const kinds = (await (await get('/api/me/games', eve)).json<GamesPage>()).games.map((g) => [g.opponent.kind, g.opponent.name]);
  expect(kinds).toEqual(expect.arrayContaining([['deleted', null], ['former_guest', null]]));
});
it('shows a full account\'s profile to anyone, with head-to-head for a viewer who has played them', async () => {
  const anyone = await get('/api/players/API_ANN');
  expect((await anyone.json<ProfileReply>()).headToHead).toBeNull();
  const bob = await signTicket({ sub: 'api-bob', kind: 'guest', name: 'Bob' });
  expect((await (await get('/api/players/api_ann', bob)).json<ProfileReply>()).headToHead).toEqual({ wins: 1, losses: 2, draws: 0 });
  expect((await get('/api/players/nobody_here')).status).toBe(404);
  // a guest has no profile: seed a players row kind 'guest' handle null; nothing to find
});
it('follows a merge named on the ticket, once', async () => {
  // seed a game for api-guest-1; ticket { sub: 'api-full-1', kind: 'full', merged_from: 'api-guest-1' }
  // GET /api/me twice → people.played 1 both times; merged has one row for api-guest-1
});
it('makes a new username findable as soon as its owner looks at their page', async () => {
  // players row api-ann kind 'guest' handle null; ticket kind 'full' handle 'api_new' → GET /api/me → GET /api/players/api_new 200
});
it('says history is not kept where there is no database', async () => { /* env without DB → 503 for all three */ });
it('refuses another site', async () => { /* Origin https://evil.example → 403 */ });
```

(Write the bodies given as comments out in full.)

- [ ] **Step 2: Run** both suites — Expected: FAIL.
- [ ] **Step 3: Implement** `stats.ts`, `history-db.ts`, `api.ts`, and the routing in `index.ts` (call `apiRoute` before the room routes; fall through on `null`).
- [ ] **Step 4: Run** `npm test && npm run typecheck` — Expected: PASS, no errors.
- [ ] **Step 5: Commit** — `git commit -m "feat: answer a player's stats, history and profile from the database"`

---

### Task 6: The room records each game, once

**Files:**
- Modify: `Source/worker/saved.ts`, `Source/worker/saved.test.ts`
- Modify: `Source/worker/room.ts`
- Modify: `Source/worker/index.ts` (the local-only test route)
- Modify: `Source/tests/room.live.mjs` (new section; header gains the local migration command)
- Modify: `docs/architecture.md` (new step "Recording" between 8 and 9; step 10 says a room waits for its record)

**Interfaces:**
- Consumes: `gameRecord`, `GameRecord` (Task 2); `writeRecord` (Task 3); the API (Task 5) in the live test.
- Produces, `Source/worker/saved.ts`:
  - `export const DAY = 86_400_000`. Moved here from `room.ts`.
  - `export const RETRY_FIRST_MS = 10_000`, `export const RETRY_MAX_MS = 3_600_000`
  - `Saved` gains `pending?: GameRecord[]`, `retryAt?: number | null` and `retries?: number`. A room saved earlier reads with none pending.
  - `export function queueRecord(saved: Saved, record: GameRecord): void`. A record with an id already pending is ignored. With none pending before, `retryAt = null` and `retries = 0`.
  - `export function recordWritten(saved: Saved, id: string): void`. Removes the record by id. With none left, `retryAt = null` and `retries = 0`.
  - `export function recordFailed(saved: Saved, now: number): void`. Adds 1 to `retries` and sets `retryAt = now + min(RETRY_FIRST_MS * 2 ** (retries - 1), RETRY_MAX_MS)`.
  - `export function nextAlarmAt(saved: Saved): number`. The earliest of `game.deadline`, `retryAt` (only while records are pending) and `lastActive + DAY`.
  - `export function mayDelete(saved: Saved, now: number): boolean`. True when `now >= lastActive + DAY` and nothing is pending.
- Room behaviour:
  - `save()` sets the alarm to `nextAlarmAt(saved)`.
  - **On a finish** (the `wasFinished` check in `webSocketMessage`, and the turn-timeout path in `alarm`): if `this.env.DB`, take `record = gameRecord(game, saved.uid, now)`. If it is not null, call `queueRecord(saved, record)` **before** `save(saved)`, so the record and the final state are one storage write. Then call `tellEveryone`, then `await this.flush(saved)`.
  - `private flush(saved: Saved): Promise<void>`. One flush at a time: a second caller waits for the running one. For each pending record, oldest first: run the test hook (below), then `await writeRecord(this.env.DB, record)` and `recordWritten`. On a throw, call `recordFailed(saved, Date.now())`, `console.error('game record not written:', error.name)`, and stop. Afterwards `this.ctx.storage.put('room', saved)` (not `save()`, which would move `lastActive`) and `setAlarm(nextAlarmAt(saved))`.
  - **`alarm()`**:
    1. The turn-timeout path, as today, plus recording.
    2. With records pending and `now >= retryAt`, flush.
    3. When `now >= lastActive + DAY`: if the game is not finished, queue `gameRecord(...)` (an abandoned game, or null) and flush. Then delete the room (close the sockets with `4002`, `deleteAll`) only if `mayDelete`. Otherwise set the alarm to `nextAlarmAt`.
    4. Otherwise set the alarm to `nextAlarmAt`.
  - **Test hook** (comment: for the live test's forced database failure; it answers only a local copy). `async failNextRecord(mode: 'before' | 'after'): Promise<void>` stores `mode` under the storage key `'fail-next-record'`. `flush` reads and deletes that key. With `'before'` it throws `Error('forced failure')` before writing; with `'after'` it writes, then throws the same error. The route is `POST /api/rooms/CODE/fail-next-record` with JSON `{ mode }`, and only when the request URL's host is `localhost`, `127.0.0.1` or `[::1]`; elsewhere it answers `404`.

- [ ] **Step 1: Write the failing tests** (`saved.test.ts`)

```ts
const at = (overrides: Partial<Saved> = {}): Saved => ({ ...newSaved(newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'random' }), 'https://bingo.codeoni.com', 0), ...overrides });
const rec = (id: string) => ({ id } as GameRecord);
it('wakes for the turn, a retry or the clean-up, whichever is first', () => {
  expect(nextAlarmAt(at())).toBe(DAY);
  expect(nextAlarmAt(at({ game: { ...at().game, deadline: 500 } }))).toBe(500);
  const waiting = at(); queueRecord(waiting, rec('a')); recordFailed(waiting, 100);
  expect(nextAlarmAt(waiting)).toBe(100 + RETRY_FIRST_MS);
});
it('backs off from 10 seconds to at most an hour', () => {
  const s = at(); queueRecord(s, rec('a'));
  const waits = Array.from({ length: 11 }, () => (recordFailed(s, 0), s.retryAt));
  expect(waits.slice(0, 4)).toEqual([10_000, 20_000, 40_000, 80_000]);
  expect(waits[10]).toBe(RETRY_MAX_MS);
});
it('never lets a room delete itself while a record waits', () => {
  const s = at(); queueRecord(s, rec('a'));
  expect(mayDelete(s, 30 * DAY)).toBe(false);
  recordWritten(s, 'a');
  expect(mayDelete(s, DAY)).toBe(true);
  expect(mayDelete(s, DAY - 1)).toBe(false);
});
it('queues a game once however often it is queued', () => { const s = at(); queueRecord(s, rec('a')); queueRecord(s, rec('a')); expect(s.pending).toHaveLength(1); });
it('reads a room saved before records existed as waiting for nothing', () => {
  const { saved } = readSaved({ game: at().game, origin: 'x', lastActive: 0, uid: 'u' })!;
  expect(mayDelete(saved, DAY)).toBe(true);
  expect(nextAlarmAt(saved)).toBe(DAY);
});
```

- [ ] **Step 2: Run** `npx vitest run worker/saved.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `saved.ts`, then the room per Interfaces, then the test route.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Add the live section** to `room.live.mjs`. Each run uses fresh ids (`run = crypto.randomUUID().slice(0, 8)`), because the local database outlives runs. New helpers:
  - `playToEnd(a, b)`: whoever's turn it is calls the first number of their own board not yet called, until `phase === 'finished'`.
  - `games(ticket)`: `GET /api/me/games` with `Authorization: Bearer`.
  - `failNext(code, mode)`.

  Steps, each ending in `step(…)`:
  1. A fresh room. Ann (`live-ann-${run}`, full, handle `live_ann_${run}`) and Bob (`live-bob-${run}`, guest) join with tickets and play to the end. Ann's `games()` has exactly 1 game, with `opponent` `{ kind: 'guest', name: 'Bob' }` and an `outcome` that fits `state.result`. Bob's has 1 too. Step: **"a finished game is recorded once, for both players"**.
  2. Both send `rematch` and play to the end. Ann has 2 games with different ids. Step: **"a rematch is a game of its own"**.
  3. A fresh room with fresh players. `failNext(code, 'before')`, then play to the end. Right away: 0 games. Poll every second for up to 25 s: exactly 1. Step: **"a failed write is retried by the room's alarm"**.
  4. A fresh room with fresh players. `failNext(code, 'after')`, then play to the end. Wait 25 s (past the first retry): exactly 1. Step: **"a write that succeeded but looked failed is not recorded twice"**.
  5. `GET /api/players/live_ann_${run}` → `people.played` is 2. With Bob's ticket, `headToHead` is Bob's side of those two games. Step: **"a signed-in player's profile shows their stats and your record against them"**.
  6. Bob comes back as `{ sub: 'live-bobfull-${run}', kind: 'full', merged_from: 'live-bob-${run}' }`. `GET /api/me` → `people.played` is 2. Step: **"a guest's games follow the account it merged into"**.
  7. A `POST /api/rooms/<code>/fail-next-record` with `Origin: https://evil.example` → 403.

  Header comment: run `npx wrangler d1 migrations apply bingo --local` once before the first run. The test now takes about 90 seconds.
- [ ] **Step 6: Run it** — repo root: `npx wrangler d1 migrations apply bingo --local`; `cd Source && npm run build && cd .. && npx wrangler dev --port 8788 --local-upstream 127.0.0.1:8788`; then `cd Source && node tests/room.live.mjs`. Expected: `All checks passed.`, with the new steps listed.
- [ ] **Step 7: Update `docs/architecture.md`**:
  - **"Recording":** the record goes into the room's storage with the final state. It is written to D1 "unless already there", and cleared only afterwards. A failure is retried by the alarm, from 10 s, doubling, up to an hour. A room never deletes itself while a record waits. An unfinished game with both players is recorded as abandoned when the room is cleared. A game with no account in either seat is not recorded.
  - **Step 10:** the room waits for its record before it deletes itself.
- [ ] **Step 8: Commit** — `git commit -m "feat: record each finished game once, retrying until the database has it"`

---

### Task 7: Games against the computer are reported

**Files:**
- Modify: `Source/shared/messages.ts` (`ComputerReport`)
- Create: `Source/worker/computer-report.ts`, `Source/worker/computer-report.test.ts`
- Modify: `Source/worker/api.ts` (`POST /api/games/computer`), `Source/worker/api.d1.test.ts`
- Modify: `Source/src/report.ts` (`computerReportFor`, `reportComputerGame`), `Source/src/useSoloRoom.ts`
- Create: `Source/src/report.test.ts`

**Interfaces:**
- Produces, `Source/shared/messages.ts`: `export interface ComputerReport { id: string; startedAt: number; word: string; boards: [Board, Board]; called: number[]; result: Result }`. Seat 0 is the player.
- Produces, `Source/worker/computer-report.ts`:
  - `export const COMPUTER_GAMES_PER_HOUR = 60`
  - `export function checkComputerReport(input: unknown, player: { account: PlayerAccount; name: string }, now: number): GameRecord | string`. The string is always `'That game report could not be read.'`. It accepts only:
    - an `id` that is a lowercase uuid, and `word === 'BINGO'`;
    - both boards `isValidBoard(…, 5)`;
    - `called` as distinct integers 1–25;
    - a result that fits the calls. For `win` or `draw`, `outcome(score…)` is null after every prefix but the whole list, and on the whole list equals `result`. For `forfeit`, the winner is 1 (the computer) and no prefix ends the game.

    It returns `{ id: 'c:' + id, mode: 'computer', fill: 'random', word, called, reason, winnerSeat, finishedAt: now, startedAt: startedAt within [now - 6 h, now] else null, seats: [{ account, name, … }, { account: null, name: 'Computer', … }] }`. Comment: computer games are trusted only for counting. These checks stop a typo, not a determined cheat, and that cheat only moves their own computer line.
- Route `POST /api/games/computer`:
  - Body JSON, at most 4,096 bytes, read as text first. Too big or not JSON → `400 { error: 'That game report could not be read.' }`.
  - No valid ticket → `401`.
  - `checkComputerReport` string → `400`.
  - At least `COMPUTER_GAMES_PER_HOUR` computer games by this account with `finished_at > now - 3_600_000` (read through `game_players_account`) → `429 { error: 'Too many games reported. Try again later.' }`.
  - Otherwise `seePlayer`, then `writeRecord`, then `200 { recorded: true }`. A resend with the same `id` also answers `200`, and still leaves one row.
- Produces, `Source/src/report.ts`:
  - `export function computerReportFor(game: Game, id: string, startedAt: number): ComputerReport`
  - `export function reportComputerGame(report: ComputerReport, name: string): Promise<void>`. It calls `getTicket(true, name)`, which makes a guest when there is none: a computer game is a game started *(my call)*. With no ticket it stops. Otherwise it sends `fetch('/api/games/computer', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ticket }, body })`. Every failure is swallowed, and no notice is shown (as phase 1 decided for computer games).
- `useSoloRoom`: every round gets `id = crypto.randomUUID()` and `startedAt = Date.now()`, made at start and again at each rematch. A ref keeps the ids already reported, so a re-render cannot send twice. When `state.phase` becomes `finished`, it reports once.

- [ ] **Step 1: Write the failing tests**

```ts
// computer-report.test.ts — realGame(): newGame + join me/computer (seeded random) + calls until finished, as useSoloRoom plays it
const ann = { account: { id: 'f-1', kind: 'full' as const, handle: 'ann' }, name: 'Ann' };
it('accepts a game that was really played', () => {
  const game = realGame();
  const record = checkComputerReport(computerReportFor(game, UUID, NOW - 60_000), ann, NOW) as GameRecord;
  expect(record).toMatchObject({ id: 'c:' + UUID, mode: 'computer', reason: game.result!.reason, winnerSeat: game.result!.winner, startedAt: NOW - 60_000, finishedAt: NOW });
  expect(record.seats[1]).toMatchObject({ account: null, name: 'Computer' });
});
it('refuses a claimed win the boards do not show, and calls after the end', () => {
  const report = computerReportFor(realGame(), UUID, NOW);
  const flipped = { ...report, result: { ...report.result, winner: report.result.winner === 0 ? 1 : 0 } };
  expect(typeof checkComputerReport(flipped, ann, NOW)).toBe('string');
  const extra = { ...report, called: [...report.called, [...Array(25).keys()].map((i) => i + 1).find((n) => !report.called.includes(n))!] };
  expect(typeof checkComputerReport(extra, ann, NOW)).toBe('string');
});
it('refuses junk', () => {
  const good = computerReportFor(realGame(), UUID, NOW);
  for (const bad of [null, 'x', { ...good, id: 'nope' }, { ...good, word: 'HELLO' }, { ...good, called: [1, 1] }, { ...good, called: [26] }, { ...good, boards: [[1], good.boards[1]] }])
    expect(checkComputerReport(bad, ann, NOW)).toBe('That game report could not be read.');
});
it('takes a forfeit only as the player\'s loss', () => { /* winner 1 reason forfeit with an unfinished called list → record; winner 0 → string */ });
it('drops a start time that is in the future or over 6 hours old', () => { /* startedAt NOW + 1 → null; NOW - 6h - 1 → null */ });

// api.d1.test.ts — the headers a browser sends for the app's own fetch
const browser = (ticket: string, origin = 'http://127.0.0.1:8788') => ({ Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors', 'Content-Type': 'application/json', Authorization: 'Bearer ' + ticket });
it('records a report sent the way the app sends it, once however often it arrives', async () => {
  const body = JSON.stringify(computerReportFor(realGame(), UUID2, Date.now()));
  for (let i = 0; i < 2; i++) expect((await post('/api/games/computer', body, browser(ticket))).status).toBe(200);
  expect(await count("SELECT COUNT(*) AS n FROM games WHERE id = ?", 'c:' + UUID2)).toBe(1);
});
it('refuses a report with no ticket, from another site, from a sandboxed page, or too big', async () => {
  expect((await post('/api/games/computer', body, { ...browser(ticket), Authorization: '' })).status).toBe(401);
  expect((await post('/api/games/computer', body, browser(ticket, 'https://evil.example'))).status).toBe(403);
  expect((await post('/api/games/computer', body, browser(ticket, 'null'))).status).toBe(403);
  expect((await post('/api/games/computer', 'x'.repeat(5000), browser(ticket))).status).toBe(400);
});
it('stops at 60 computer games an hour for one account', async () => { /* seed 60 computer records for the account within the hour → 429 */ });

// src/report.test.ts
it('describes a finished game against the computer for the server', () => {
  const game = realGame();
  expect(computerReportFor(game, UUID, 5)).toEqual({ id: UUID, startedAt: 5, word: 'BINGO', boards: [game.players[0]!.board, game.players[1]!.board], called: game.called, result: game.result });
});
```

- [ ] **Step 2: Run** `npm test` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement** per Interfaces. `realGame()` lives in `Source/shared/computer.test-helpers.ts` (a seeded `random`), so both test files share it.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Live step** in `room.live.mjs`: post a real computer game twice with `browser(ticket, site)` headers. Ann's `/api/me` `computer.played` is 1 more than before. Step: **"a game against the computer is counted once"**.
- [ ] **Step 6: Commit** — `git commit -m "feat: count games against the computer"`

---

### Task 8: The player's pages in the app

**Files:**
- Create: `Source/src/screens.ts`, `Source/src/screens.test.ts`
- Create: `Source/src/history.ts`, `Source/src/history.test.ts`
- Create: `Source/src/MyGames.tsx`, `Source/src/PlayerPage.tsx`
- Modify: `Source/src/App.tsx` (screens), `Source/src/WhoAmI.tsx` ("My games" link), `Source/src/styles.css`

**Interfaces:**
- Consumes: `MeReply`, `GamesPage`, `ProfileReply`, `Opponent`, `Reason`, `SeatOutcome` (`shared/history.ts`); `getTicket`, `isBanned`, `accountLink`, `accountsAddress` (`src/account.ts`); `completedLines` (`shared/rules.ts`).
- Produces, `Source/src/screens.ts`: `export type Screen = { kind: 'home' } | { kind: 'room'; code: string } | { kind: 'solo' } | { kind: 'me' } | { kind: 'player'; handle: string }` and `export function screenFor(pathname: string): Screen`. It replaces `codeInAddress` in `App.tsx`. A handle is lowercased; one that does not match `/^[a-z0-9_]{3,20}$/i` reads as `home`.
- Produces, `Source/src/history.ts`:
  - `export function opponentLabel(o: Opponent): string`
  - `export function howItEnded(reason: Reason): string` — `win` → `'Lines complete'`, `draw` → `'Both complete'`, `forfeit` → `'On the clock'`, `resign` → `'Resigned'`, `abandoned` → `'Not finished'`
  - `export function outcomeWord(outcome: SeatOutcome): string` — `'Won'`, `'Lost'`, `'Draw'`, `'Abandoned'`
  - `export function percent(rate: number | null): string`
  - `export function fetchMine(ticket: string): Promise<MeReply | null>`, `fetchGames(ticket: string, before: number | null): Promise<GamesPage | null>`, `fetchProfile(handle: string, ticket: string | null): Promise<ProfileReply | 'missing' | null>`. `null` means the request could not be made.
- **`/me` (`MyGames`):**
  - It calls `getTicket(false)`. With no account it shows "Your games show up here once you have played one." and a link home.
  - A guest sees a line saying the games belong to this browser only, with a sign-in link (`accountLink(…, 'sign-in', location.href)`). This is the design's answer to Risk 1.
  - Then two stats blocks, "Against people" and "Against the computer". Each shows played, won, lost, drawn, win rate, current and best streak, average calls in a win, and lost on the clock.
  - Then the history, newest first, with a "Show more" button that uses `next`. Each game shows the opponent (`opponentLabel`, linked to `/u/handle` when the kind is `full` and a handle is known), `outcomeWord`, the date, "Link game" or "Computer", `howItEnded` and the number of calls.
  - An opened game (`<details>`) draws both final boards, read-only, with the called numbers crossed and completed lines marked. Reuse `Board` if it draws read-only; otherwise use a small grid.
- **`/u/HANDLE` (`PlayerPage`):** the name and `@handle`, then the same two stats blocks. When `headToHead` is not null: "You against NAME: W won, L lost, D drawn". `'missing'` → "No player by that name."
- **`WhoAmI`:** for a guest or a full account, a "My games" link to `/me`, placed before "Sign in" / "Sign out".
- Every name is drawn in `<bdi>`, in the app's existing paper-drawn look.

- [ ] **Step 1: Write the failing tests**

```ts
// screens.test.ts
it('reads every screen from the address', () => {
  expect(screenFor('/')).toEqual({ kind: 'home' });
  expect(screenFor('/r/ABC234')).toEqual({ kind: 'room', code: 'abc234' });
  expect(screenFor('/solo')).toEqual({ kind: 'solo' });
  expect(screenFor('/me')).toEqual({ kind: 'me' });
  expect(screenFor('/u/Ann_1')).toEqual({ kind: 'player', handle: 'ann_1' });
  expect(screenFor('/u/a%20b')).toEqual({ kind: 'home' });
});
// history.test.ts
it('names every kind of opponent', () => {
  expect(opponentLabel({ kind: 'full', name: 'Ann', handle: 'ann' })).toBe('Ann @ann');
  expect(opponentLabel({ kind: 'full', name: 'Player', handle: null })).toBe('Player');
  expect(opponentLabel({ kind: 'guest', name: 'Bob', handle: null })).toBe('Bob (guest)');
  expect(opponentLabel({ kind: 'none', name: 'Cat', handle: null })).toBe('Cat');
  expect(opponentLabel({ kind: 'computer', name: null, handle: null })).toBe('Computer');
  expect(opponentLabel({ kind: 'deleted', name: null, handle: null })).toBe('Deleted player');
  expect(opponentLabel({ kind: 'former_guest', name: null, handle: null })).toBe('Former guest');
});
it('writes rates as whole percentages', () => {
  expect(percent(0.6)).toBe('60%');
  expect(percent(2 / 3)).toBe('67%');
  expect(percent(null)).toBe('–');
});
it('says how a game ended', () => expect(['win', 'draw', 'forfeit', 'resign', 'abandoned'].map((r) => howItEnded(r as Reason))).toEqual(['Lines complete', 'Both complete', 'On the clock', 'Resigned', 'Not finished']));
```

- [ ] **Step 2: Run** `npx vitest run src` — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces. `App.tsx`'s header comment lists the two new screens.
- [ ] **Step 4: Run** `npm test && npm run build` — Expected: PASS, build succeeds.
- [ ] **Step 5: Commit** — `git commit -m "feat: show each player their games, stats and other players' profiles"`

---

### Task 9: Bingo docs, verification and pull request

**Files:**
- Modify: `README.md` ("What it keeps", which replaces nothing; "Tests"; "Run it locally" gets the local migration), `docs/architecture.md` (the parts diagram gains D1; a short "History and stats" section listing the routes and the `Games` calls)

- [ ] **Step 1: README.** Add a section **"What it keeps"**:
  - For each game with at least one account, Bingo keeps when it was played, the type, how it ended, the numbers called, both final boards, and each player's account id, kind and the name they played under.
  - It also keeps each player's latest name and username, so profiles can be found.
  - Deleting a CodeOni account, or a guest lapsing after 3 months, removes the names, and the games stay as "Deleted player" or "Former guest".
  - Previews keep nothing.
  - Link to `https://passport.codeoni.com/privacy`.

  Under "Tests": `npm test` now also runs the database tests, and the live test needs `npx wrangler d1 migrations apply bingo --local` once.
- [ ] **Step 2: Verify** — `cd Source && npm test && npm run build`, then the live test as in Task 6 Step 6. Expected: all pass; `All checks passed.`
- [ ] **Step 3: By-hand check** (Passport on 8789 and Bingo on 8788, both on `127.0.0.1`):
  - [ ] A guest plays a link game to the end against a second browser. "My games" shows it in both browsers, with both boards drawn.
  - [ ] The guest plays the computer. "Against the computer" shows 1.
  - [ ] The guest signs in (development sign-in) and picks a username. "My games" keeps everything, and the other browser can open `/u/<username>` and see their record against them.
  - [ ] A preview-like host (open the app on `http://[::1]:8788`, which has no CodeOni Passport) plays normally and shows no "My games" link.
- [ ] **Step 4: Commit, push, PR** — `git commit -am "docs: say what bingo keeps about each game"`; `git push -u origin features/history-and-stats`; `gh pr create --base main` with a plain description linking this plan. In the description, say that the PR must **not** be merged before Owner step 2 (the remote migration).

---

## Part 2: CodeOni Passport (`D:\Code\GitHub\codeoni-passport`, branch `features/game-records`)

Builds independently of Part 1, but deploys only after Part 1 is live on bingo.codeoni.com. Passport's tests use a fake `BINGO`.

### Task 10: Telling Bingo, reliably

**Files:**
- Create: `Source/migrations/0002_game_notices.sql`
- Create: `Source/worker/notices.ts`, `Source/tests/notices.test.ts`
- Modify: `Source/worker/env.ts` (`GamesBinding`, `BINGO?`), `wrangler.jsonc` (`services`)
- Modify: `Source/worker/accounts.ts` (`deleteAccount` writes a notice), `Source/worker/account-route.ts` (deliver after delete)
- Modify: `Source/worker/sign-in.ts` (the merge writes a notice; `finishSignIn` delivers)
- Modify: `Source/tests/schema.test.ts` (table list)

**Interfaces:**
- Produces, `Source/worker/env.ts`: `export interface GamesBinding { forgetAccount(id: string): Promise<void>; mergeAccount(fromId: string, toId: string): Promise<void>; exportAccount(id: string): Promise<unknown[]> }`, with a comment that it covers only the calls this service makes, mirroring Bingo's `Games` entrypoint. `Env` gains `BINGO?: GamesBinding`.
- `wrangler.jsonc`: `"services": [{ "binding": "BINGO", "service": "bingo", "entrypoint": "Games" }]`, commented: a private call to the Bingo Worker on the same account, no public address; Bingo must be deployed with its `Games` entrypoint first. Right after adding it, run the whole existing suite. If the vitest plugin rejects it, stop and report.
- Migration:

```sql
-- Changes a game must hear about. Written in the same batch as the change itself, so none is lost;
-- sent to Bingo by notices.ts and removed once Bingo has it. Bingo's calls are safe to repeat.
CREATE TABLE game_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('forget', 'merge')),
  account_id TEXT NOT NULL,
  to_id TEXT,
  created INTEGER NOT NULL
);
```

- Produces, `Source/worker/notices.ts`:
  - `export function forgetNotice(db: D1Database, accountId: string, now: number): D1PreparedStatement`
  - `export function mergeNotice(db: D1Database, fromId: string, toId: string, now: number): D1PreparedStatement`. Written only while `fromId` is still a guest, matching the other guarded statements of a merge.
  - `export function deliverNotices(env: Pick<Env, 'DB' | 'BINGO'>, max = 100): Promise<number>`. It reads the oldest `max` rows by id. For each it calls `BINGO.forgetAccount` or `BINGO.mergeAccount`, then deletes that row. It **stops at the first failure**, so the order holds (a merge goes before a later forget of the same account). It returns how many went out. With no `BINGO` it returns 0 and leaves the rows. Failures are logged by `error.name` only, and never thrown.
- Changes:
  - `deleteAccount`: its batch gains `forgetNotice`.
  - `attemptSignIn`'s merge plan gains `mergeNotice(current.id, target.id)`, after the session statement and before the deletes. `guestCheck` must still point at the session statement. Replace the "Phase 2 will call BINGO.mergeAccount" comment.
  - `finishSignIn` (after a merge) and the delete route (after `deleteAccount`) call `await deliverNotices(env)`. Its failures never change the reply.

- [ ] **Step 1: Write the failing tests**

```ts
const fakeBingo = (log: string[], failing = false): GamesBinding => ({
  forgetAccount: async (id) => { if (failing) throw new Error('down'); log.push('forget ' + id); },
  mergeAccount: async (from, to) => { if (failing) throw new Error('down'); log.push(`merge ${from} ${to}`); },
  exportAccount: async () => [],
});
it('writes a forget notice with a deletion, and sends it', async () => {
  const account = await fullAccount();
  await deleteAccount(env.DB, account.id, T);
  const log: string[] = [];
  expect(await deliverNotices({ DB: env.DB, BINGO: fakeBingo(log) })).toBe(1);
  expect(log).toEqual(['forget ' + account.id]);
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM game_notices').first('n')).toBe(0);
});
it('writes a merge notice when a guest signs into an existing account, and none for an upgrade or a switch', async () => {
  // existing full account for m2@example.com; a guest signs in with it → one 'merge' row (guest id → account id)
  // a guest signing in with a new email (upgrade) → no row; a full account signing into another → no row
});
it('lets the deletion succeed when Bingo cannot be reached, and sends the notices later in order', async () => {
  // guest G merges into F (via completeSignIn), then F is deleted through POST /account/delete with env { BINGO: fakeBingo([], true) } → 200 deleted page
  // deliverNotices with a working fake → log equals [`merge G F`, `forget F`]
});
it('leaves notices waiting where there is no Bingo', async () => { /* deliverNotices({ DB, BINGO: undefined }) → 0; rows remain */ });
```

(Write the bodies given as comments out in full. `schema.test.ts` now expects `game_notices` in the list.)

- [ ] **Step 2: Run** `cd Source && npx vitest run` — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: Apply locally** — `npx wrangler d1 migrations apply codeonipassport --local`.
- [ ] **Step 6: Commit** — `git commit -m "feat: tell bingo about merges and deletions, and keep trying until it hears"`

---

### Task 11: The data download includes your games

**Files:**
- Modify: `Source/worker/accounts.ts` (`AccountExport.games`), `Source/worker/account-route.ts`
- Test: `Source/tests/account.test.ts`

**Interfaces:**
- Consumes: `deliverNotices`, `GamesBinding` (Task 10).
- Changes:
  - `AccountExport` gains `games: unknown[]`.
  - `GET /account/data` first runs `await deliverNotices(env)`, so a merge waiting to go out is in Bingo before the export. It then calls `env.BINGO.exportAccount(account.id)`.
  - With no `BINGO`, or if the call throws: `messagePage('Try again in a minute', 'We could not gather your games just now, so the download would be incomplete. Please try again in a minute.', dev, 503)`. A download must be whole or not given.

- [ ] **Step 1: Write the failing tests**

```ts
it('puts the games Bingo keeps into the download, after sending any waiting merge', async () => {
  const calls: string[] = [];
  const BINGO: GamesBinding = { forgetAccount: async () => {}, mergeAccount: async () => { calls.push('merge'); }, exportAccount: async (id) => (calls.push('export'), [{ id: 'g1', outcome: 'win' }]) };
  // a guest merged into a full account just now (a merge notice waiting), its cookie → GET /account/data with env { BINGO }
  // → 200, body.games equals [{ id: 'g1', outcome: 'win' }], calls equals ['merge', 'export']
});
it('refuses an incomplete download when Bingo cannot be reached', async () => { /* exportAccount throws → 503 */ });
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` — Expected: PASS (the existing download test now injects a `BINGO` fake).
- [ ] **Step 5: Commit** — `git commit -m "feat: include a player's games in their data download"`

---

### Task 12: The daily clean-up

**Files:**
- Create: `Source/worker/clean-up.ts`, `Source/tests/clean-up.test.ts`
- Modify: `Source/worker/index.ts` (`scheduled`), `wrangler.jsonc` (`triggers`)

**Interfaces:**
- Consumes: `forgetNotice`, `deliverNotices` (Task 10); `DAY` (limits.ts).
- Produces, `Source/worker/clean-up.ts`:
  - `export const GUEST_LAPSE_DAYS = 90`
  - `export interface CleanUpCounts { lapsedGuests: number; limits: number; loginTokens: number; sessions: number; heldHandles: number; noticesSent: number }`
  - `export function dailyCleanUp(env: Pick<Env, 'DB' | 'BINGO'>, now: number): Promise<CleanUpCounts>`. Lapsing is one batch, so the three statements see the same rows, with `cutoff = now - GUEST_LAPSE_DAYS * DAY`:
    1. `INSERT INTO game_notices (kind, account_id, created) SELECT 'forget', id, ? FROM accounts WHERE kind = 'guest' AND last_seen < ?`
    2. `DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE kind = 'guest' AND last_seen < ?)`
    3. `DELETE FROM accounts WHERE kind = 'guest' AND last_seen < ?`

    Then it clears old rows:
    - `DELETE FROM limits WHERE window_start <= ?` with `now - DAY`. The longest window is a day, so any such row is finished.
    - `DELETE FROM login_tokens WHERE expires <= ?` with `now`. These rows hold email addresses.
    - `DELETE FROM sessions WHERE expires <= ?` with `now`.
    - `DELETE FROM held_handles WHERE until <= ?` with `now`.

    Last, `deliverNotices(env, 500)`. It logs one line of the counts: numbers only, no ids.
- `makeHandler` returns `scheduled(controller, env, ctx) { ctx.waitUntil(dailyCleanUp(env, deps.now())); }` too.
- `wrangler.jsonc`: `"triggers": { "crons": ["30 3 * * *"] }`, commented: once a day at 03:30 UTC. Run the whole suite right after adding it.

- [ ] **Step 1: Write the failing tests**

```ts
const guest = async (lastSeen: number) => { const g = await createGuest(env.DB, 'G', lastSeen); await createSession(env.DB, g.id, lastSeen); return g; };
it('removes guests unused for 90 days with their sessions, keeps the rest, and tells Bingo', async () => {
  const cutoff = T - GUEST_LAPSE_DAYS * DAY;
  const old = await guest(cutoff - 1);
  const recent = await guest(cutoff);
  const full = await fullAccount(); await env.DB.prepare('UPDATE accounts SET last_seen = 0 WHERE id = ?').bind(full.id).run();
  const log: string[] = [];
  const counts = await dailyCleanUp({ DB: env.DB, BINGO: fakeBingo(log) }, T);
  expect(counts.lapsedGuests).toBe(1);
  expect(await getAccount(env.DB, old.id)).toBeNull();
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?').bind(old.id).first('n')).toBe(0);
  expect(await getAccount(env.DB, recent.id)).not.toBeNull();
  expect(await getAccount(env.DB, full.id)).not.toBeNull();
  expect(log).toContain('forget ' + old.id);
});
it('clears finished limit windows, used-up sign-in links, ended sessions and expired username holds', async () => {
  // limits rows at window_start T - DAY (gone) and T - DAY + 1 (kept); login_tokens expires T (gone) and T + 1 (kept);
  // a session expiring at T (gone); held_handles until T (gone) and T + 1 (kept) → counts match, rows as stated
});
it('runs from the daily trigger', async () => {
  const waits: Promise<unknown>[] = [];
  makeHandler({ fetch, now: () => T, sendEmail: async () => {} }).scheduled!({ cron: '30 3 * * *', scheduledTime: T } as never, { ...env, BINGO: fakeBingo([]) }, { waitUntil: (p: Promise<unknown>) => waits.push(p) } as never);
  await Promise.all(waits);
  expect(waits).toHaveLength(1);
});
```

(Move `fakeBingo` into `tests/helpers.ts` so Tasks 10–12 share it.)

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: lapse unused guests and clear old rows every day"`

---

### Task 13: Say what is now true

**Files:**
- Modify: `Source/worker/pages.ts` (`privacyPage`, `deletedPage`), `Source/tests/pages.test.ts` (or `account.test.ts`, wherever the privacy page is tested)
- Modify: `README.md` (line "Clean-up of old limit counters and lapsed guest accounts" moves from not-built to built; "Run it locally" says to run Bingo on 8788 too for the games calls), `docs/architecture.md` ("Telling games", "The daily clean-up", and the "What is not here yet" list loses lapsing, limit clean-up and telling games)
- Modify: `Source/tests/accounts.live.mjs` (one step)

**Interfaces:**
- The privacy page states these facts in plain, short sentences. The exact wording is the builder's.
  - Games keep a record of each game played with an account: when, the type, how it ended, the numbers called, both boards, and the name played under. Stats are worked out from those records.
  - A signed-in account's profile and stats can be seen by other players. A guest's stats only by that guest.
  - Deleting your account also removes your name from those records. The games stay, and your opponents see "Deleted player".
  - A guest account not used for 3 months is removed, with its sessions. Its games stay, shown as "Former guest". This runs every day.
  - The data download includes your game records.
  - The short-lived counts kept against abuse are removed after a day, and unused sign-in links once they expire.
- `deletedPage` text: `'Your account is deleted. Your games stay in other players\' histories as "Deleted player". Your username is held for 90 days so nobody can pose as you.'`

- [ ] **Step 1: Write the failing test**

```ts
it('says what happens to game records, and that the clean-up runs', async () => {
  const text = await (await call('/privacy')).text();
  for (const fact of ['Deleted player', 'Former guest', '3 months', 'download']) expect(text).toContain(fact);
  expect(text).not.toContain('not running yet');
  expect(text).not.toContain('does not yet remove');
});
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** the page text, `deletedPage`, README and architecture.
- [ ] **Step 4: Live step** in `accounts.live.mjs`, after the existing delete step: the delete still answers the deleted page when no Bingo is running locally (the notice waits). Step: **"deleting works even when a game cannot be told at once"**.
- [ ] **Step 5: Run** `npx vitest run && npx tsc --noEmit`; then the live test as in its header. Expected: PASS; `All checks passed.`
- [ ] **Step 6: Commit, push, PR** — `git commit -am "docs: say what happens to game records and that the clean-up runs"`; `git push -u origin features/game-records`; `gh pr create --base main`. The description says: deploy only after Bingo's Part 1 is live, and only after Owner step 4.

---

### Task 14: Verify phase 2 end to end

**Files:** none changed.

- [ ] **Step 1: Units and types** — Bingo: `cd D:/Code/GitHub/bingo-nxn/Source && npm test && npm run build`. Passport: `cd D:/Code/GitHub/codeoni-passport/Source && npx vitest run && npx tsc --noEmit`. Expected: all pass.
- [ ] **Step 2: Ticket file still identical** — `diff D:/Code/GitHub/codeoni-passport/Source/shared/ticket-verify.ts D:/Code/GitHub/bingo-nxn/Source/worker/ticket-verify.ts`. Expected: no output.
- [ ] **Step 3: Live tests** — both local migrations applied. Passport on 8789, and Bingo on 8788 with `npx wrangler dev --port 8788 --local-upstream 127.0.0.1:8788`. Run `node tests/room.live.mjs` (Bingo) and `node tests/accounts.live.mjs` (Passport). Expected: both `All checks passed.`
- [ ] **Step 4: By-hand walk, both services running, on `http://127.0.0.1:8788`**. Browsers: A (normal window), B (private window), C (another browser).
  - [ ] A and B, both guests, play a link game to the end. Each "My games" shows one game against the other, marked "(guest)", with both boards.
  - [ ] A plays the computer: "Against the computer" shows 1. A reload of the result screen does not add a second.
  - [ ] A signs in with a new email (development sign-in) and picks username `walk_a`. A's history is unchanged. B opens `/u/walk_a` and sees A's stats and "You against …: 0 won, 1 lost" (or the reverse).
  - [ ] C, a guest, plays B one game, then signs in with A's email (a merge). A's "My games" now lists C's game too, and B's history shows that opponent as `… @walk_a`.
  - [ ] A downloads their data. The file has `games`, holding every game above, with no opponent names.
  - [ ] A deletes the account. B's history now shows "Deleted player" for those games. `/u/walk_a` says no such player.
  - [ ] Stop Bingo. B signs in as a new account and deletes it: the page says deleted. Start Bingo again. Run Passport's clean-up locally: restart Passport with `--test-scheduled` added, then `curl "http://127.0.0.1:8789/cdn-cgi/handler/scheduled?cron=30+3+*+*+*"` (older Wrangler: `/__scheduled`). Its log line shows `noticesSent` of at least 1.
  - [ ] Guest lapse: `npx wrangler d1 execute codeonipassport --local --command "UPDATE accounts SET last_seen = 0 WHERE kind = 'guest'"`, then trigger the clean-up again. B's next visit is a new guest with an empty "My games". Opponents of B's old guest see "Former guest".
  - [ ] Stop Passport. A game between two browsers still plays and shows the "won't be recorded" notice, as in phase 1.

---

## Owner steps

These need the owner's go-ahead. The controller runs each command only after it, and waits for each one's expected result before the next.

**Part 1 (Bingo)**

1. **Create the database** (before Task 1 Step 2), from `D:\Code\GitHub\bingo-nxn`: `npx wrangler d1 create bingo`. Expected: a `database_id`. The builder puts it in `wrangler.jsonc` and applies the local migrations again (`npx wrangler d1 migrations apply bingo --local`).
2. **Migrate the live database before merging** (after the Part 1 PR is reviewed, before it merges): `npx wrangler d1 migrations apply bingo --remote`. Expected: `0001_history.sql` applied. Check: `npx wrangler d1 execute bingo --remote --command "SELECT name FROM sqlite_master WHERE type = 'table'"` lists `games`, `game_players`, `merged` and `players`.
3. **Merge the Part 1 PR.** Workers Builds deploys bingo.codeoni.com. Check: `curl -s -o /dev/null -w "%{http_code}" https://bingo.codeoni.com/api/me` → `401` (the database is bound; no ticket was sent). Play one game on the live site, then `npx wrangler d1 execute bingo --remote --command "SELECT COUNT(*) AS n FROM games"` → at least 1.

**Part 2 (Passport)**: only once step 3 has passed.

4. **Migrate Passport's live database**: `cd D:\Code\GitHub\codeoni-passport && npx wrangler d1 migrations apply codeonipassport --remote`. Expected: `0002_game_notices.sql` applied.
5. **Merge the Part 2 PR and deploy** from `main`: `npx wrangler deploy`. Expected: the deploy lists the `BINGO` service binding (entrypoint `Games`) and the cron `30 3 * * *`. Check: `https://passport.codeoni.com/privacy` shows the new text. A test account deleted on the live site disappears from Bingo: `npx wrangler d1 execute bingo --remote --command "SELECT COUNT(*) AS n FROM players WHERE account_id = '<its id>'"` → 0.
6. **Close the gap** (right after step 5). Any account deleted between steps 3 and 5 was not reported to Bingo. Compare `npx wrangler d1 execute bingo --remote --json --command "SELECT account_id FROM players"` with `npx wrangler d1 execute codeonipassport --remote --json --command "SELECT id FROM accounts"`. Expected: every Bingo id is in Passport. An id missing from Passport is either a deleted account or a guest that was **merged** into another account (a merge deletes the guest's row). Never queue a forget for a merged guest: it would erase games that should follow the player. For each missing id, ask Passport where it went: `npx wrangler d1 execute codeonipassport --remote --json --command "SELECT account_id FROM sessions WHERE merged_from = '<id>' LIMIT 1"`.
   - **A session names it** (the guest was merged): queue a **merge** notice, which the next delivery sends: `npx wrangler d1 execute codeonipassport --remote --command "INSERT INTO game_notices (kind, account_id, to_id, created) VALUES ('merge', '<id>', '<account_id from the query>', <Date.now()>)"`.
   - **No session names it** (an account deleted between steps 3 and 5, or a guest whose sessions are gone): queue a forget: `npx wrangler d1 execute codeonipassport --remote --command "INSERT INTO game_notices (kind, account_id, created) VALUES ('forget', '<id>', <Date.now()>)"`. Passport's data cannot tell a deletion from a merge whose sessions have all expired, and a forget is the safe side for privacy: the player's games are lost to them, but nothing of theirs is left behind.
7. **Recommended: a Cloudflare rate-limit rule on `/api/players/*`** (Security, WAF, Rate limiting rules; for example 60 requests a minute per IP). A public profile view reads one row per game that player has played, so a busy profile fetched in a loop is the one cheap way to run up reads.

**What happens in the gaps**

- **Before step 3:** no game is recorded. Games finished before then are not in anyone's history, and there is nothing to backfill.
- **Between steps 2 and 3:** the tables exist and are unused. Nothing changes for players.
- **At the step 3 deploy:** rooms restart on the new code with their games intact. A game in progress is recorded when it finishes, with `started_at` NULL, because it began before start times were kept.
- **Between steps 3 and 5:** Bingo records games, but Passport does not tell it of merges or deletions.
  - A merged guest's games follow when that player next opens "My games" or finishes a game against the computer, because the ticket names the guest and those two paths call `seePlayer`. Joining a room does not move them. Step 6 delivers the merges that were missed.
  - Deletions are caught by step 6.
  - No guest can lapse yet. The oldest guests date from phase 1 (December 2026), so none reach 90 days before March 2027.
- **Between steps 4 and 5:** `game_notices` exists and is unused.
- **Passport must never deploy before step 3.** Its binding targets Bingo's `Games` entrypoint.

---

## Open questions for the owner

The plan goes ahead on each recommendation unless the owner says otherwise.

1. **Lapsed guests: delete, or keep a disabled row?** The design says "disabled". The accounts table has no such state, and a disabled guest is never used again. **Recommended: delete** the guest and its sessions (Global Constraints). Its games stay as "Former guest".
2. **Opponent names in a history: as they were in that game, or as they are now?** **Recommended: as in that game.** That is what the player saw, and it needs no lookup. The profile page shows the current name.
3. **Should a game against the computer make a guest account for someone who has never played online?** Without one, players who only play the computer get no history or stats. **Recommended: yes**, when the game ends (the design: a guest is made "the first time you start or join a game").
4. **Public profiles: stats only, or the game list too?** The design says "profile, with overall stats". **Recommended: stats only.** A player's game list stays visible only to that player.
