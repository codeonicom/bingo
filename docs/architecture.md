# How Bingo works

This is a walk through one game, from the first click to the rematch, naming the file that does each step.

## The parts

```
browser A ──WebSocket──┐
                       ├── Room (one per game) ── its own storage
browser B ──WebSocket──┘
        │
        └── POST /api/rooms ── Worker ── makes the Room
                                  │
                                  └── history routes ── D1 database ◄── Room (a record per finished game)
                                                              ▲
                              CodeOni Passport ── Games ──────┘
```

- **The Worker** (`Source/worker/index.ts`) answers the addresses under `/api`, listed below. It also answers `/r/*`: it fetches the app's page and, for a room code, changes the title, text and picture to an invite's (`Source/worker/preview.ts`), so a chat app shows what the link is. It never asks the Room, so opening a preview never wakes or joins a game. Everything else is a file of the app, which Cloudflare serves without running any code.
- **The Room** (`Source/worker/room.ts`) is a Durable Object. Cloudflare creates one for each room code and sends every request for that code to the same one, wherever the players are.
- **The game** (`Source/shared/game.ts` and `rules.ts`) is plain data and functions. The Room calls them; so do the tests.
- **The database** is a D1 database named `bingo` (`Source/migrations/`). It holds the record of each finished game and the index of boards (below); the Room writes to it, and the history routes and the `Games` calls read and change it. Previews have none, and keep nothing.
- **The app** (`Source/src/`) draws what the Room tells it, and the player's own pages from the history routes. What a game is drawn on (a theme, and light or dark) is the player's own choice, made in the settings and kept in their browser as `bingo-look` (`look.ts`). The theme changes a game and nothing else: it is put, as `data-theme` and `data-mode`, on the part of a page that holds a game or a picture of one (`themes/Themed.tsx`). The site around it has one look, the CodeOni one, and takes only light or dark from the choice, as `data-mode` on the page. The colours of the site and of each theme are in `themes/themes.css`, and the drawing of boards, pens and the word in one file for each theme in `themes/`. None of it goes to the Room.

## One game, step by step

