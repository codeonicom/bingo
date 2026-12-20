# The board index, the board builder and the board dashboard: design

Status: accepted for the launch build, partly built. Built: release step 1, the rank, shape and pattern modules (`Source/shared/rank.ts`, `shape.ts`, `patterns.ts`, pull requests #24 and #25). The rest is not built.

Written on 21 December 2026 and revised the same day with the owner's answers, an independent review, the owner's rule for abandoned games, and the lead's decisions on the last open calls, made on the owner's behalf while away and waiting for the owner to confirm them. Decisions marked _(owner)_ are the owner's. Decisions marked _(lead's proposal)_ are the lead's and wait for the owner to confirm them. The "Decisions" list at the end separates the two. Everything else describes the code as it is on `main` today.

## Intent and why

Every Bingo board is an arrangement of the numbers 1 to 25 on a 5 by 5 grid. There are 25! of them: 15,511,210,043,330,985,984,000,000. The owner wants an index of every board the game ever deals or accepts, keyed by the board's own number, shown on a dashboard that takes the job seriously while knowing it can never be finished. _(owner)_

- **It is a joke.** "It's a good joke and a good math problem." Seeing every board would take far longer than the universe has existed. The dashboard says so, with true numbers.
- **It teaches something.** The key is the board's permutation rank (its Lehmer code, a number from 0 to 25!-1). Working with it teaches the factorial number system, big integers, symmetry and the birthday problem. It is the material for an article on the main site.
- **It is the start of real data.** The owner wants, one day, to analyse games with a machine learning tool or have an engine play millions of games, to learn the best strategy and publish it. That is not built now, but every counted game recorded from the reset on must be good enough to replay exactly.
- **Players get a better way to make a board.** Jumble it until they like it, start from a named pattern, or swap cells by hand. Patterns are fun, and a famous pattern is also a real weakness in this game, which makes them part of the research.
- **Abandoned games stop counting.** "Do not count abandoned games. Just add a counter for each player for their abandon count for the last 30 days." "If a game gets abandoned because someone went without responding, it's that player's abandon, not the other's." _(owner)_

All of it is in place before 1 January 2027, the day the owner announces the site publicly. When the owner says so, the stats collected so far are captured for a blog post and every stat in the system is reset. _(owner)_ See "Launch and reset".

## Goals

1. Every board the server deals or accepts in a room is recorded once, under its permutation rank, with when, how it was made, and whether it went on to be played in a counted game. This includes boards of games that never start, abandoned games, rematch boards, every jumble and every pattern, and boards from games with no account in either seat.
2. Boards from games against the computer are recorded too, marked as dealt in the browser, whenever the game is reported (which needs a ticket, see below). No figure about the server's own dealing mixes the two.
3. A game with no account in either seat still leaves no game record, as today. The board index still counts its boards.
4. An abandoned game is not a game: no game record, no replay record, nothing in either player's played, won, lost or drawn figures. _(owner)_ The one player who stopped responding gets one abandon on a count of the last 30 days; the player left waiting gets nothing. _(owner)_
5. The rank is computed by small pure modules with tests (built): board to rank, rank to board, and the board's "shape" (its smallest rank under the 32 rearrangements that keep every line a line).
6. Every player who builds a board, in a room or against the computer, can jumble it, start from one of nine named patterns, swap two cells by tapping them, or place it from empty. In rooms the server still deals, checks, labels and records every board. _(owner: "Everything" is in the launch)_
7. A public dashboard at `/boards` shows the index, honestly, from one cheap read-only endpoint.
8. Every counted game recorded from the reset on can be replayed exactly: both boards and the boards each player went through first, each call, who made it, whether the clock made it, how long the turn ran, who started, the settings and why it ended.
9. Each pull request leaves the live game working, because each one goes live as it merges. _(owner: "Live as it merges")_

## Not in this work

- **The article** and **the blog post of the stats before the reset.** Both are written on the main site. This document lists what they need from the build.
- **The strategy research:** a self-play simulator, an engine, any machine learning. They depend on the replay data, the anonymised export (after launch) and the pure rules in `Source/shared/`, which already allow a headless simulator.
- **Boards other than 5 by 5 in the app.** The key works for 4 to 8 so nothing breaks if a size is added.
- **Any link from the public index to an account, a name or a game.**
- **Framing or embedding Bingo in another site.** Bingo stays at its own address. _(owner)_ A separate small change gives Bingo a shared "Playground / Bingo" top bar; it is not part of this document.
- **The dashboard on the main site.** The main site's pages may only fetch from their own host (see Constraints).
- **The Passport's account page and its Bingo tab.** Bingo supplies the numbers through `/api/me`; the page is the Passport's work.
- **Resetting the Passport or the main site.** They need their own runbooks; this document only lists what they must cover.

## What would make this a failure, even if it works

- A number on the dashboard that is not true, a rounded number not marked as rounded, or a figure about the server's dealing that includes browser-dealt boards.
- The public index tells anyone which account or game a board belongs to.
- A board counted twice because a write was retried or a board was placed after being dealt, or lost because a write failed.
- An abandoned game shows up in anyone's played, won, lost or drawn figures, or a player is charged an abandon for a game the other player walked away from.
- The builder lets a browser choose what the server records as "dealt", "jumbled" or a pattern, or play a board the server has not checked.
- The builder breaks the turn clock or reconnects, or lets a player hold a game up for ever.
- A merge leaves the live game broken, even for an hour.
- Recording costs more than hobby-scale use allows, a single person can make it cost without bound, or a single dashboard view scans a whole table.
- A board batch that can never be written blocks a room, or delays its game records.
- After the reset, a game or a board from before it shows up in the new numbers.
- Counted games turn out not to be replayable, so the research has to start again.

## Constraints

| Constraint                                                                                                                                                                                                 | Where it is                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| The server is the referee; a browser cannot cheat.                                                                                                                                                         | `docs/design.md:13`; `docs/architecture.md:76-78`                                                   |
| Stay within hobby-scale limits: 100,000 D1 rows written a day was the sizing assumption; the account is on the Workers Paid plan, where use beyond the allowance is billed.                                | `docs/design.md:67-69`; `docs/specs/2026-12-16-accounts-and-social-design.md:31`, `:48`, `:238-245` |
| A record is written once, "unless already there", retried until stored, and never affects the game.                                                                                                        | `docs/design.md:63`; `Source/worker/records-db.ts:1-3`; `Source/worker/room.ts:96-147`              |
| A room deletes itself a day after its last change, never while a record waits.                                                                                                                             | `Source/worker/saved.ts:95-98`; `Source/worker/room.ts:358-371`                                     |
| The room keeps its whole state under one storage key.                                                                                                                                                      | `Source/worker/room.ts:89-94`                                                                       |
| Every merge to `main` goes live through Workers Builds; migrations are not applied by it and must be applied to the live database before the merge that needs them. Previews have no database and no vars. | `README.md:98`; `wrangler.jsonc` (`previews`)                                                       |
| No third-party analytics.                                                                                                                                                                                  | `docs/specs/2026-12-16-accounts-and-social-design.md:49`, `:138`                                    |
| A guest's stats are visible only to that guest.                                                                                                                                                            | `docs/specs/2026-12-16-accounts-and-social-design.md:119`; Passport `Source/worker/pages.ts:252`    |
| A computer game is reported only with a ticket, refused without one, and at most 60 an hour per account.                                                                                                   | `Source/src/report.ts:27-31`; `Source/worker/api.ts:92-93`, `:106-114`                              |
| A computer report is at most 4,096 bytes today.                                                                                                                                                            | `Source/worker/api.ts:21`                                                                           |
| Every route under `/api/` accepts only the game's own origin (or none).                                                                                                                                    | `Source/worker/index.ts:96-104`; `Source/worker/origins.ts`                                         |
| Anyone can make rooms, with no limit.                                                                                                                                                                      | `Source/worker/index.ts:51-63`                                                                      |
| The main site's pages may fetch only from their own host (`default-src 'self'`, no `connect-src`).                                                                                                         | codeoni.com repo, `Source/worker/security-headers.js:7-8`                                           |
| Each tool lives in its own repo with its own address.                                                                                                                                                      | `README.md:5`; accounts spec `:145`                                                                 |
| The rules are pure functions; time and randomness are passed in.                                                                                                                                           | `docs/design.md:57`; `Source/shared/game.ts:1-7`; `Source/shared/rules.ts:9-10`                     |
| The board size is the word's length, 4 to 8, and the Worker already accepts any such word.                                                                                                                 | `Source/shared/rules.ts:12-13`; `Source/shared/game.ts:114-125`                                     |

## How things work today

**Boards.** A board is a flat list of the numbers 1 to N², read row by row: the cell in row r, column c is at `r * n + c` (`Source/shared/rules.ts:3-7`). `randomBoard` (`rules.ts:16-23`) is a Fisher-Yates (Durstenfeld) shuffle driven by a `Random` function. The room passes `Math.random` (`Source/worker/room.ts:282`, and the defaults in `Source/shared/game.ts:241`, `:308`, `:422`, `:453`). No crypto source is used for boards; only room codes use `crypto.getRandomValues` (`Source/worker/index.ts:42-45`).

