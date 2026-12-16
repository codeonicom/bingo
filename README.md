# Bingo

A bingo for two, played live. Start a game, send the link to a friend, and take turns calling numbers.

Play it at [bingo.codeoni.com](https://bingo.codeoni.com). More about it on [codeoni.com](https://codeoni.com/projects/bingo).

## How the game works

- You each get the numbers 1 to 25 on a 5×5 board, in your own arrangement. You can have it shuffled for you or place the numbers yourself.
- You take turns calling a number. A called number is marked on both boards.
- Every row, column or diagonal you complete crosses out a letter of BINGO.
- Cross out all five letters first and you win. If one call finishes both players, it is a draw.
- No friend around? Play against the computer. That game runs entirely in your browser.
- A turn lasts 30 seconds. If it runs out, a number is called for you. Three of those in a row and you lose the game.

The game itself is not tied to 5: the board is as wide as the word is long, from 4 to 8 letters. The app only offers BINGO for now.

## How it is built

The whole thing runs on Cloudflare's free plan. There are three parts, all in `Source/`.

| Folder | What it is |
|---|---|
| `shared/` | The rules and the game, as plain functions with no network or storage. The server and the app both use them. |
| `worker/` | The server: a Worker that makes rooms, and a Durable Object per room that referees the game. |
| `src/` | The app: React, drawn from the state the room sends. |

A room is one small server that both players reach by the room's code. It keeps the game, holds a WebSocket to each player, tells both whenever something changes, and runs the turn clock. The game is saved after every change, so a refresh or a dropped connection puts you back where you were. [docs/architecture.md](docs/architecture.md) goes through it step by step.

## Run it locally

You need Node.js 22 or newer.

```sh
cd Source
npm install
npm run build
cd ..
cp .dev.vars.example .dev.vars
npx wrangler dev --port 8788 --local-upstream 127.0.0.1:8788
```

`.dev.vars` holds the development ticket key, so a local copy accepts tickets from a local accounts service (and the live test can sign its own). `--local-upstream` makes the game see the local address rather than its live one; without it the development key is refused, and every seat falls back to the browser's secret.

Then open http://127.0.0.1:8788. To play against yourself, open the game's link in a second browser, or in a private window: two tabs of the same browser count as the same player.

While changing the app, `npm run dev` in `Source/` reloads it as you type, and passes the game's requests on to `wrangler dev` running on port 8787.

## Tests

```sh
cd Source
npm test                    # the rules and the game
node tests/room.live.mjs    # two players against a running copy; takes about 35 seconds
```

## Deploy

```sh
npx wrangler deploy
```

This builds the app and publishes the Worker. Change the address under `routes` in `wrangler.jsonc` to your own first.

## What it sends

There are no accounts. Your browser keeps the name you typed and a random secret that lets you back into your seat; the room stores only a fingerprint of that secret, and the room is deleted a day after its last move.

The copy at bingo.codeoni.com adds one to two public totals on codeoni.com: one when the app is opened, and one when a game is finished. Each request carries the name of the total and nothing else. A copy running anywhere else sends nothing. The code is in `Source/src/report.ts` and `Source/worker/room.ts`.

## Licence

[MIT](LICENSE)
