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

The whole thing runs on Cloudflare Workers; the game itself fits well inside the included allowances. There are three parts, all in `Source/`.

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

While changing the app, `npm run dev` in `Source/` reloads it as you type, and passes the game's requests on to `wrangler dev` running on port 8787. Start that Worker with the flag, from the repository root:

```sh
npx wrangler dev --port 8787 --local-upstream 127.0.0.1:8787
```

Without `--local-upstream` the Worker believes it is the live site: it refuses the development key and reports finished local games to the live counter.

### Trying accounts locally

Without an accounts service the game works and says games are not recorded. To try sign-in, run the accounts service too, from its own repository, on port 8789:

```sh
npx wrangler dev --port 8789 --local-upstream 127.0.0.1:8789
```

(`.dev.vars` here is the file copied above; the accounts service has its own, see its README.) The accounts service only turns on its development mode, which accepts a local game, when it sees a local address, hence the same `--local-upstream` flag on both.

Open the game and the accounts service on the **same host name**. `127.0.0.1` and `localhost` are different sites to a browser, and the sign-in cookie is not sent between them. The app picks the accounts address from the page's own host name: a game at `http://127.0.0.1:8788` talks to `http://127.0.0.1:8789`, and one at `http://localhost:8788` to `http://localhost:8789`. Pages on any other host (such as a workers.dev preview) have no accounts service and play unrecorded.

In development mode the accounts service accepts any `http://` game origin on a local host, on any port, so both `http://127.0.0.1:8788` and the `npm run dev` server (`http://127.0.0.1:5173` or `http://localhost:5173`, whichever host name you open) work.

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

You can play as a guest, or sign in at [accounts.codeoni.com](https://accounts.codeoni.com). A guest is an account made for that browser when you start or join a game. When you join, the app asks the accounts service who you are and gets a short-lived signed ticket, which it hands to the game; the game never sees your sign-in secret. If the accounts service cannot be reached, the game still works and says it is not being recorded. Opening the page asks the accounts service who you are, with its cookie; that never makes an account. The name you type is sent to the accounts service each time you open a game, so a guest account can carry it. The ticket is kept in memory only. More in the accounts [privacy notes](https://accounts.codeoni.com/privacy).

Your browser also keeps the name you typed and a random secret that lets you back into your seat; the room stores only a fingerprint of that secret, and the room is deleted a day after its last move.

The copy at bingo.codeoni.com adds one to two public totals on codeoni.com: one when the app is opened, and one when a game is finished. Each request carries the name of the total and nothing else. A copy running anywhere else sends nothing. The code is in `Source/src/report.ts` and `Source/worker/room.ts`.

## Licence

[MIT](LICENSE)