- Given a perfect random source, the shuffle is uniform: every one of the 25! boards has the same chance. `Math.floor(random() * (last + 1))` adds a bias smaller than one part in 2^50, which no test could see.
- `Math.random` in V8 (both the Worker and the browser) is a fast generator with 128 bits of state (xorshift128+ in current versions). A board needs about 83.7 bits of choice (log2 25! = 83.68). So the generator has enough states that it could in principle reach every board, but nobody has proved that it does, and it is not designed to be unpredictable: someone who sees enough of its output can in principle predict what follows. In a rematch both boards are dealt one after the other from the same generator (`game.ts:459-464`).
- _(lead's proposal)_ The room passes a crypto-backed `Random` (built from `crypto.getRandomValues`, 53 bits per call), and so does the computer game in the browser. The rules stay pure. Then the article can say plainly: uniform, every board reachable, unpredictable.

**Where boards are made.**

| Path                                                                                                                                                 | Where                      | Code                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------- |
| Room, "shuffled": a seat's board is dealt when the seat is first taken                                                                               | server                     | `game.ts:290-297`                              |
| Room, rematch: both boards dealt again ("shuffled") or cleared ("manual"); rounds have no limit                                                      | server                     | `game.ts:449-474`                              |
| Room, "own numbers": tap cells to place 1, 2, 3 and so on, maybe "fill the rest at random" in the browser, then `place`; checked with `isValidBoard` | browser, checked by server | `Source/src/PlaceBoard.tsx`; `game.ts:303-319` |
| Computer game: both boards dealt in the browser                                                                                                      | browser                    | `Source/src/useSoloRoom.ts:31-43`              |
| The front page's animated example                                                                                                                    | browser, never played      | `Source/src/demoGame.ts`                       |

**Fill.** The room's creator chooses once, for both players: `'random'` or `'manual'` (`game.ts:21`, `:41-46`, `:114-125`; `Source/src/Home.tsx:24`, `:130-150`). A game against a friend that starts from a computer game always uses `'random'` (`Source/src/RoomScreen.tsx:91`), and so does every computer game (`useSoloRoom.ts:33-38`). In a manual room the game waits in `placing` until both boards are in, with no clock (`game.ts:210-225`): a player who never places holds the game until the room clears itself a day later.

**Records.** When a game ends, or a half-played room is cleared, the room builds a `GameRecord` (`Source/worker/record.ts:33-72`), keeps it in its own storage in the same write as the final state, and writes it to D1 "unless already there" (`records-db.ts:14-85`), retrying with back-off (`saved.ts:74-78`) for as long as it takes. A game with no account in either seat is not recorded (`record.ts:35`). A computer game is reported by the browser when it ends, only with a ticket (the browser asks for one and a guest is made if needed, `src/report.ts:21-31`), checked for being playable (`Source/worker/computer-report.ts`), limited to 60 an hour per account, and recorded with `mode = 'computer'`. One called off is never reported (`useSoloRoom.ts:84-89`), and a report that fails to send is lost. The schema is in `Source/migrations/0001_history.sql`.

**Abandoned games today.** `reason = 'abandoned'` (`game.ts:79`, `0001_history.sql:9`) comes from four places:

| How                                                                                            | Code                                               | Today                                          |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| The first-move clock runs out against a person: the player to move never made their first move | `game.ts:428-431`                                  | finished, recorded as abandoned for both seats |
| A player gives up before both have moved ("Call this game off?")                               | `game.ts:406-415`; `Source/src/Controls.tsx:29-77` | finished, recorded as abandoned for both seats |
| The room is cleared a day after its last change with a game in `placing` or `playing`          | `room.ts:358-364`; `record.ts:42-43`               | recorded as abandoned ("Not finished")         |
| A game against the computer called off                                                         | `useSoloRoom.ts:88`                                | not reported, not recorded                     |

A room with a clock can only reach the third case in `placing` (a manual room where someone never placed): in `playing` the alarm keeps the game moving until it finishes. With no turn limit a game in `playing` reaches it when nobody moves for a day.

Abandoned rows are already left out of every figure: `statsLine` skips them (`Source/worker/stats.ts:17`), head-to-head skips them (`history-db.ts:238`), the front page's recent games skip them (`Source/src/RecentGames.tsx:32`), and codeoni.com's public game count skips them (`room.ts:382`). But they are stored, listed in My games under "Abandoned" (`Source/src/MyGames.tsx:38`; `api.ts:44`), and nobody is charged for them.

Two misses in a round lose the game on the clock (`game.ts:432-436`, `reason = 'forfeit'`). That is a counted result today: a loss for the slow player, a win for the other, and the "lost on the clock" figure (`stats.ts:27`). Giving up after both have moved is `'resign'`, also counted.

## Approaches considered for the key

**Five-bit packing.** Each of the 25 cells holds a number 1 to 25, which fits in 5 bits: 125 bits, 16 bytes.

- Easy to write and read: shift and mask, no big numbers.
- Wasteful: 2^125 is about 4.25 × 10^37 codes, of which only one in about 2.7 × 10^12 is a real board. The number means nothing: neighbouring codes are not neighbouring boards, and most codes are not boards at all.
- No order worth showing on a number line, and no "board no. X of 25!".

**The permutation rank (Lehmer code).** Write the board as a permutation and count, for each cell, how many later cells hold a smaller number. Those counts are the digits of the rank in the factorial number system.

- Every number from 0 to 25!-1 is exactly one board, and every board exactly one number. It needs 84 bits, 11 bytes.
- The number means something: the ascending board is 0, the descending board is 25!-1, and boards that start alike sit near each other. "Board no. X of 15,511,210,043,330,985,984,000,000" is literally true.
- It costs big-integer arithmetic (JavaScript `BigInt`) and about 300 small steps per board, which is nothing.

**The owner chose the rank** _(owner)_, because the number is meaningful and it teaches more.

## The design

### The rank, shape and pattern modules (built)

Built in release step 1 as three pure modules in `Source/shared/`, for any n from 4 to 8. The interface as built:

```ts
// rank.ts
export function boardCount(n: number): bigint; // (N²)!, the number of boards
export function rankOf(board: Board): bigint | null; // null when it is not a valid board
export function boardAt(rank: bigint, n: number): Board | null; // null when the rank is out of range
export function keyWidth(n: number): number; // digits of boardCount(n) - 1
export function rankKey(rank: bigint, n: number): string | null; // the rank as stored and sent, zero-padded
export function rankFromKey(key: string): bigint | null;
// shape.ts
export type CellMap = number[];
export function symmetries(n: number): CellMap[]; // the cell rearrangements that keep every line a line
export function shapeOf(board: Board): bigint | null; // the smallest rank among the board's images
export function sameShape(a: Board, b: Board): boolean;
// patterns.ts
export const PATTERNS: readonly Pattern[]; // { id, name, description }, in the order to show
export function patternBoard(id: string, n: number): Board | null; // null when not offered for this size
export function patternOf(board: Board): string | null; // which pattern this board is exactly, if any
```

The rest of this document uses these names.

Definition. For a board b of length N = n², with d_i = the number of positions j > i with b[j] < b[i], the rank is the sum of d_i × (N-1-i)!. `boardAt` reverses it by repeated division by (N-1-i)!, taking the d_i-th smallest number still unused.

Tests (built with the modules, run by the existing `vitest run`):

- Known vectors, 5 by 5: the ascending board has rank 0; the descending board has rank 15,511,210,043,330,985,983,999,999 (25!-1); the pattern boards below have the ranks in their table.
- Round trip: for random boards and random ranks (and the ranks 0, 1, 25!-2, 25!-1), `boardAt(rankOf(b)) = b` and `rankOf(boardAt(r)) = r`, for every n from 4 to 8.
- Order: comparing ranks agrees with comparing boards cell by cell (the rank is the lexicographic position).
- `keyWidth`: 14 digits for n = 4, 26 for 5, 42 for 6, 63 for 7, 90 for 8. Text order equals number order.
- The symmetry count (below), proved by brute force.

### The symmetries, verified

A move in this game only ever asks "which lines are complete?" (`rules.ts:47-56`, `:75-82`). The lines are the n rows, the n columns, and the two diagonals, cells `i * n + i` and `i * n + (n-1-i)` (`rules.ts:36-45`). So two boards play identically, for their owner, if one is the other with its cells moved by a rearrangement that maps the set of lines onto itself.

The group of such rearrangements, for every n from 3 to 8:

- Pick a permutation s of the indices 0 to n-1 that commutes with reversal r(i) = n-1-i, so s(n-1-i) = n-1-s(i). Apply s to the rows and to the columns: cell (i, j) goes to (s(i), s(j)). Rows stay rows, columns stay columns, and because s commutes with r, each diagonal stays itself.
- Optionally apply r to the columns as well: (i, j) goes to (s(i), r(s(j))). This swaps the two diagonals (a mirror).
- Optionally transpose: (i, j) goes to (j, i).

The permutations that commute with r pair up the indices {i, n-1-i}: they may permute the k = floor(n/2) pairs among themselves and swap within each pair, and must fix the middle index when n is odd. There are 2^k × k! of them. With the two optional steps the group has 2^(k+2) × k! elements, all different.

| n          | 3   | 4   | 5   | 6   | 7   | 8    |
| ---------- | --- | --- | --- | --- | --- | ---- |
| Group size | 8   | 32  | 32  | 192 | 192 | 1536 |

For 5 by 5, k = 2, so 2^2 × 2! = 8 permutations, times 2 times 2: **32**. A brute-force search over all cell rearrangements that keep the line set (pruned by how many lines each cell and each pair of cells share, then checking every line) finds exactly 8, 32, 32, 192, 192 and 1536 for n = 3 to 8, so there are no others: no rearrangement turns a row into a diagonal, even on 4 by 4. The test must repeat that search for n = 4 and 5 using `allLines` from `rules.ts`, and check that `symmetries(n)` equals its result as a set.

The ordinary turns and mirrors of the square (8 in all) are among the 32. The other 24 shuffle rows and columns together, for example swapping rows 0 and 1, rows 3 and 4, and the same columns.

Because a board holds 25 different numbers, only the identity leaves a board unchanged. So every shape is exactly 32 boards, and there are exactly 25!/32 = 484,725,313,854,093,312,000,000 shapes.

One more symmetry matters for research, not for the index: renaming the numbers on both boards at once changes nothing in a game. So a game is really decided by how the two boards sit against each other, not by either board alone.

### Patterns (`Source/shared/patterns.ts`)

Each pattern is a pure function of n, returns a board, and says which sizes it is offered for. The table matches what is built; the builder offers a pattern only where `patternBoard` returns a board. Names _(lead's proposal)_:

| Id            | Name        | Rule                                                                                                                                                                                                       | 5 by 5 board, row by row                                                  | Rank                       | Sizes                                                                              |
| ------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| `typewriter`  | Typewriter  | 1 to N², row by row, left to right                                                                                                                                                                         | 1 2 3 4 5 / 6 7 8 9 10 / ...                                              | 0                          | 4 to 8                                                                             |
| `countdown`   | Countdown   | N² down to 1, row by row                                                                                                                                                                                   | 25 24 23 22 21 / ...                                                      | 15511210043330985983999999 | 4 to 8                                                                             |
| `snake`       | Snake       | even rows left to right, odd rows right to left                                                                                                                                                            | 1 2 3 4 5 / 10 9 8 7 6 / 11 ...                                           | 506519820400175280         | 4 to 8                                                                             |
| `rainfall`    | Rainfall    | 1 to N², column by column, top to bottom                                                                                                                                                                   | 1 6 11 16 21 / 2 7 12 17 22 / ...                                         | 113052112061209633320240   | 4 to 8                                                                             |
| `whirlpool`   | Whirlpool   | spiral clockwise from the top left corner, inwards                                                                                                                                                         | 1 2 3 4 5 / 16 17 18 19 6 / 15 24 25 20 7 / 14 23 22 21 8 / 13 12 11 10 9 | 1284241621545912359        | 4 to 8                                                                             |
| `big-bang`    | Big Bang    | Whirlpool counted backwards (N²+1 minus the Whirlpool number), so 1 is at the centre and the numbers spiral outward                                                                                        | 25 24 23 22 21 / 10 9 8 7 20 / 11 2 1 6 19 / 12 3 4 5 18 / 13 14 15 16 17 | 15511208759089364438087640 | 5 and 7 (odd sizes only)                                                           |
| `staircase`   | Staircase   | cells in order of r + c, then r (diagonal stripes from the top left)                                                                                                                                       | 1 2 4 7 11 / 3 5 8 12 16 / 6 9 13 17 20 / 10 14 18 21 23 / 15 19 22 24 25 | 1291871392644256710840     | 4 to 8                                                                             |
| `abracadabra` | Abracadabra | a magic square: every row, column and main diagonal has the same sum, 65 on 5 by 5. Odd n: the Siamese method (1 in the top middle, step up and right, wrapping; when the cell is taken, step down)        | 17 24 1 8 15 / 23 5 7 14 16 / 4 6 13 20 22 / 10 12 19 21 3 / 11 18 25 2 9 | 10496256746906371296914104 | 4, 5, 7, 8 (odd n by the Siamese method, 4 and 8 by the doubly even method; not 6) |
| `gallop`      | Gallop      | a knight's tour: each number is a knight's move from the one before. Depth-first search from the top left corner, trying moves with the fewest onward moves first (Warnsdorff), ties in a fixed move order | 1 12 25 18 3 / 22 17 2 13 24 / 11 8 23 4 19 / 16 21 6 9 14 / 7 10 15 20 5 | 284019131819744448872793   | 5 to 8 (4 by 4 has no tour)                                                        |

Tests: each pattern is a valid board for every size it claims; Snake, Whirlpool, Big Bang and Staircase match the rules cell by cell; Abracadabra's 2n + 2 lines all sum to n(n² + 1)/2; Gallop's consecutive numbers are a knight's move apart; the 5 by 5 boards and ranks equal the table (checked against the built modules).

Typewriter, Countdown and Rainfall are **the same shape** (shape 0): Countdown is Typewriter turned half way round, Rainfall is Typewriter mirrored on its diagonal. And a famous pattern is predictable: an opponent who guesses you played Typewriter knows your board, can avoid calling the numbers that finish your lines, and can call numbers that help only them. That weakness is real, so the index and the game record keep which pattern was used.

### Abandoned games

#### The owner's rule

An abandoned game is not a game. It leaves no game record and no replay record, and it is in nobody's played, won, lost or drawn figures. _(owner)_ Each player has a count of the games they abandoned in the last 30 days. Only the player who stopped responding is charged; the player left waiting is never charged, and the game does not count against them either. _(owner)_

#### When a game is abandoned, and who is charged

_(lead's proposal, from the game's own states)_

A game **has not started** while it is `waiting` or `placing`: not both boards are in. A game **has started** once it is `playing`. A started game ends one of four ways: a win or a draw, a resignation (giving up after both have moved), a forfeit (two missed turns in a round), or an abandon. Only an abandon is not counted.

| Case                                                                                                                                                                                      | State       | Abandoned?                                        | Charged                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only one player ever came (`waiting`), room cleared                                                                                                                                       | not started | not a game                                        | nobody                                                                                                                                                            |
| `placing`, one board in, the other player never placed, room cleared (a manual room today, or a Build room with no turn limit and so no setup clock)                                      | not started | yes                                               | the player who never placed                                                                                                                                       |
| `placing`, neither board in, room cleared                                                                                                                                                 | not started | not a game                                        | nobody                                                                                                                                                            |
| Build room, the setup clock runs out                                                                                                                                                      | not started | no: the clock plays the draft and the game starts | nobody                                                                                                                                                            |
| The first-move clock runs out (against a person, with a clock), and the player to move is the one whose action began the round (their join, their last board or their rematch acceptance) | started     | yes                                               | the player whose first move it was: they were there, and did not move                                                                                             |
| The first-move clock runs out, and the player to move is the one who had been waiting when the round began (or the room was saved before this was kept)                                   | started     | yes                                               | **nobody**: the player who began the round was there; the one to move may never have seen the game start                                                          |
| "Call this game off?" before both have moved, while the other seat has no open connection                                                                                                 | started     | yes                                               | **nobody**: the other player has left, and the caller is the one who stayed                                                                                       |
| "Call this game off?" before both have moved, the other player is to move and has not moved, and their turn has run for less than the first-move time (15 seconds, pauses not counted)    | started     | yes                                               | **nobody**: pressing the button a second into a move must not charge a player who had no time (anyone, with or without an account, could otherwise charge anyone) |
| "Call this game off?" before both have moved, the other player is to move, has not moved, is connected and their turn has run for at least the first-move time                            | started     | yes                                               | the other player: the caller was left waiting on them                                                                                                             |
| "Call this game off?" before both have moved, in any other case (the caller is the one to move, or the other player has moved)                                                            | started     | yes                                               | the caller: they walked away from a player who was there                                                                                                          |
| No turn limit, nobody moves for a day, room cleared                                                                                                                                       | started     | yes                                               | the player whose turn it was                                                                                                                                      |
| Two missed turns in a round (`'forfeit'`)                                                                                                                                                 | started     | no: a counted loss for the slow player, as today  | nobody                                                                                                                                                            |
| Giving up after both have moved (`'resign'`)                                                                                                                                              | started     | no: a counted loss, as today                      | nobody                                                                                                                                                            |
| A game against the computer called off                                                                                                                                                    | started     | not reported, as today                            | nobody                                                                                                                                                            |

**When both stop.** For a room cleared a day after its last change, the game is always waiting on exactly one player: the one whose turn it is, or, while placing, the one not yet placed. That player is charged, even if the other has gone too. In `placing` with neither board in, nobody is charged, because no one was left waiting by someone else.

The rule needs new facts. In "Call this game off?" the room checks whose turn it is and who has moved (`game.turn`, `calledBy`), whether the other seat has an open connection, and how long the turn has really run (`turnRunMs`, pauses excluded). The game also keeps `startedBy`, the seat whose action began the round (an optional field, so a room saved earlier simply charges nobody on a first-move timeout). Nothing in the clock changes.

#### What changes in the code

- `Result` gains who is charged: `{ winner: null; reason: 'abandoned'; by: Seat | null }`, set by `turnTimedOut` (`game.ts:428-431`) and `giveUp` (`game.ts:406-415`) by the table above. The room works out the cleared-room cases the same way when it clears (`room.ts:358-364`), from the phase, the boards and the turn.
- `record.ts` returns no game record for an abandoned game. In its place the room queues an **abandon note** `{ gameId, accountId, at }`, only when the charged seat has an account; a seat with no account has nothing to count. The note uses the same queue, retry and epoch guard as a record.
- The `games` and `game_players` tables keep `'abandoned'` in their CHECKs (rows from before the merge still hold it until the reset) but get no new ones. `stats.ts`, head-to-head and the recent games list already skip it; nothing there changes.
- My games loses the "Abandoned" filter (`MyGames.tsx:38`, `api.ts:44`) and the "Not finished" label (`Source/src/history.ts:38`, `:46`), in the same merge. Old abandoned rows still show under "All" until the reset empties them.
- The result screen still says "Game called off" (`Result.tsx:62-72`, `attention.ts:76`). It adds, for the charged player only: "This counts as an abandoned game for you." The other player sees "This does not count against you."
- The first-move clock, the forfeit rule and "lost on the clock" are unchanged.

#### The count of the last 30 days

```sql
-- One row per abandoned game, for the one account charged. Written once per game.
CREATE TABLE abandons (
  game_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  opponent_id TEXT,        -- the other seat's account; a game whose two seats are one account after a merge is not counted
  at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX abandons_account ON abandons(account_id, at);
```

- **Write once:** `INSERT OR IGNORE` keyed by the game id, with the account mapped through `merged` in SQL as `records-db.ts:11-12` does, and the epoch guard. About 2 rows written per abandon, where an abandoned game's record cost about 14 before.
- **Read:** `SELECT COUNT(*) FROM abandons WHERE account_id = ? AND at > ? AND opponent_id IS NOT account_id` with now minus 30 days: an index range, a handful of rows.
- **Clean-up:** a daily scheduled run of the Worker (a cron trigger in `wrangler.jsonc`, a `scheduled` handler in `index.ts`) deletes rows older than 30 days. The read filters by date anyway, so a missed run changes no number.
- **Merge:** `mergeAccount` (`accounts-db.ts`) moves the rows to the new account. **Forget:** `forgetAccount` deletes them; a gone account has no count. **Export:** `exportAccount` adds the dates of the account's own abandons in the last 30 days.
- **Where it shows:** in `/api/me` and on the player's own Bingo numbers in My games ("Games you abandoned in the last 30 days: N"), for guests and full accounts, and on a full account's public profile (`/api/players/HANDLE` and `/u/HANDLE`), since its point is to tell an opponent what to expect. _(lead's decision on the owner's behalf, to be confirmed)_ A guest's count is seen only by that guest.
- **For the Passport's account page:** the read method `accountStats(id)` on Bingo's `Games` entrypoint returns `{ people, computer, abandonedLast30Days }`, where `abandonedLast30Days` is this count. The method and field are specified in the Passport repository's `docs/specs/2026-12-21-site-sign-in-and-account-design.md` (section 6.3); it only reads.

#### Boards in abandoned games

_(lead's proposal)_ Boards dealt in a game that is then abandoned still go in the public index, because the owner asked to index "all game boards that's ever generated by this server", and the index is about boards, not games. Their "played" flag is false: in the index, "played" means "the board of a counted game".

#### Research

An abandoned game leaves no record, so its moves are lost for replay. Only its boards remain, anonymously, in the index. The research works from counted games only.

### Recording

#### Where boards are logged

The pure game logs boards; the room moves the log to D1. In `Source/shared/game.ts`:

```ts
export type BoardHow = "dealt" | "jumbled" | "pattern" | "edited" | "placed";
export interface BoardLogEntry {
  seat: Seat;
  round: number;
  board: Board;
  how: BoardHow;
  pattern: string | null; // set for 'pattern', and for 'edited' when the base was a pattern
  at: number;
  played: boolean; // set when the round ends counted: this was the seat's board in a counted game
}
// Game gains: boardLog?: BoardLogEntry[]   (optional so a room saved earlier still reads)
```

- `join` and `rematch` log every board they deal (`'dealt'`). `jumble` and `pattern` log theirs. `place` logs the board it accepts, unless it is already logged (next point).
- **A board is logged once per seat per round.** When a seat's board is equal to one already logged for that seat in this round (a pattern chosen twice, a `place` of the current draft, the setup clock playing the draft), the existing entry is reused and nothing new is logged. So a Build room never counts the same board twice, and a pattern pressed again and again costs nothing.
- **Entries settle when the round ends:** when the game finishes, or when the room is cleared. If it ended counted (a win, a draw, a resignation or a forfeit), each seat's final board's entry is marked `played`; if abandoned or never started, none is.
- At settling, the room works out each entry's key (`rankKey`), shape (`shapeOf`) and number-line bucket, and queues the entries in `Saved` as batches of at most 10, in the same storage write as the game. Queued entries hold the rank text, not the board, which keeps the stored value small.
- Boards are logged for every room, including rooms with no account in either seat: the index is anonymous. _(lead's proposal)_ With no database bound (a preview) nothing is queued, as with `keepRecord` (`saved.ts:105-109`).

#### Records and board batches do not wait for each other

_(lead's proposal)_ The flush loop (`room.ts:109-147`) writes game records and abandon notes first, then board batches, each with its own retry state in `Saved` (`retryAt`/`retries` for records as today; `boardRetryAt`/`boardRetries` for batches). A failing board batch never delays a record, and the reverse. The one alarm is set to the earliest of the turn, the record retry, the batch retry and the clean-up day (`saved.ts:88-93`).

Records keep today's rule: retried for as long as it takes. Board batches get a limit and a dead-letter path:

1. A batch is retried with the same back-off as records (10 seconds doubling to an hour).
2. After 12 failed tries (about four and a half hours), the room writes the batch as one row to `board_dead` (below) with `INSERT OR IGNORE`, and drops it from the queue once that write succeeds. Its boards are not in any total; the owner can replay `board_dead` later with a script.
3. If even that write keeps failing (the database is down), the room keeps trying hourly until the batch is 7 days old, then drops it and logs one error line (the batch id and its entry count) to Workers Logs.

`mayDelete` (`saved.ts:95-98`) waits for records and for batches, so a room lives at most about 8 days with a batch that cannot be written.

#### Computer games

The computer game runs in the browser, so its boards, jumbles and patterns are dealt there, with `crypto.getRandomValues`. _(lead's proposal)_ They are indexed with `dealt_in = 'browser'`:

- `useSoloRoom` keeps the same `boardLog` as a room (the same pure functions write it), for the player's seat and the computer's.
- The report gains `boardLogs: [entries for seat 0, entries for seat 1]`, each entry `{ rank, how, pattern }` in order, at most 31 for the player's seat and 1 for the computer's (the caps below). The rank is text. The report also gains `firstSeat`, `moves` and `engine` (see Replay).
- The server checks each log: ranks in range, `how` and `pattern` known, at most the caps, the last entry equal to the board that was played (`rankOf(boards[seat])`), and each pattern entry equal to `patternBoard(id, n)`. A report with a bad log is refused like any bad report. One without a log (an old tab) is accepted, and only its two played boards are indexed, as `'dealt'`.
- The game record and the board batch go in **the same `db.batch`**, with the batch id `'c:' + report id`, so a report is either fully kept or not at all, and a repeat changes nothing.
- `MAX_REPORT_BYTES` (`api.ts:21`) rises from 4,096 to 8,192: a full log is about 1.5 KB, moves about 400 bytes.

What this means, stated truthfully on the dashboard and in the privacy text: a computer game's boards are indexed only when the game is reported, which needs a ticket from the Passport (one is made for a new player, but none comes when the Passport cannot be reached or the account is banned), only for games that finish (a game called off is never reported), only up to 60 games an hour per account (a report over the limit is refused, with its boards), and only if the report arrives (it is sent once and not retried).

#### Data model (migration `Source/migrations/0002_boards.sql`)

The key is stored as **decimal text, zero-padded to a fixed width per size** (26 digits for 5 by 5), beside the size n. _(lead's proposal)_

- Unique and indexable: the primary key is `(n, rank)`.
- Sorts in true number order: within one width, SQLite's binary text order is number order, and the width depends only on n, the first key column.
- Readable: the D1 console, the export, the JSON reply and the article all show the same number with no conversion. JSON has no big integers, so the endpoint sends text anyway.
- The cost is 26 bytes against 11 for a big-endian BLOB, about 30 extra bytes per board with its index entry: nothing at this scale. A BLOB would sort just as well but is unreadable in the console and needs converting at every edge.

Where a board was dealt is in every table, so no figure mixes the two. _(lead's proposal)_

```sql
-- One row per different board ever seen. rank: decimal, zero-padded to the width of (n*n)! - 1.
CREATE TABLE boards (
  n INTEGER NOT NULL CHECK (n BETWEEN 4 AND 8),
  rank TEXT NOT NULL CHECK (rank NOT GLOB '*[^0-9]*' AND length(rank) =
    CASE n WHEN 4 THEN 14 WHEN 5 THEN 26 WHEN 6 THEN 42 WHEN 7 THEN 63 ELSE 90 END),
  shape TEXT NOT NULL,                -- the smallest rank among its 32 rearrangements, same width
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
CREATE TABLE board_flushes (id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;

-- Batches that could not be written after 12 tries; body is the batch as JSON.
CREATE TABLE board_dead (id TEXT PRIMARY KEY, at INTEGER NOT NULL, tries INTEGER NOT NULL, error TEXT, body TEXT NOT NULL) WITHOUT ROWID;

-- Which generation of data this is. The reset adds 1; a room remembers the value it was made under.
CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO meta (key, value) VALUES ('epoch', 1);
```

`deals` has no index beyond its key, on purpose: every index is another row written per board. "Distinct" and "shapes" are per place: a board first dealt by the server and later reported by a browser adds 1 to the browser's distinct count, because the browser had not produced it before.

#### Writing a batch once (`Source/worker/boards-db.ts`)

All statements go in one `db.batch`, which D1 runs as one transaction. Every statement that adds to a total is guarded by `NOT EXISTS (SELECT 1 FROM board_flushes WHERE id = ?)`, and by the epoch (below); the batch id is inserted last. A retry after a lost reply finds the id and changes nothing; a failure rolls everything back. Per entry, in order:

1. Add 1 to that place's `shapes` if no row of this `(n, shape)` has a non-zero count for that place (at most 32 rows read, through `boards_shape`).
2. Add 1 to that place's `distinct` if this `(n, rank)` has no row, or a zero count for that place.
3. Insert the board, or add 1 to its count for that place (`INSERT ... SELECT ... WHERE ... ON CONFLICT(n, rank) DO UPDATE`).
4. `INSERT OR IGNORE` the deal.

Then, once per batch, add the batch's totals to `seen`, `played`, each `how:`, `pattern:` and `line:` count that changed, `INSERT OR IGNORE` the first board for the size and place, and insert the batch id.

**The epoch guard.** Each room stores the `meta` epoch it was made under (the Worker reads it when it makes the room and passes it to `create`; a room saved before this reads as 1). Every statement a room writes, for a record, an abandon note or a batch, carries `AND (SELECT value FROM meta WHERE key = 'epoch') = ?`. After a reset adds 1 to the epoch, a room made before it still plays, and its writes succeed but change nothing, so they are not retried. This keeps games from before the reset out of the new numbers, with no date anywhere. _(lead's proposal)_

Tests (`boards-db.d1.test.ts`, against the local D1 like `records-db.d1.test.ts`): a batch written twice counts once; a board seen twice has a count of 2 and `distinct` 1; two boards of one shape give `shapes` 1; Typewriter, Countdown and Rainfall are one shape; server and browser totals never mix; a failed batch leaves nothing; a batch under an old epoch changes nothing and does not fail.

#### Replay additions (same migration)

Today a recorded game is **not** enough to replay it exactly. Missing:

| Missing                                             | Why it matters                                                                                                                     | Today                                                                                                                                                                                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who started                                         | Turns strictly alternate (`game.ts:330-340`, a clock call too), so who started gives who made every call.                          | `game.firstTurn` exists but is not recorded.                                                                                                                                                            |
| Which calls the clock made                          | A clock call is random, not a choice; it must not be learnt from.                                                                  | Not kept anywhere, not even in the game.                                                                                                                                                                |
| How long each turn ran                              | Thinking time, and whether a player plays faster when winning.                                                                     | Not kept. `turnStartedAt` is not it: after a pause it is set to `deadline - turnMs` with at least 5 seconds left (`game.ts:363-366`), so it can be off by up to 5 seconds, and the alarm can fire late. |
| Pauses                                              | A paused turn's time means something else.                                                                                         | Not recorded.                                                                                                                                                                                           |
| The settings: who starts, turn length               | Play changes with the clock.                                                                                                       | `starts` and `turnSeconds` not recorded; `fill` is.                                                                                                                                                     |
| How each board was made, and the boards tried first | Patterns are predictable; what a player passes over shows preference. The anonymous `deals` table cannot be joined back to a game. | Only the room's `fill`.                                                                                                                                                                                 |
| Which computer played, and where boards were dealt  | To compare engines later.                                                                                                          | One computer player (`Source/shared/computer.ts`), with no name. Computer-game boards are dealt in the browser.                                                                                         |
| The rules version                                   | Rules may change.                                                                                                                  | Not recorded.                                                                                                                                                                                           |

The smallest addition, with no extra rows written (only wider ones):

```sql
ALTER TABLE games ADD COLUMN rules INTEGER;          -- RULES_VERSION in shared/game.ts, 1 from this merge
ALTER TABLE games ADD COLUMN starts TEXT CHECK (starts IN ('creator', 'opponent', 'random'));
ALTER TABLE games ADD COLUMN turn_seconds INTEGER CHECK (turn_seconds IN (0, 30, 60));
ALTER TABLE games ADD COLUMN first_seat INTEGER CHECK (first_seat IN (0, 1));
ALTER TABLE games ADD COLUMN moves TEXT;             -- JSON, one entry per call, in the order of `called`:
                                                     -- [seat, ran_ms, flags]; flags 1: the clock called it;
                                                     -- 2: the turn was paused at least once
ALTER TABLE games ADD COLUMN engine TEXT;            -- computer games: which computer player, 'greedy-1' today
ALTER TABLE games ADD COLUMN dealt_in TEXT CHECK (dealt_in IN ('server', 'browser'));
ALTER TABLE game_players ADD COLUMN board_how TEXT CHECK (board_how IN ('dealt', 'jumbled', 'pattern', 'edited', 'placed'));
ALTER TABLE game_players ADD COLUMN board_pattern TEXT;
ALTER TABLE game_players ADD COLUMN board_path TEXT; -- JSON: every board this seat went through this round, in order,
                                                     -- as [rank, how, pattern]; the last is the board played.
                                                     -- At most 31 entries (the caps below), about 1.5 KB.
ALTER TABLE game_players ADD COLUMN edited INTEGER;  -- cells that differ from the last board the server gave this seat
```

**`ran_ms`, defined.** The milliseconds the turn's clock was actually running before the call, by the room's clock, not counting pauses. The game keeps two new fields: `turnRunFrom` (when the turn began or last resumed) and `turnRanMs` (time run before the last pause). `pause` adds `now - turnRunFrom` to `turnRanMs`; resuming sets `turnRunFrom = now`; a call records `turnRanMs + (now - turnRunFrom)`. This is real elapsed time, not derived from `turnStartedAt`, which stays as it is for the screen. For a clock call it is when the alarm actually ran, so it can be a little more than the turn's length; flag 1 says so, and the research should read a clock call's time as "the clock ran out". With no limit (`turnSeconds` 0) it is the time until the call.

`record.ts` copies `firstTurn`, `starts`, `turnSeconds`, `moves`, and each seat's provenance and path from the round's `boardLog`. The computer report carries the same (see Computer games), and `computer-report.ts` checks that `moves` matches `called` in length and alternates from `firstSeat`, and that times are not negative. A report without them is still accepted, with the new columns NULL.

Only counted games are recorded: an abandoned game's moves are lost for replay (see Abandoned games). Games with no account in either seat still leave no record. _(lead's proposal: keep today's rule)_ Nothing here changes what a history page shows.

#### The anonymised export (after launch)

A script run by the owner, `Source/tools/export.mjs`, not a public route. It runs `npx wrangler d1 execute bingo --remote --json` with read-only `SELECT`s, paged by `finished_at`, and writes JSON Lines to a file the owner names:

- One line per game: n, mode, rules, starts, turn_seconds, first_seat, both boards (as lists and ranks), each seat's provenance and path, called, moves, reason, winner seat, engine, dealt_in, and the finish date (day only). A running line number replaces the game id.
- No account id, name, handle or opponent id. Each player gets a pseudonym instead: a made-up id that is the same for that player throughout one export, made fresh for each export so two exports cannot be joined by it. _(lead's decision on the owner's behalf, to be confirmed)_
- A second file with the `deals` rows (already anonymous), `at` reduced to the day.

#### A self-play simulator, later

Nothing in the rules blocks one. `Source/shared/game.ts`, `rules.ts` and `computer.ts` take time and randomness as arguments and touch no network or storage; `useSoloRoom.ts` already plays a whole game with them. Two small things: the shared files import without file extensions (`'./rules'`), so plain `node` cannot load them; a simulator runs through vitest or a bundler (both installed). And `computerPick` sees only its own board, which is a choice of that engine, not a limit of the rules.

### The board builder

#### The room's setting

**The setting stays, with the same stored values.** _(lead's proposal)_ The room's creator still chooses for both players:

- **Quick** (`'random'`, today's "Shuffled for you"): boards dealt, play starts the moment both are seated. No builder. Suits a fast game and the lobby's planned quick match (accounts spec `:90`).
- **Build** (`'manual'`, today's "Each player places their own numbers"): each player gets the builder, starting from a dealt board.

Why not per player: play starts only when both boards are in, so if either player builds, both wait anyway. Why keep the stored values: rooms saved before the merge, the `games.fill` CHECK and the lobby plan keep working with no data change. A game with a friend defaults to Quick; Build is one tap away in the settings. _(lead's decision on the owner's behalf, to be confirmed)_

The computer game always opens with the builder (no one is waiting, so no clock), with a "Play" button. _(owner: the builder is in the computer game too)_

#### What the player can do

The builder replaces `PlaceBoard.tsx`. The player always holds a complete board, so "Use this board" always works.

| Tool                                                                                                         | Where it runs                                     | Recorded as                             |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- | --------------------------------------- |
| **Jumble**: a new board is dealt                                                                             | the server (rooms) or the browser (computer game) | `jumbled`                               |
| **Pattern**: pick one of the nine; it is made where the game runs                                            | as above                                          | `pattern`, with its id                  |
| **Swap**: tap one cell, then another, and they change places                                                 | browser only, no message                          | `edited`, with the base it started from |
| **Start empty**: clear and place 1, 2, 3 by tapping, then "fill the rest at random" if wanted (today's tool) | browser only                                      | `placed`                                |
| **Use this board**                                                                                           | sends `place`                                     |                                         |

In a room the server decides the label, not the browser. It keeps each seat's last board it gave (`draft`). When `place` arrives: equal to the draft, the draft's entry is reused (it is already logged); equal to another board logged for that seat this round, that entry is reused; otherwise it is logged as `edited`, with `edited` = the number of cells that differ from the draft and the base's pattern kept, or as `placed` if the browser says it started empty. The browser can only make a label less special, never claim a deal or a pattern it did not get. Every board still passes `isValidBoard` (`game.ts:314`).

#### States and messages

Per seat, in a Build room: `building` (has a draft, no board) then `ready` (board set, as today). The game's phases do not change.

New client messages (`Source/shared/messages.ts`):

```ts
| { type: 'jumble' }
| { type: 'pattern'; id: string }
// 'place' gains an optional field: { type: 'place'; board: Board; from?: 'empty' }
```

`RoomState` gains, for the player's own seat only: `draft: { board: Board; how: BoardHow; pattern: string | null } | null` and `jumblesLeft: number`. The other player never sees a draft.

Rules, in `game.ts` (pure, tested like the rest):

- `join` in a Build room deals the seat a draft and logs it. `rematch` does the same for both seats.
- `jumble(game, seat, now, random)`: only in `waiting` or `placing`, only while the seat has no board, and within the caps below. It replaces the draft and logs it.
- `pattern(game, seat, id, now)`: same conditions, an id for which `patternBoard(id, n)` is not null. A pattern already logged for the seat this round is reused, not logged again.
- **A setup clock.** Once both seats are taken, a Build room gives 60 seconds _(lead's proposal)_ to press "Use this board", using the existing deadline and alarm. When it runs out, a seat that has not placed plays its current draft, reusing its log entry, and the game starts; nobody is charged an abandon. With no turn limit (`turnSeconds` 0) there is no setup clock, as there is no turn clock. This also ends today's unlimited wait in a manual room. `turnTimedOut` gains this case; the 15-second first-move clock starts when play starts, as today.
- The draft is part of the saved game, so a reconnect or refresh shows it. Swaps not yet sent are kept in the browser's session storage for that room.
- A room saved before this merge, waiting in `placing` with a seat that has no draft, shows that seat the builder in "start empty" mode, and has no setup clock (its deadline is null). Nothing breaks.

The builder shows the board's number as the player works ("Board no. 9,842,... of 15,511,210,043,330,985,984,000,000"), computed in the browser with `rankOf`.

#### Caps that bound the writes

_(lead's proposal)_

| Cap                                                           | Value                                                             | Refused with                                                                                     |
| ------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Jumbles per seat per round                                    | 20                                                                | "No jumbles left. Swap cells or pick a pattern."                                                 |
| Patterns per seat per round                                   | 9 logged at most (each pattern logged once)                       | nothing: a repeat is allowed and costs nothing                                                   |
| Boards logged per seat per round                              | at most 31 (1 dealt + 20 jumbles + 9 patterns + 1 final edit)     | follows from the two above                                                                       |
| Boards logged per room, across all rounds                     | 300                                                               | jumble, pattern and rematch are refused: "This game has dealt all its boards. Start a new game." |
| Rematch while the database is behind                          | refused while 5 or more records or 200 or more board entries wait | "The last games are still being saved. Try again in a moment."                                   |
| Rooms made per network address                                | 30 a minute (new; none today)                                     | 429 from `POST /api/rooms`                                                                       |
| Jumble, pattern and rematch per network address, across rooms | 60 a minute (new)                                                 | an `error` message                                                                               |

The per-room caps are what bound the cost; the per-address numbers only stop floods, and were raised from 5 rooms and 20 actions a minute because several people can share one address (a classroom, a household, a mobile network). The worst-case figures under "The numbers" were worked out with 5 and 20, so an address flat out is up to 6 times (rooms) and 3 times (actions) higher; it still fits the per-room bounds.

The two limits per address use Cloudflare's Workers rate limiting binding (`ratelimits` in `wrangler.jsonc`), which keeps its counts outside our storage and costs no writes. The room reads the address from the socket's upgrade request (`CF-Connecting-IP`) and keeps it only in the socket's note, never in storage or D1. The binding's counts are kept per Cloudflare location and are approximate, so the figures below are approximate ceilings, not exact ones.

### The dashboard

#### The address

`/boards`, and `/boards/RANK` for one board (RANK in decimal, with or without leading zeros), so the article can link straight to a board. _(lead's proposal)_ `screenFor` in `Source/src/screens.ts` adds `{ kind: 'boards'; rank: string | null }`. It does not clash: room codes live only under `/r/`, profiles under `/u/`, and `/me` and `/solo` are exact. The page is served by the single-page fallback (`wrangler.jsonc` `not_found_handling`), so the Worker needs no change for it. The header and footer link to it, and it links to the codeoni.com project page like the other pages.

#### The endpoint

`GET /api/boards?n=5`, and `GET /api/boards?n=5&rank=DIGITS` for a lookup. Read-only, no ticket, same-origin check as every `/api/` route, answered in `api.ts`.

- The summary reads `board_counts` and `board_firsts` for n: about 250 small rows by primary key, never a scan. It is kept in the Worker's cache (`caches.default`, keyed by a fixed internal URL) for 60 seconds, so many viewers cost one read a minute, and sent with `Cache-Control: public, max-age=60`.
- A lookup reads one row of `boards` by key and the rows of its shape through `boards_shape` (at most 32). Not cached.
- Big numbers are sent as decimal strings.

```ts
interface PlaceTotals {
  seen: number;
  distinct: number;
  shapes: number;
  played: number;
  how: Record<BoardHow, number>;
  patterns: Record<string, number>;
  line: number[]; // 100 buckets from 0 to possible - 1, chance-made boards only
  first: { rank: string; at: number } | null;
}
interface BoardsReply {
  n: number;
  possible: string; // boardCount(n)
  server: PlaceTotals;
  browser: PlaceTotals;
  lookup?: {
    rank: string;
    serverTimes: number;
    browserTimes: number;
    firstDay: string | null;
    shapeSeen: number;
  };
}
```

#### What the page shows

Every figure comes from these totals. Every rounded figure says "about". The headline figures are the server's; browser figures are shown apart, under "From games against the computer".

1. **The count.** "Boards dealt by this server: X. Different boards: Y. Boards there could be: 15,511,210,043,330,985,984,000,000."
2. **The share seen**, written out with all its zeros: Y / 25! as a percentage, all the zeros after the point, then three significant digits, marked "about". With 1,000 boards it reads about 0.00000000000000000000645 %.
3. **At this rate.** Shown once there is a full day of data. Rate = the server's different boards per day since its first board. Two honest figures:
   - "If no board ever came up twice": (25! - Y) / rate days, in years.
   - "Dealing at random, as the game does": seeing every board by chance takes about 25! × ln(25!) ≈ 58 × 25! deals (the coupon collector's problem), so about 58 times longer.
     Each is set against the age of the universe (about 13.8 billion years) and the time the Sun has left (about 5 billion years). At 1,000 boards a day, the first is about 42 billion billion years.
4. **The number line** from 0 to 25!-1, 100 buckets, the server's boards made by chance (dealt and jumbled). They should spread evenly; the patterns, which sit at the ends and in clumps, are listed apart.
5. **Your board.** "Your last board was no. X of 15,511,210,043,330,985,984,000,000." The browser keeps the last board it played under `bingo-last-board` and works out the number itself; nothing is sent.
6. **Look up.** Type a number to see its board (drawn by `boardAt` in the browser), whether it has been seen, and the day it was first seen. _(lead's decision on the owner's behalf, to be confirmed)_ Or make a board with the builder's tools to see its number.
7. **Repeats.** Exact repeats (seen minus different) and repeats once turned or mirrored (different minus shapes), with the honest note that random boards should never repeat: an even chance of one random repeat needs about 4.6 million million random boards (the birthday problem). Repeats come from patterns.
8. **Most-used patterns**, with the note that Typewriter, Countdown and Rainfall are one shape.
9. **The first board** since the reset: its number, its date, the board drawn.
10. **From games against the computer:** the same totals for browser-dealt boards, with one line on what is and is not reported (needs a ticket, finished games only, 60 an hour).

Before the first board, the page says "No boards yet" and hides the rate, the line and the first board.

## The numbers

Estimates from D1's rule that each row and each index entry changed counts as a row written. The builder measures them with the `meta.rows_written` of a real batch and corrects this section.

**A recorded game between two people, today:** `games` row plus its index (2), two `game_players` rows with three indexes each (8), up to two `players` rows with the handle index (4): **about 14 rows**. (The accounts spec says about 10, `:242`.) The replay columns add no rows.

**An abandoned game, from now:** no record; an abandon row and its index entry (2), when the charged seat has an account.

**One board:** a new board is about 3.5 rows (a `deals` row, a `boards` row and its shape index entry, and a share of the batch's totals); a repeat about 2.

**A Quick game with an account, two new boards:** 14 + about 14 for its board batch (two boards and the batch's totals and id) = **about 28 rows**. With no account: the 14 board rows only, where today it writes none.

**A Build round at the caps:** 2 seats × 31 boards × 3.5 + 14 = **about 230 rows**.

**The worst a room can cost:** at most 300 logged boards (about 1,050 rows) and, since every round logs at least 2 boards, at most 150 game records (about 2,100 rows): **about 3,200 rows per room**.

**The worst one network address can cost in an hour**, with the first limits tried (5 rooms a minute; 20 jumbles, patterns or rematches a minute across rooms; the limits are now 30 and 60, see the Caps table):

- 300 rooms an hour, both seats joined: 600 dealt boards, about 2,100 rows, and up to 300 abandons, about 600 rows.
- 1,200 actions an hour. The dearest use is rematching after a counted game: two rematch requests start a round with two new boards and, if an account plays, a record: about 21 rows per 2 actions, about 12,600 rows.
- In all **about 15,300 rows an hour**, about 370,000 a day, about 11 million a month from one address running flat out all month.

**What that costs.** On the free plan's 100,000 a day, one such address would use the day's writes in about 6 to 7 hours, after which writes fail until midnight UTC (nothing stored is lost). On the paid plan, 50 million rows written a month are included and each further million costs $1.00, so one address flat out all month fits in the included amount, and each further such address costs about $11 a month. These are ceilings for a determined script, not expected use. Computer reports add, per account, at most 60 an hour × (33 boards × 3.5 + 14) ≈ 7,800 rows an hour, bounded by the Passport's own ticket limits.

**Ordinary use** against 100,000 rows a day: about 3,500 Quick games, or about 430 Build rounds at the caps.

**Storage per board:** a `deals` row about 90 bytes, a `boards` row about 90 bytes and its shape index entry about 60: **about 250 bytes for a new board**, 100 for a repeat. A million boards is about 250 MB. The free plan's 500 MB per database would bite at about 2 million boards; the paid plan's 10 GB at about 40 million, which at 10,000 boards a day is about 11 years. The `abandons` table stays small: 30 days of rows, about 60 bytes each.

**The room's stored value.** The room keeps everything under one key (`room.ts:92`). The published limit for a stored value is 128 KiB for the key-value storage API (the SQLite-backed storage this game uses allows more; the design keeps to the smaller figure). The largest value during a long D1 outage, with the caps above:

| Part                                                                                                                                             | Most | Size                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ------------------------------------- |
| The game, including the unsettled log (2 seats × 31 entries with boards)                                                                         |      | about 12 KB                           |
| Waiting records and abandon notes (the rematch refusal stops at 5, plus the round that just ended), each record with `moves` and two board paths | 6    | about 24 KB                           |
| Waiting board entries, as rank text (the room cap stops at 300)                                                                                  | 300  | about 21 KB                           |
| In all                                                                                                                                           |      | **about 57 KB**, under half the limit |

A test builds this largest `Saved` and checks its serialised size stays under 100 KB.

**Reads:** the dashboard reads about 250 rows a minute at most while anyone looks, a lookup about 33, an abandon count a handful. Nothing scans a table.

## Release: live as it merges

Every merge to `main` goes live at once through Workers Builds (`README.md:98`). _(owner: "Live as it merges")_ So each merge below leaves the live game working on its own, and a migration is applied to the live database with `npx wrangler d1 migrations apply bingo --remote` before the merge that needs it. Every migration only adds tables and columns, so the code already live keeps working with it applied. Previews have no database and no vars, so each merge is checked with `wrangler dev` and the local database first, then on the live site right after it merges.

| #            | Merge                                                                                                                                                                                                                                                                                                                     | Migration first     | What changes for a player                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1            | Rank, shape and pattern modules, with tests (`shared/` only). **Built** (#24, #25).                                                                                                                                                                                                                                       | none                | Nothing.                                                                                                                    |
| 2            | Crypto randomness for the room's boards and clock calls                                                                                                                                                                                                                                                                   | none                | Nothing visible.                                                                                                            |
| 3            | Recording: the board log, board batches with their own retry and dead letter, the epoch, the replay fields (`moves` with `ran_ms`, `first_seat`, settings, board paths), the per-address limits on rooms. README and `docs/` privacy text in the same merge; the Passport's privacy page merged the same day in its repo. | `0002_boards.sql`   | Nothing visible, except a refused room after 30 in a minute from one address. Boards start being counted.                   |
| 4            | Abandoned games: no record, the charge rule, the `abandons` table, the daily clean-up, merge and forget, the count in `/api/me`, My games and (if the owner agrees) profiles; the "Abandoned" filter goes; the result screen says who it counts for                                                                       | `0003_abandons.sql` | Abandoned games leave My games for new games; a player who stops responding sees "Games you abandoned in the last 30 days". |
| 5            | `/api/boards` and `/boards` with items 1 to 6 and 9                                                                                                                                                                                                                                                                       | none                | A new page, linked from the header.                                                                                         |
| 6            | The builder in rooms: `jumble`, `pattern`, server labels, setup clock, caps, the builder screen, Quick and Build labels on the front page                                                                                                                                                                                 | none                | Build rooms get the builder and a 60-second setup clock. Quick rooms are unchanged.                                         |
| 7            | The builder in the computer game, its log in the report, browser boards indexed in the same batch as the record, report size 8,192                                                                                                                                                                                        | none                | The computer game opens with the builder.                                                                                   |
| 8            | Dashboard items 7, 8 and 10; `bingo-last-board`                                                                                                                                                                                                                                                                           | none                | The rest of the dashboard.                                                                                                  |
| After launch | The export script                                                                                                                                                                                                                                                                                                         | none                | Nothing.                                                                                                                    |

Planned days: merge 1 is done; merge 2 by 23 December, 3 and 4 by 25, 5 by 26, 6 by 28, 7 and 8 by 29, then the launch checks.

**Fallback cut order.** The plan is all of it. _(owner: "Everything")_ If a piece is not working well by 29 December, hold it back rather than ship it broken, in this order, smallest loss first:

1. The export script (already after launch).
2. Dashboard items 7, 8 and 10 (the totals behind them are still counted, so they can be shown later with true history).
3. Abracadabra and Gallop (keep the seven simple patterns).
4. The builder in the computer game (merge 7): computer games then keep today's dealt boards, still indexed as browser boards.
5. Swap editing (keep jumble and patterns).

Never held back: the replay data, the abandon rule, write-once batches, the epoch, server-side labels, the setup clock, the caps, and the dashboard's empty state.

## Launch and reset

### What the owner decided

There is no fixed moment for the reset. "I will tell you when to do that. At that point, we will create a blog post to contain all the stats collected and then reset." _(owner)_ Accounts are reset too: "Players, accounts, visitors, game counts, etc." _(owner)_ So the reset is a runbook the owner starts by hand. Counting afterwards starts from empty tables, not from a date.

### What Bingo keeps, and what happens to it

| Where                                                                               | What it holds                                                                                                                                                                                               | At the reset                                                                                                                                      |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1 `games`                                                                          | every recorded game                                                                                                                                                                                         | emptied                                                                                                                                           |
| D1 `game_players`                                                                   | each seat: account id, kind, name, board, path, outcome                                                                                                                                                     | emptied                                                                                                                                           |
| D1 `players`                                                                        | each account's name and username as last seen (a mirror of the Passport)                                                                                                                                    | emptied                                                                                                                                           |
| D1 `merged`                                                                         | signposts from old guest ids to the account they became, or to a `gone-` id                                                                                                                                 | emptied (the accounts they point at are reset too)                                                                                                |
| D1 `abandons`                                                                       | the last 30 days of abandons per account                                                                                                                                                                    | emptied                                                                                                                                           |
| D1 `boards`, `deals`, `board_counts`, `board_firsts`, `board_flushes`, `board_dead` | the index                                                                                                                                                                                                   | emptied                                                                                                                                           |
| D1 `meta`                                                                           | the epoch                                                                                                                                                                                                   | 1 is added, first                                                                                                                                 |
| D1 `d1_migrations`                                                                  | which migrations ran                                                                                                                                                                                        | kept                                                                                                                                              |
| Room storage (Durable Objects)                                                      | each open room's game and queues                                                                                                                                                                            | left alone: rooms made before the reset carry the old epoch, so their writes change nothing; each room deletes itself a day after its last change |
| Rate limits                                                                         | computer reports: counted from `game_players` (`api.ts:106-114`), so emptied with it; nudges and reactions: in socket notes; the new per-address limits: in the rate limiting binding, gone within a minute | nothing to do                                                                                                                                     |
| The public totals on codeoni.com (`tool:bingo:visits`, `tool:bingo:games`)          | kept by the main site                                                                                                                                                                                       | the main site's runbook                                                                                                                           |

What the index needs before the reset: merges 3 and 4 live with their migrations, so that the epoch exists and every room carries it, and no seed rows in `board_counts` or `board_firsts` (every total is made by its first increment). Then counting starts at zero by itself, and "the first board ever dealt" is the first one after the reset.

### Before the reset: the numbers for the blog post

All read-only, run from the repository root with `npx wrangler d1 execute bingo --remote --json --command "..."`, each answer saved to one file kept outside the repo. Tables are read whole once here; that is fine for a one-off.

| Number                                                      | Query                                                                                                                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Games by type and how they ended                            | `SELECT mode, reason, COUNT(*) AS games FROM games GROUP BY mode, reason`                                                                         |
| First and last recorded game                                | `SELECT MIN(finished_at), MAX(finished_at) FROM games`                                                                                            |
| Players seen, guests and full accounts                      | `SELECT kind, COUNT(*) FROM players GROUP BY kind`                                                                                                |
| Players who finished at least one counted game              | `SELECT COUNT(DISTINCT account_id) FROM game_players WHERE account_id IS NOT NULL AND account_id NOT LIKE 'gone-%' AND outcome <> 'abandoned'`    |
| Calls in a won game: shortest, average, longest             | `SELECT MIN(calls), AVG(calls), MAX(calls) FROM games WHERE reason = 'win'`                                                                       |
| Boards shuffled or placed by hand                           | `SELECT fill, COUNT(*) FROM games WHERE reason <> 'abandoned' GROUP BY fill`                                                                      |
| Wins for whoever moved first (games recorded since merge 3) | `SELECT SUM(winner_seat = first_seat), SUM(winner_seat <> first_seat), COUNT(*) FROM games WHERE reason = 'win' AND first_seat IS NOT NULL`       |
| Wins by how the board was made                              | `SELECT board_how, board_pattern, COUNT(*), SUM(outcome = 'win') FROM game_players WHERE board_how IS NOT NULL GROUP BY board_how, board_pattern` |
| Abandons in the last 30 days, and players charged           | `SELECT COUNT(*), COUNT(DISTINCT account_id) FROM abandons`                                                                                       |
| Every index total                                           | `SELECT n, dealt_in, name, value FROM board_counts ORDER BY n, dealt_in, name`                                                                    |
| The first boards                                            | `SELECT * FROM board_firsts`                                                                                                                      |
| The most-seen boards                                        | `SELECT rank, server_times, browser_times FROM boards ORDER BY server_times + browser_times DESC LIMIT 10`                                        |
| Batches never written                                       | `SELECT COUNT(*) FROM board_dead`                                                                                                                 |
| The dashboard as it stood                                   | save the reply of `GET https://bingo.codeoni.com/api/boards?n=5`                                                                                  |

The main site's visit and tool counts and the Passport's account numbers come from their own runbooks.

### The runbook for Bingo

Run when the owner says, after the Passport's reset has started.

1. **Capture** the numbers above.
2. **Back up:** `npx wrangler d1 export bingo --remote --output=bingo-before-reset.sql`. Keep the file outside the repo (it holds names and account ids). Check that it is not empty and holds `INSERT INTO "games"` lines.
3. **The Passport resets first** (its runbook). Its tickets live about 10 minutes, so wait **15 minutes** after its accounts are emptied: then no valid ticket names an account from before.
4. **Count** what is there: `npx wrangler d1 execute bingo --remote --command "SELECT (SELECT COUNT(*) FROM games), (SELECT COUNT(*) FROM game_players), (SELECT COUNT(*) FROM players), (SELECT COUNT(*) FROM merged), (SELECT COUNT(*) FROM abandons), (SELECT COUNT(*) FROM boards), (SELECT COUNT(*) FROM deals), (SELECT value FROM meta WHERE key = 'epoch')"`.
5. **Empty**, with a one-off file kept in the repo as `Source/tools/reset.sql` (an operation, not a migration: a migration would also run on every local copy and test database). The epoch goes first, so a room writing while the deletes run changes nothing:
   ```sql
   UPDATE meta SET value = value + 1 WHERE key = 'epoch';
   DELETE FROM game_players;
   DELETE FROM games;
   DELETE FROM players;
   DELETE FROM merged;
   DELETE FROM abandons;
   DELETE FROM deals;
   DELETE FROM boards;
   DELETE FROM board_counts;
   DELETE FROM board_firsts;
   DELETE FROM board_flushes;
   DELETE FROM board_dead;
   ```
   `npx wrangler d1 execute bingo --remote --file=Source/tools/reset.sql`. Running it twice only adds 1 to the epoch again, which is harmless.
6. **Check:** the count in step 4 shows every table at 0 and the epoch one higher. `/boards` says "No boards yet". `/me` shows a new guest with no games and no abandons.
7. **Play** one game in a new room: it is in `/me`, and the dashboard counts its 2 boards and names the first one.

Rooms open at the reset keep playing; their games are not recorded (their epoch is old) and they clean themselves up a day later. A player in such a game loses it from their history, which is what a reset means.

### What survives outside the server

| Where                                               | What                                   | Does the app cope?                                                                                                                                        |
| --------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser `bingo-name`                                | the typed name                         | Yes, it is only a default.                                                                                                                                |
| Browser `bingo-secret`                              | the seat secret                        | Yes. It seats the player in new rooms as before.                                                                                                          |
| Browser `bingo-games`                               | up to 5 room codes in progress         | Yes. A gone room answers 404 and is forgotten (`Source/src/GamesInProgress.tsx:44`); one still open shows until it finishes.                              |
| Browser `bingo-look`, `bingo-sound`, mute (session) | preferences                            | Yes.                                                                                                                                                      |
| Browser `bingo-last-board`                          | the last board played                  | Yes; its number is still true.                                                                                                                            |
| Tickets                                             | in memory only, about 10 minutes       | Yes, given the 15-minute wait in step 3.                                                                                                                  |
| The Passport's session cookie                       | a session the Passport no longer knows | The Passport must treat an unknown session as no session and make a new guest when a game asks (its runbook). Bingo then sees a new player with no games. |

### Outside this repo (confirm with the owner)

Not designed here; listed so nothing is forgotten.

- **Passport** (confirm with the owner): accounts, identities, passkeys, sessions, login tokens, passkey challenges, held usernames, rate-limit counts, friend requests, friends and blocks if built, and any queued notices to games. An unknown session must read as none. Its privacy page text (below), and its account page's Bingo tab showing the abandon count.
- **The main site** (confirm with the owner): the visit counter, per-page and per-tool counts including `tool:bingo:*` and `tool:dink:*`, blog post views and reactions, its guest accounts, and the Bingo project page's numbers; the blog post of the numbers before the reset.
- **Cloudflare's own analytics** (confirm with the owner): they cannot be reset; they are not shown to the public.

### Launch readiness (on the live site, after merge 8)

- [ ] Two real devices (a phone and a computer, different networks) play a full Quick game; both see the result and both boards.
- [ ] Two real devices play a Build game: jumble, a pattern, swaps, "Use this board"; the setup clock runs out once on purpose and the draft is played; the index counts each board once.
- [ ] Reconnect: refresh mid-build and mid-game, and turn a phone's network off and on; the seat, the draft and the game come back.
- [ ] Abandon: one device lets its first move run out; that player's abandon count goes up by 1, the other's does not, and neither has a new game in My games.
- [ ] A computer game with the builder, signed in: it is recorded, and its boards reach the index under "browser" only.
- [ ] `/boards` on an empty local database: "No boards yet", nothing that says NaN or 0 years.
- [ ] `/boards` on the live site after one game: the counts went up by 2, the number line has marks, a lookup of one board says seen once.
- [ ] `/boards/0` shows Typewriter; `/boards/15511210043330985983999999` shows Countdown; a number out of range is refused kindly.
- [ ] Every page at phone size (375 pixels wide) in each theme, light and dark.
- [ ] D1 `rows_written` for one game is close to the estimates above.
- [ ] A finished game's record has `first_seat`, `moves` and board paths filled.
- [ ] `board_dead` is empty.
- [ ] The reset runbook rehearsed on the local database, ending with step 7.

## Privacy text that must change

Merged with merges 3 and 4. The public index never links a board to an account. Game records gain the replay details; abandoned games leave none.

**Passport privacy page** (codeoni-passport repo, `Source/worker/pages.ts:251`, and its snapshot test):

> "Games keep a record of each game played with an account: when it was played, the type of game, how it ended, the numbers called, both boards, and the name you played under."

becomes, in substance: "Games keep a record of each finished game played with an account: when it was played, the type of game and its settings, how it ended, the numbers called, who called each and how long each turn took, both boards, the boards each player tried before settling, and the name you played under. A game abandoned before it ends is not recorded; the player who stopped responding has it counted, for 30 days, as an abandoned game." And a new paragraph: "Bingo also keeps a public, anonymous index of the boards it deals or accepts: the board's number, when, and how it was made. It is not linked to any account, name or game. It counts boards from games against another person whether or not anyone in the game has an account. Boards from a game against the computer are counted only when that game is recorded."

**Bingo README, "What it keeps"** (`README.md:128`): the same additions to the record; "A game left half-played is kept as 'not finished'" replaced by the abandon rule and the 30-day count, and who can see it; a new paragraph on the index as above, public at `/boards`; and "A game with no account in either seat is not kept" changed to say that no game record is kept but its boards are counted in the index. Add `bingo-last-board` to what stays in the browser (`README.md:134`). Mention that the network address is used only for the per-minute limits and is not stored.

**`docs/design.md`**: "History and stats" (`:30`) and the rules for the clock and giving up (`:32-46`) gain the abandon rule; a line on the index. `docs/architecture.md` gains the board log, the batches and their dead letter, the epoch, abandon notes, the daily clean-up, and `/api/boards`.

The export of a player's own data (`Source/worker/accounts-db.ts`, `exportGames`) adds the new fields for the player's own seat and their abandons; for the opponent, only the board, as today. _(lead's proposal)_

## What the article will need from the build

- `/boards/RANK` links that draw any board, and the lookup both ways.
- The known vectors: Typewriter = 0, Countdown = 25!-1, and the other patterns' ranks from the table.
- A worked example of ranking one board step by step (the rank test can print one).
- The real totals on the day of writing from `/api/boards`, server and browser apart.
- The symmetry facts: 32 rearrangements on 5 by 5, the formula 2^(k+2) × k!, the brute-force check, 25!/32 shapes, and that Typewriter, Countdown and Rainfall are one shape.
- The randomness facts: Fisher-Yates is uniform; the server's source is crypto from merge 2, and why `Math.random` was not good enough to claim every board reachable.
- The birthday and coupon-collector numbers: about 4.6 million million boards for an even chance of one random repeat; about 58 × 25! deals to see every board by chance.
- How famous patterns fare, once there is data (from the export).

## What is left to the builder

- File names beyond those given, and how the room's queue code is shared between records, abandon notes and board batches.
- The exact JSON of `moves` and `board_path` if a clearer shape is found, as long as it holds the same facts with no extra rows.
- The builder's layout, wording and animation, in the existing look; how the patterns are shown.
- The dashboard's layout, the number line's drawing, and the wording of the joke lines, as long as every number is true.
- The cache time, if not 60 seconds; the hour of the daily clean-up.
- The crypto `Random` helper's exact form.
- Correcting The numbers after measuring.

## Open questions for the owner

None are open. The last five were decided by the lead on the owner's behalf while the owner was away (listed under Decisions); the owner may overturn any of them.

## Decisions

**The owner's:**

- Index every board the server ever generates, knowing it can never be finished; it is a joke and a math problem.
- The permutation rank is the key.
- A joke dashboard.
- A builder with jumble, reusable named patterns and easy hand editing; "Everything" of it in the 1 January launch, in rooms and in the computer game.
- An article later, on the main site; strategy research later.
- New work goes live as each pull request merges.
- The reset is started by hand when the owner says, after the numbers are captured for a blog post; it covers players, accounts, visitors and game counts; counting starts from empty tables, not from a date.
- Abandoned games are not counted; each player has a count of their abandons in the last 30 days; only the player who stopped responding is charged, never the one left waiting.
- No framing or embedding of Bingo inside another site.

**The lead's decisions on the owner's behalf, made while the owner was away, to be confirmed by the owner:**

- A forfeit (two missed turns in a round) is not an abandon: it stays a counted loss, as today.
- The 30-day abandon count is shown on a full account's public profile and on the player's own Bingo numbers.
- A game with a friend defaults to Quick; Build is one tap away.
- The research export gives each player a pseudonym, never an account id or name.
- A board lookup shows the day the board was first seen.

**The lead's proposals, for the owner to confirm:**

- Three parts in eight merges, in the order above, with the fallback cut order.
- The key stored as zero-padded decimal text beside n; the shape as a second key.
- Crypto randomness for the room's boards and clock calls, and for the computer game.
- Boards from games with no account are counted in the index; such games still leave no game record.
- Boards from abandoned games are counted in the index, with "played" false.
- The abandon rule's cases and who is charged in each, as in the table; a game that never started charges nobody unless one player was ready and the other never became ready.
- Abandons stored as one row per game with a daily clean-up, following merges, removed by forget, shown on My games and through `/api/me`.
- Computer-game boards are indexed, marked as dealt in the browser, with every total, the distinct and shape counts and the number line kept apart by place; their log rides in the report and is written in the same batch as the record.
- Each seat's board path (every board tried, in order, at most 31) is kept in its game record.
- Records and board batches retry separately; batches have a 12-try limit, a dead-letter table and a 7-day last resort.
- The caps: 20 jumbles and 9 logged patterns per seat per round, 300 logged boards per room, rematch refused while the database is behind, 30 rooms and 60 board actions a minute per network address.
- The epoch in `meta` keeps games from before the reset out of the new numbers, in place of any date.
- `ran_ms` as real running time, not counting pauses, with a flag for clock calls.
- The room setting stays as Quick or Build with the same stored values; a 60-second setup clock in Build rooms, none with no turn limit.
- The pattern names: Typewriter, Countdown, Snake, Rainfall, Whirlpool, Big Bang, Staircase, Abracadabra, Gallop.
- The dashboard at `/boards` and `/boards/RANK`, fed by `/api/boards`, cached for 60 seconds.
