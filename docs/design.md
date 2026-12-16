# Bingo: design

What the game is, what the first version does and does not do, and why it is built the way it is. [architecture.md](architecture.md) describes how the code carries this out.

## The game

Two players agree on a word; its length sets the size of the board. A five-letter word gives a 5×5 board holding the numbers 1 to 25. Each player has their own arrangement of the numbers. They take turns calling a number, and a called number is marked on both boards. Every completed row, column or diagonal crosses out one letter of the word. The first to cross out the whole word wins.

## Goals

- Two people can play a full game in real time by sharing a link, on a phone or a desktop.
- It runs on Cloudflare Workers, and the game itself fits well inside the included allowances, with nothing to look after.
- The server is the referee: the rules, the turns and the clock run there, so a browser cannot cheat.
- A dropped connection or a refresh resumes the game.
- The code is small enough to read in one sitting, as an example of a real-time game room on Cloudflare.

## Not in the first version

A lobby and public challenges, friends, match history, stats, ranking, chat, more than two players, and a choice of word or board size in the app. Each can be added without changing the core. Sign-in is optional and comes from the CodeOni CodeOni Passport; what it adds on top (history, stats, friends, lobby, ranking) is not built.

## What would make it a failure

- A game that gets stuck: a turn that never ends, or a room nobody can rejoin.
- A game that only lives in memory.
- A design so general that the code for a two-player room is hard to follow.

## Rules

- **Word:** 4 to 8 letters, A to Z. N is its length. The board is N×N and holds 1 to N². The app always uses BINGO for now, so N is 5; the rules and the room work with any N.
- **Filling the board:** shuffled for you, or placed by hand. Each player has their own.
- **Who starts:** the player who made the room, the other player, or random. Chosen when the room is made.
- **A turn:** the player to move calls one number not yet called. It is marked on both boards.
- **Score:** the number of complete rows, columns and diagonals on your own board, recounted after every call.
- **Win:** your score reaches N, one line for every letter of the word.
- **Draw:** both players reach N on the same call.
- **Clock:** 30 seconds a turn. If it runs out, a number is called at random for that player. Three timeouts in a row forfeit the game. Calling a number yourself clears the count.
- **Rematch:** when both players ask, a new round starts with the same settings and the other player goes first.
- **What you can see:** your own board, both scores and the called numbers. The other board is shown when the game ends.

## Decisions

**A Durable Object per room.** A game needs one place that both players talk to and that decides what happens. A Durable Object is exactly that: Cloudflare routes everyone using the same room code to the same instance, and it handles their messages one at a time, so there is no race over whose turn it is. The alternatives were a conventional server, which needs hosting and a database, or peer-to-peer play, where neither browser can be trusted as referee.

**The whole state after every change.** The room sends each player the full game from their seat, not a stream of small events. The message is tiny, the app cannot drift out of step, and reconnecting needs no special handling.

**The rules as plain functions.** `shared/` knows nothing about Cloudflare, sockets or time; the current time and the source of randomness are passed in. That makes every rule testable in a few lines, and lets the app reuse the same code to draw finished lines.

**A browser secret, plus an optional signed ticket from the CodeOni Passport.** A browser makes a random secret and keeps it. The room stores a fingerprint of it against a seat, which is enough to give a player their seat back with nothing to sign up for. A player who signs in also brings a signed ticket from the CodeOni Passport; the room checks it with a public key and never sees a sign-in secret.

**The room's own alarm as the clock.** A turn's deadline is enforced by the room, not by either browser, so closing the tab does not stop the clock, and a slow player cannot hold the game up.

**Rooms delete themselves.** A day after the last change a room erases everything it stored.

## Limits

Cloudflare's free plan allows 100,000 Durable Object requests and 100,000 stored-row writes a day; on the paid plan, which the account needs once sign-in email is switched on, use past the included allowance is billed rather than refused. Twenty incoming WebSocket messages count as one request, and a sleeping room is not billed for time. A 5×5 game is about 25 calls and a few connections: a handful of requests and a few dozen writes. While the account is on the free plan, if a daily limit is passed new moves fail until midnight UTC and nothing stored is lost.

## How it is checked

- Unit tests for the rules and the game in `Source/shared/`.
- `Source/tests/room.live.mjs` plays as two players against a running copy: joining, a third visitor, a call out of turn, a dropped connection, the turn clock, a full game and a rematch.
- A game by hand in two browsers before a release.