1. **Starting.** The app posts the settings to `/api/rooms`. The Worker picks a six-character code, asks the Room with that code to create a game, and replies with the code. The app moves to `/r/CODE`.
2. **Connecting.** The app opens a WebSocket to `/api/rooms/CODE/socket`. The Worker first checks that the page asking is the game's own address (or a local one while developing), because a browser sends cookies with a socket from any page and a hostile page must not be able to use them. It then hands the socket to the Room, which accepts it.
3. **Joining.** The app's first message is `join`, with the player's name and a secret their browser made. The Room takes a fingerprint of the secret (a SHA-256 hash) and seats the player. The secret itself is never stored. The `join` may also carry a ticket, a short-lived signed pass from the CodeOni Passport. The Room checks it with the CodeOni Passport's public key (so it never sees a sign-in secret) and keys the seat by account: the same account gets its seat from any browser, and a guest's seat moves to the full account the guest was merged into. Without a valid ticket, or when no key is set, the browser's secret decides the seat as before.
4. **Telling everyone.** After every change the Room sends each player a `state` message: the whole game from their seat. A player gets their own board, both scores and the called numbers, but not the other board until the game is over.
5. **A turn.** The player to move sends `call` with a number. The Room checks it is their turn and the number is free, marks it, recounts both players' lines, and either ends the game or passes the turn with a new deadline (none with no limit) and a new start time.
6. **The clock.** Each time the Room saves the game it sets an alarm for the deadline: 15 seconds for a player's own first move against a person, otherwise the turn's length (30 or 60 seconds, chosen when the room was made). With no limit there is no deadline and no alarm for the turn; the alarm then waits for the clean-up day or a record retry. If the alarm goes off first, a missed first move calls the game off, and any other missed turn has the Room call a number at random for the slow player; the second miss in a round forfeits the game. `pause` turns the deadline into the end of the pause (the turn's remaining time is kept in the game); the alarm then ends the pause, as do `resume` from the player who paused and, at 2 minutes from then, `more-time` from the other. `give-up` ends the game at once.
7. **Dropping out.** If a connection closes, the other player is told and the game carries on. When the player comes back, the same secret gives the same fingerprint, so they get their seat and the full state.
8. **The end.** The first player with a line for every letter of the word wins. Both players are sent both boards.
9. **Recording.** When a game finishes (or the clock forfeits it) and a database is bound, the Room keeps a record of the game in its own storage in the same write as the final state. Only then does it tell the players, and afterwards it writes the record to D1, "unless already there", clearing it from storage only once D1 has it. A failure never touches the game: the alarm tries again after 10 seconds, doubling up to an hour. The one alarm serves the turn clock, the retries and the clean-up. A room never deletes itself while a record or a batch of boards waits. An unfinished game with both players is recorded as abandoned when the room is cleared. A game with no account in either seat is not recorded (its boards are still counted, see "The board index"). The record also carries what a replay needs: `RULES_VERSION`, who started, the settings, one `[seat, ran_ms, flags]` for each call (`shared/turn-timing.ts`: the time the turn's clock really ran, not counting a pause; flag 1 when the clock made the call, 2 when the turn had been paused) and, for each seat, how its board was made and every board it went through that round, as `[rank, how, pattern]`.
10. **Again.** When both players send `rematch`, the Room clears the called numbers, makes new boards, and gives the first turn to the other player. A rematch is refused while the database is behind (5 or more records, or 200 or more board entries, waiting), when the room has logged its 300 boards, and when one network address asks more than 60 times a minute across rooms (Cloudflare's rate limiting binding `ACTION_LIMITER`; the address is read from the socket's upgrade request and kept only in the socket's note). Making rooms is limited the same way, to 30 a minute per address (`ROOM_LIMITER`, a 429 from `POST /api/rooms`; the limit is asked only after the settings are known to be valid, and a rematch only after the game's own rules and the database check let it through). A copy without the bindings, such as a preview, sets no limit.
11. **Cleaning up.** A day after the last change the alarm goes off once more and the Room deletes everything it stored, once any record it still holds has been written to the database.

## The board index

The game logs every board it deals or accepts, once for each seat in each round (`shared/board-log.ts`: `dealt` when a seat is seated or a rematch starts, `placed` when a player hands in their own board; the types also name `jumbled`, `pattern` and `edited`, for the board builder to come). At most 31 boards for a seat in a round and 300 for a room are logged, and a board equal to one already logged for the seat that round is the same entry. When the round ends, or the Room clears a half-played one, the Room settles the log (`worker/board-queue.ts`): the final board of each seat is marked as played when the game counted (a win, a draw, a resignation or a forfeit) and not when it was called off, and the entries become batches of at most 10 (`worker/board-batch.ts`), each holding its boards as rank text (the Lehmer code, zero-padded: 26 digits for 5 by 5), the shape, and the bucket on the number line. The batches go into the Room's storage in the same write as the game and the record.

They are written apart from the records, with a retry state of their own (`boardRetryAt`, `boardRetries`), so neither waits for the other. `worker/boards-db.ts` writes a batch in one `db.batch` (one D1 transaction): each statement that adds to a total is guarded by "this batch id is not in `board_flushes`" and by the epoch, and the id goes in last, so a retry after a lost reply changes nothing and a failure rolls everything back. A batch is retried after 10 seconds, doubling up to an hour; after 12 failures it is written as one row to `board_dead` and dropped once that is stored; if that keeps failing it is tried hourly until it is 7 days old, then dropped with one error line (its id and its count) in the logs. A room keeps itself until its batches are gone. A copy with no database queues nothing. A flush writes at most 10 batches, each given 5 seconds (a record is given 15), and the alarm leaves batches alone while a game is being played, so the turn clock is never delayed by them; they go when the round ends, or when the room has been idle a day. Every time in the index is the start of its UTC day, never the moment, so a board cannot be matched to a game by when it was dealt.

**The epoch.** `meta.epoch` says which generation of data the database holds. The Worker reads it when it makes a room, waiting 400 ms at most and keeping what it read for a minute, and the Room keeps it (a room saved before this has no field and reads as 1). Every statement a room writes for a record or a batch carries `AND epoch = the room's`, so after a reset adds 1 to it, a room from before still plays but what it writes changes nothing and is not retried. When the epoch cannot be read in time the room keeps none (null) and is not guarded, so it never loses its writes by guessing wrong. A room made in the minute after a reset may carry the old epoch: wait a minute after a reset before trusting new games.

## Nudges and reactions

Two more messages go between the players and are never saved. `nudge` asks the Room to tell the other player they are waited for; `reaction` carries the id of one of the 16 in `shared/reactions.ts`. The Room checks them (`worker/signals.ts`): for a nudge, a game being played, not the sender's turn, not paused, 15 seconds into the turn (7 into a first move) by the Room's clock, the other player connected, and the gap since the last one; for a reaction, a known id and 2 seconds since the last. The limits are kept in the note on the receiver's socket, which survives a sleeping Room and cannot be reset by the sender reconnecting. Both return before the game is saved, so they cost no write and do not move the alarm or the clean-up day. A nudge that is refused is answered with an `error` message; a reaction is dropped without a word. What is passed on goes to both players as `nudge` (with when the next is possible) or `reaction` (with who sent it). The app shows only the latest of each, counted so that two equal ones in a row are both seen, and forgets them with the page. Muting is the browser's own business: it hides what arrives and tells nobody.

**The dashboard.** `GET /api/boards?n=5` answers the running totals for a size, and `GET /api/boards?n=5&rank=DIGITS` adds what the index holds about one board (`Source/worker/boards-route.ts`, reads in `boards-read.ts`, the reply's shape in `shared/boards-reply.ts`). It is public, takes no ticket, and reads only the index tables: the totals are two statements in one round trip (`board_counts` and `board_firsts` for one size, a few hundred small rows by primary key), kept in the Worker's cache (`caches.default`, under a fixed address that is no real page) for 60 seconds and sent with `Cache-Control: public, max-age=60`, so many viewers cost one read a minute. A lookup validates the number strictly (`rankFromDigits` in `shared/board-number.ts`, which uses `rankFromKey` and `boardAt`) before anything is queried, then reads the one board's row and counts the rows of its shape through `boards_shape` (at most 32) in one more round trip; it is never cached. A bad size or number is a 400, and a database that fails is a 503 with a plain message. A copy with no database answers an empty index. Big numbers are decimal text; server and computer figures are separate objects and are never added. Nothing in a reply names an account, a game or a room, and every time is a day.

The page is `/boards` and `/boards/NUMBER` (`screens.ts`, `src/BoardsPage.tsx`, drawn by the files beside it). It is a static page of the app: the Worker has nothing to answer for it. Every count and every share of 25! is worked out in whole numbers (`bigint`) in `shared/figures.ts` (grouping, significant digits, the share written out with its zeros, sizes in words) and `shared/estimate.ts` (the finish estimate); nothing that is shown as a count or a share is a floating point number. The board a number stands for is worked out in the browser by `boardAt`, so a lookup draws it even when the index cannot be reached. `shared/board-number.ts` reads what a visitor types: leading zeros and thousands separators are fine, and anything else that is not a number from 0 to the last board is refused with a reason that the page turns into a kind message.

## History and stats

What is kept is listed in the README ("What it keeps"). This is how it is read and changed.

**Routes.** `Source/worker/api.ts` answers these, each checked for the game's own origin first. Who is asking is whoever the Passport ticket in `Authorization: Bearer` says; an account id is never taken from an address or a body. Replies that depend on a ticket are sent with `Cache-Control: no-store`. Without a database they answer 503.

| Route | Answer |
|---|---|
| `GET /api/me` | The signed-in player's name and two stats lines: against people, and against the computer. |
| `GET /api/me/games?before=MS` | Their games, newest first, 20 at a time, with the boards and the numbers called. `before` is a finish time; the reply's `next` is the value for the next page. |
| `GET /api/players/HANDLE` | A full account's public profile: overall numbers only, and, if the viewer has an account, their record against that player. Guests have no profile. |
| `POST /api/games/computer` | A finished game against the computer, played in the browser. The server checks that the boards and calls make a game that could have been played, and keeps at most 60 a hour per account. |

Not in `api.ts`, `POST /api/rooms/CODE/status` with `{ secret }` answers `{ phase, yourTurn, opponent, paused }` to the browser that holds a seat, and 404 to anyone else. It only reads: it saves nothing, moves no alarm and does not show the player as connected. The front page uses it to list the browser's games in progress without joining them.

Any visit to `/api/me` or `/api/me/games`, and each computer report, also notes the player's latest name and username, and follows a merge the ticket names. A game between two seats that turn out to be one account (a guest later merged into the full account it played) is left out of stats and history. A history shows each opponent as they were in that game: a guest who later became a full account stays "Name (guest)", with no username or link. The name a finished game leaves behind is dated by the ticket the room saw when the player joined, not by the game, so a game that ends after a rename never puts the old name back.

**The `Games` calls.** `Games` (`Source/worker/passport-calls.ts`) is a second entrypoint of the Worker. Only Workers on the same Cloudflare account that hold a service binding to it can call it; it has no public address. Each call can be repeated, and the second time changes nothing, because the CodeOni Passport retries until it hears back.

- `mergeAccount(fromId, toId)` moves a guest's games to the account it became, and remembers the move in the `merged` table so a game still to be recorded lands in the right place.
- `forgetAccount(id)` replaces the id, in the games and among the opponents, by one that belongs to nobody (`gone-` and a random id, the same one every time), erases the name in each game and drops the saved name and username.
- `exportAccount(id)` returns an account's own games, with only what kind of opponent (a person or the computer) and nothing that names them.

The CodeOni Passport does not call these yet. Until it does, no merge, deletion or lapse reaches the database from there; the only merge is the one a ticket's `merged_from` brings.

## Why the whole state, every time

The Room could send small events ("Ann called 7"). It sends the full state instead. A game is at most 64 numbers, so the message is tiny, and the app can never drift out of step with the Room: whatever it last received is the truth. It also makes reconnecting the same as connecting.

## Sleeping rooms

Most of a game is waiting for someone to think. The Room uses Cloudflare's WebSocket hibernation: between messages it can be removed from memory while the sockets stay open. When a message or the alarm arrives it wakes with nothing in memory, so it reads the game back from storage, and each socket carries a small note saying which seat it belongs to. No running time is billed while it sleeps.

## Why the server decides

The app could work out for itself whether a call is allowed. The Room checks anyway, because a browser can be made to send anything. The rules live in `shared/` so that the app can use the same code to draw finished lines, but only the Room's answer counts.

## Sizes

Nothing in `shared/` or `worker/` assumes a 5×5 board. The size is the length of the word, from 4 to 8, and a player wins with that many lines. The Worker accepts a `word` when a room is made; the app does not offer the choice yet.
