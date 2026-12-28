# Bingo

A bingo for two, played live. Start a game, send the link to a friend, and take turns calling numbers.

Play it at [bingo.codeoni.com](https://bingo.codeoni.com). More about it on [codeoni.com](https://codeoni.com/projects/bingo).

## How the game works

- You each get the numbers 1 to 25 on a 5×5 board, in your own arrangement. The game's creator chooses how, for both of you, when making it: **Quick** (the default) deals the boards and starts at once, and **Build** lets each player make their own board first; the two are side by side under "Play a friend" on the front page.
- **Build:** you start from a board the game dealt you and can jump straight in with "Use this board", or change it: **Jumble** asks the game for a new random board (20 a round), a **pattern** starts you from one of nine named layouts (Typewriter, Countdown, Snake, Rainfall, Whirlpool, Big Bang, Staircase, Abracadabra, Gallop, each with a tiny picture of where its numbers go; only the ones that exist for the board's size are offered), and you can **swap** any two squares by tapping one and then the other, by dragging one onto another with a mouse, or with the keyboard (arrow keys to move, Enter to pick up and put down, Shift with an arrow to move a number). **Start empty** clears the board so you can place 1, 2, 3 yourself, with **Fill the rest** to finish it at random, and **Undo** takes back the last change. The board's own number is shown as you work. You get 60 seconds, from when both of you are in, to press **Use this board**; the other player only sees whether you have used yours. When the time runs out, the board on your screen is the one you play, and nobody is counted as having abandoned the game. With no time limit on the game, there is no 60 seconds either.
- You take turns calling a number. A called number is marked on both boards.
- Every row, column or diagonal you complete crosses out a letter of BINGO.
- Cross out all five letters first and you win. If one call finishes both players, it is a draw.
- No friend around? Play against the computer. That game runs entirely in your browser, and opens with the same board builder as a Build room (with a Play button, and no clock: nobody is waiting). When it ends, you can challenge a friend to a game of their own.
- Against a friend, each of you has 15 seconds for your own first move. If one does not come, the game is called off: nobody wins or loses, and it is not counted.
- After that a turn lasts as long as you chose when you started it, under the game settings after who goes first: 30 seconds, 1 minute or no limit. If it runs out, a number is called for you. Miss a second turn in the same round and you lose the game. With no limit there is no clock, so no first-move limit, no missed turns and no pause; a game left alone closes after a day without a move and counts for nobody.
- Once you have both made a move, each of you can pause once a round, for up to 2 minutes. The other player can give more time. Or give up: the other player wins, or, before both have moved, the game is called off.
- Another player joining your waiting game, or the last board being used, plays a short sound, and the tab says so until you look at it. Sound can be turned off in the game.
- When it becomes your turn you hear two soft notes (not against the computer, which answers at once), the sheet pulses once and, in a background tab, the title says so. If you have not moved 15 seconds into your turn (7 into a first move on the 15-second clock), you are reminded once, so you can look away between moves, and the other player can nudge you. A player arriving has its own, rising sound.
- **Nudge:** when the other player has taken 15 seconds of their turn (7 of a first move), a Nudge button appears in the turn bar. They hear three sharp pings, the board shakes once and the bar says who is waiting. Nudges are 10 seconds apart for the first three in a turn, then once a minute. It is refused while they are away or the game is paused, and there is none against the computer.
- **Reactions:** a React button opens sixteen fixed ones, eight emoticons and eight taunts such as "Tick tock...". They show in a bubble by the sender's name for 4 seconds, with a small pop for the other player, and can be sent every 2 seconds while the other player is there, from the placing of boards to after the result. Nothing is typed. "Mute Bob" hides their reactions and nudges in your browser; they are not told.
- **The board index:** every board has a number, from 0 to 25! - 1 (that is about 15.5 septillion boards on 5 by 5), and the page at [bingo.codeoni.com/boards](https://bingo.codeoni.com/boards) shows how many of them this server has dealt, how many of those were different, how many different shapes, and how far that is from all of them, on a bar to scale that can be zoomed in a thousand times at a go. It explains how big 15.5 septillion is, from a thousand up, sets it beside ten things such as the people on Earth, the ants and the Moon, and says when the index would be finished at the pace so far, which milestones are reached, and where the boards fall between the first board and the last. It also looks up any number, such as [/boards/0](https://bingo.codeoni.com/boards/0), and draws that board, with or without anyone having dealt it. The front page has a "Did you know?" card with one of these facts.
- The front page lists your games that are still going, first, with whose turn it is and a way back; a game still waiting for a friend shows its code and copies its link.
- **What you play on:** the button in the header of every page, and a row of tiles on the front page, choose Paper, Chalkboard or Bingo hall. Paper can be light or dark (or follow your device); Chalkboard is always dark and Bingo hall always light. The choice changes your own screen only. It is kept in your browser, and never sent to the room, so the other player plays on the one they picked.
- **On a home screen:** the game can be added to a phone's home screen or installed from the browser, with its own icon. It still needs a connection; there is no offline play.
- Something wrong? Write to [pasan@dev.codeoni.com](mailto:pasan@dev.codeoni.com); the same line is at the foot of every page and under "How to play" in a room.

The game itself is not tied to 5: the board is as wide as the word is long, from 4 to 8 letters. The app only offers BINGO for now.

## How it is built

The whole thing runs on Cloudflare Workers; the game itself fits well inside the included allowances. There are three parts, all in `Source/`.

| Folder    | What it is                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| `shared/` | The rules and the game, as plain functions with no network or storage. The server and the app both use them. |
| `worker/` | The server: a Worker that makes rooms, and a Durable Object per room that referees the game.                 |
| `src/`    | The app: React, drawn from the state the room sends.                                                         |

A room is one small server that both players reach by the room's code. It keeps the game, holds a WebSocket to each player, tells both whenever something changes, and runs the turn clock. The game is saved after every change, so a refresh or a dropped connection puts you back where you were. [docs/architecture.md](docs/architecture.md) goes through it step by step.

## Run it locally

You need Node.js 22.19 or newer. The project is developed on Windows; its checks run on Linux for every pull request, and a run on macOS or Windows can be started by hand from the Actions tab. The commands below are for a POSIX-style shell (on Windows, Git Bash or PowerShell both work).

```sh
cd Source
npm install
npm run build
npm run migrate:local
cd ..
cp .dev.vars.example .dev.vars
npx wrangler dev --port 8788 --local-upstream 127.0.0.1:8788
```

`.dev.vars` holds the development ticket key, so a local copy accepts tickets from a local CodeOni Passport (and the live test can sign its own). The migration makes the local copy of the game-record database, once; without it, games played locally cannot be recorded and the history pages report an error. `--local-upstream` makes the game see the local address rather than its live one; without it the development key is refused, and every seat falls back to the browser's secret.

Then open http://127.0.0.1:8788. To play against yourself, open the game's link in a second browser, or in a private window: two tabs of the same browser count as the same player.

While changing the app, `npm run dev` in `Source/` reloads it as you type, and passes the game's requests on to `wrangler dev` running on port 8787. Start that Worker with the flag, from the repository root:

```sh
npx wrangler dev --port 8787 --local-upstream 127.0.0.1:8787
```

Without `--local-upstream` the Worker believes it is the live site: it refuses the development key and reports finished local games to the live counter.

### Trying accounts locally

Without CodeOni Passport the game works and says games are not recorded. To try sign-in, run the CodeOni Passport too, from its own repository, on port 8789:

```sh
npx wrangler dev --port 8789 --local-upstream 127.0.0.1:8789
```

(`.dev.vars` here is the file copied above; the CodeOni Passport has its own, see its README.) The CodeOni Passport only turns on its development mode, which accepts a local game, when it sees a local address, hence the same `--local-upstream` flag on both.

Open the game and the CodeOni Passport on the **same host name**. `127.0.0.1` and `localhost` are different sites to a browser, and the sign-in cookie is not sent between them. The app picks the accounts address from the page's own host name: a game at `http://127.0.0.1:8788` talks to `http://127.0.0.1:8789`, and one at `http://localhost:8788` to `http://localhost:8789`. Pages on any other host (such as a workers.dev preview) have no CodeOni Passport and play unrecorded.

In development mode the CodeOni Passport accepts any `http://` game origin on a local host, on any port, so both `http://127.0.0.1:8788` and the `npm run dev` server (`http://127.0.0.1:5173` or `http://localhost:5173`, whichever host name you open) work.

## Tests

```sh
cd Source
npm test                    # two suites: the rules and the game, then the database tests, which run against a local D1
node tests/room.live.mjs    # two players against a running copy; takes about 90 seconds
```

The live test records games, so a local copy needs `npm run migrate:local` (from `Source/`) once before the first run.

`Source/tests/dev-ticket-key.json` is a development key that is public on purpose; it is only trusted on localhost and never by the live game.

## Deploy

```sh
npx wrangler deploy
```

Run it from the top folder, not `Source/`, on every system: the build step it starts reinstalls `Source/`, and on Windows that reinstall breaks a wrangler installed in `Source/` while it is running. This builds the app and publishes the Worker. Change the address under `routes` in `wrangler.jsonc` to your own first, and the same address in `Source/shared/site.ts`, which says where the live copy runs and reports its visits and finished games (a copy on any other address reports nothing).

The live site at bingo.codeoni.com is deployed by Cloudflare Workers Builds when a change is merged to `main`. Workers Builds does not apply database migrations, so a change that adds one needs `npx wrangler d1 migrations apply bingo --remote` run (from the top folder) before it is merged. For a copy of your own, create the database once with `npx wrangler d1 create bingo` and put the id it prints in `wrangler.jsonc`, set `TICKET_PUBLIC_KEY` there to your CodeOni Passport's public key, and publish with `npx wrangler deploy`. Local database state is kept per database id, so apply the local migrations again if the id changes. `wrangler.jsonc` also holds a daily cron trigger, which deletes abandons older than 30 days (the count ignores them anyway), and two `ratelimits` (rooms made and rematches asked, per network address); their `namespace_id`s only need to be unique on your account, and a copy without them sets no limit.

## Check your changes

From `Source/`, the same checks that run on every pull request, in one command:

```sh
npm run check
```

or one at a time:

```sh
npm run typecheck
npm run lint
npm run format:check     # npm run format fixes the layout
npm test
npm run build
```

## What it sends

You can play as a guest, or sign in at [passport.codeoni.com](https://passport.codeoni.com). A guest is an account made for that browser when you start or join a game. When you join, the app asks the CodeOni Passport who you are and gets a short-lived signed ticket, which it hands to the game; the game never sees your sign-in secret. If the CodeOni Passport cannot be reached, the game still works and says it is not being recorded. Opening the page asks the CodeOni Passport who you are, with its cookie; that never makes an account. The name you type is sent to the CodeOni Passport each time you open a game, so a guest account can carry it. The ticket is kept in memory only. The pages that show your games send it to the game's own server, and so does a finished game against the computer, which is reported once so it counts in your stats. More in the accounts [privacy notes](https://passport.codeoni.com/privacy).

Your browser also keeps the name you typed, whether sound is on, who you have muted in a game (until the tab closes), the codes of up to five games that are not over (to list them on the front page), the last 5 by 5 board you played (`bingo-last-board`, which the board index page reads to show "your last board"; it is never sent anywhere), in a Build room the board you are making, until the tab closes (so a refresh does not lose swaps you have not used yet), and a random secret that lets you back into your seat; the room stores only a fingerprint of that secret, and the room is deleted a day after its last move.

The copy at bingo.codeoni.com adds one to two public totals on codeoni.com: one when the app is opened, and one when a game is finished. Each request carries the name of the total and nothing else. A copy running anywhere else sends nothing. The code is in `Source/src/report.ts` and `Source/worker/room.ts`.

## What it keeps

For each finished game that has at least one account in it (a guest counts), Bingo keeps a record in its database: when it was played, the type (a link game or a game against the computer), how it ended, the numbers called in order, who started and the settings (who starts, the length of a turn, the version of the rules), who made each call, how long each turn ran and whether the clock made the call, both final boards, and, for each player, how their board was made (dealt, jumbled, a named pattern, edited from one, or placed by hand), how many cells they changed from the last board the game gave them, and the boards they were given before it (each as its number, ending with the board they played), their account id, whether it was a guest or a full account, and the name they played under. A game with no account in either seat leaves no record, but its boards are counted (below). When someone with no account finishes a game against the computer, a guest account is made for them then, so that the game counts.

A game that is abandoned is not a game: it leaves no record and is in nobody's played, won, lost or drawn numbers. Instead the one player who stopped responding has it counted against them, in a count of their abandoned games of the last 30 days (a row with the game's id, their account id and when it happened, kept for 30 days and then deleted). The player who was left waiting is never charged. A game is abandoned when the first move of a game against a person runs out of time (charged to the player whose move it was, but only when they were the one whose action began the round; a player who had been waiting is not charged), when a player calls it off before both have moved (charged to the other player only if they were connected, were to move, had not moved and had had at least 15 seconds on that move; to nobody if the other player has left or has had less time; otherwise to the player who called it off), or when a room is left for a day with both players in it and the game unfinished (charged to the player it was waiting on: the one who never placed their board, or whose turn it was). A game that never started, with only one player or with neither board placed, charges nobody, and neither does a game where it cannot be told who stopped responding. A game whose two seats turn out to be one account (a guest merged into the account it played) is not counted, and a game recorded as abandoned before this does not count as played against an opponent. Running out of time twice in a game, and giving up after both have moved, are not abandons: they stay counted as a loss. The boards of an abandoned game stay in the index, as not played. The count is shown to the player on their own numbers and, for a full account, on their public profile, and goes to the CodeOni Passport for the account page. Games recorded as abandoned before this stay in the database and out of every number, and show in the list of games only under all.

Bingo also keeps an anonymous index of the boards it deals or accepts in a room: each board's number (its place among all the arrangements of 1 to 25), the number of its shape (the board's smallest number once turned, mirrored or with rows and columns swapped in ways that keep every line a line), the day it was seen (never the time of day, so no board can be matched to a game by its time), how it was made, whether it went on to be played in a game that counted, and running totals. It is not linked to any account, name, room or game, and it counts the boards of every game against another person, whether or not anyone in it has an account. A board that could not be written leaves a gap, never a wrong number: a batch of boards that cannot be written after 12 tries is set aside whole in the database to be added later. Boards of a game against the computer are counted too, but only when that game is recorded, and always apart from the server's: they are made in your browser, where the game cannot see how, so the index marks them as dealt in the browser and no figure about the server's dealing includes them. They are written together with the game's record or not at all: a game with no ticket, one called off, one over the limit of 60 reported an hour, or one whose report is lost on the way leaves no boards. The server checks the report's board log before trusting it (every board a real number, the builder's caps, each named pattern really that pattern, the board played last) and works out the pattern of every board itself. The totals, the number line and the day a board was first seen are public at `/boards` and `/api/boards`, in figures only: nothing there names an account, a name, a room or a game, and every time is a day. The network address a request comes from is used only to hold to the per-minute limits on making rooms and asking for rematches, jumbles and patterns, by Cloudflare's rate limiting; the game never stores it.

It also keeps each player's latest name and, for a full account, username, so that a profile can be found at `/u/USERNAME`. A profile shows overall numbers only; the list of games is visible only to the player.

When it is told an account was deleted, or that a guest lapsed, Bingo removes the names: the account id in their games is replaced by one that belongs to nobody, the name in each game is erased and the saved name and username are dropped. The games stay, for the other player's history and numbers, as "Deleted player" or "Former guest". When it is told a guest became a full account, the guest's games move to it. It can also hand an account's own games, and the days of its abandons of the last 30 days, to the CodeOni Passport for a data export, and the numbers on the account page (its two stats lines and the abandon count). A deleted account loses its abandon count, and a merged guest's count moves with it. Those calls come only from the CodeOni Passport, over a private connection that has no public address. The CodeOni Passport does not yet send them, so for now nothing is removed or moved on its say-so; a ticket also names the guest it came from, so the games of a merged guest are moved when the account next opens its history or finishes a game against the computer.

Reactions and nudges are passed on to the other player and never stored: not in the room, the record or the database, and one missed while disconnected is gone. The room keeps only when it last passed one on, to hold to the limits. The mute and sound choices stay in your browser.

A copy of the game with no database, such as a preview of a branch, keeps nothing.

More in the accounts [privacy notes](https://passport.codeoni.com/privacy).

## Licence

[MIT](LICENSE)
