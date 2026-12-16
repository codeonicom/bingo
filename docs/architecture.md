# How Bingo works

This is a walk through one game, from the first click to the rematch, naming the file that does each step.

## The parts

```
browser A ──WebSocket──┐
                       ├── Room (one per game) ── its own storage
browser B ──WebSocket──┘
        │
        └── POST /api/rooms ── Worker ── makes the Room
```

- **The Worker** (`Source/worker/index.ts`) answers two addresses. Everything else is a file of the app, which Cloudflare serves without running any code.
- **The Room** (`Source/worker/room.ts`) is a Durable Object. Cloudflare creates one for each room code and sends every request for that code to the same one, wherever the players are.
- **The game** (`Source/shared/game.ts` and `rules.ts`) is plain data and functions. The Room calls them; so do the tests.
- **The app** (`Source/src/`) draws what the Room tells it.

## One game, step by step

1. **Starting.** The app posts the settings to `/api/rooms`. The Worker picks a six-character code, asks the Room with that code to create a game, and replies with the code. The app moves to `/r/CODE`.
2. **Connecting.** The app opens a WebSocket to `/api/rooms/CODE/socket`. The Worker first checks that the page asking is the game's own address (or a local one while developing), because a browser sends cookies with a socket from any page and a hostile page must not be able to use them. It then hands the socket to the Room, which accepts it.
3. **Joining.** The app's first message is `join`, with the player's name and a secret their browser made. The Room takes a fingerprint of the secret (a SHA-256 hash) and seats the player. The secret itself is never stored. The `join` may also carry a ticket, a short-lived signed pass from the CodeOni Passport. The Room checks it with the CodeOni Passport's public key (so it never sees a sign-in secret) and keys the seat by account: the same account gets its seat from any browser, and a guest's seat moves to the full account the guest was merged into. Without a valid ticket, or when no key is set, the browser's secret decides the seat as before.
4. **Telling everyone.** After every change the Room sends each player a `state` message: the whole game from their seat. A player gets their own board, both scores and the called numbers, but not the other board until the game is over.
5. **A turn.** The player to move sends `call` with a number. The Room checks it is their turn and the number is free, marks it, recounts both players' lines, and either ends the game or passes the turn with a new 30-second deadline.
6. **The clock.** Each time the Room saves the game it sets an alarm for the turn's deadline. If the alarm goes off first, the Room calls a number at random for the slow player. Three in a row forfeit the game.
7. **Dropping out.** If a connection closes, the other player is told and the game carries on. When the player comes back, the same secret gives the same fingerprint, so they get their seat and the full state.
8. **The end.** The first player with a line for every letter of the word wins. Both players are sent both boards.
9. **Recording.** When a game finishes (or the clock forfeits it) and a database is bound, the Room keeps a record of the game in its own storage in the same write as the final state. Only then does it tell the players, and afterwards it writes the record to D1, "unless already there", clearing it from storage only once D1 has it. A failure never touches the game: the alarm tries again after 10 seconds, doubling up to an hour. The one alarm serves the turn clock, the retries and the clean-up. A room never deletes itself while a record waits. An unfinished game with both players is recorded as abandoned when the room is cleared. A game with no account in either seat is not recorded.
10. **Again.** When both players send `rematch`, the Room clears the called numbers, makes new boards, and gives the first turn to the other player.
11. **Cleaning up.** A day after the last change the alarm goes off once more and the Room deletes everything it stored, once any record it still holds has been written to the database.

## Why the whole state, every time

The Room could send small events ("Ann called 7"). It sends the full state instead. A game is at most 64 numbers, so the message is tiny, and the app can never drift out of step with the Room: whatever it last received is the truth. It also makes reconnecting the same as connecting.

## Sleeping rooms

Most of a game is waiting for someone to think. The Room uses Cloudflare's WebSocket hibernation: between messages it can be removed from memory while the sockets stay open. When a message or the alarm arrives it wakes with nothing in memory, so it reads the game back from storage, and each socket carries a small note saying which seat it belongs to. No running time is billed while it sleeps.

## Why the server decides

The app could work out for itself whether a call is allowed. The Room checks anyway, because a browser can be made to send anything. The rules live in `shared/` so that the app can use the same code to draw finished lines, but only the Room's answer counts.

## Sizes

Nothing in `shared/` or `worker/` assumes a 5×5 board. The size is the length of the word, from 4 to 8, and a player wins with that many lines. The Worker accepts a `word` when a room is made; the app does not offer the choice yet.
