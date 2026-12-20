# CodeOni Passport, and Bingo with a lobby, friends, ranking and stats: design

> Status: built in this repository are the use of CodeOni Passport tickets for seats, the record of each finished game, a player's history and stats, head-to-head records and profile pages (`/u/USERNAME`). Sign-in itself lives in the CodeOni Passport repository. Not built: the lobby, friends, ranking and leaderboard, and the owner's dashboard of game-wide numbers. [design.md](../design.md) says the same for the game as it is today; read what follows as the plan, not the product.

> Note: the service was named "accounts" while it was being built and is now CodeOni Passport (repo and Worker `codeoni-passport`, at `passport.codeoni.com`).

Status: approved on 16 December 2026.

## What this is

Bingo today is a game you start and share by link. Nobody has an identity and nothing is kept after a room closes. This design turns it into a full game: players have accounts, find each other in a lobby, add friends, play ranked games, and see their history and stats. The owner sees game-wide numbers.

The account is not Bingo's. It is a **CodeOni account**, valid in every game on codeoni.com. Bingo is its first user.

## Why

- The owner wants a fully functional game rather than a demo of a game room.
- **Stats matter most.** The owner wants to watch how the game is used to judge whether it can make money.
- One account across all CodeOni games means a player signs up once, and friends carry over.

## Goals

- Anyone can play at once as a guest, with no sign-up wall.
- A guest has a real account, with history and stats, without doing anything.
- A player can sign in with Google or an email magic link, and add a passkey.
- Signing in keeps what the guest already had.
- Players can find a game in a lobby, add friends, challenge them, and play ranked games.
- Every player sees their own history, overall stats and head-to-head records.
- There is a leaderboard.
- The owner has a private dashboard of game-wide numbers.
- Everything runs on Cloudflare, under codeoni.com, on the Workers Paid plan ($5 a month). Magic-link email needs it: on the free plan Cloudflare only sends to the account's own verified addresses. The plan also replaces the free daily caps with larger allowances, billed beyond them instead of stopping.

## Not in this work

- Ads, payments, or anything else that makes money. This work only measures.
- Chat, tournaments, more than two players, boards other than 5×5.
- Moving codeoni.com's own guests (blog reactions) onto the new accounts. The service is built so that can follow.
- Using the accounts in Dink or other games.
- A searchable directory of players.
- A limit on rated games between the same two players. The owner decided the game is too young to need it.

## What would make it a failure

- A guest is asked to sign up before they can play.
- A finished game is lost, or recorded twice.
- A sign-in secret reaches a game's code or database.
- The dashboard's numbers can't be trusted, or the owner can't tell guests from signed-in players in them.
- Ordinary hobby-scale use costs more than the $5 plan, or passes what it includes.
- A third-party analytics script is added.

## How players and accounts behave

### Kinds of player

|                                                | Guest account                                          | Full account                                  |
| ---------------------------------------------- | ------------------------------------------------------ | --------------------------------------------- |
| How you get it                                 | Automatically, the first time you start or join a game | Sign in with Google or a magic link           |
| Where it lives                                 | One browser                                            | Any device you sign in on                     |
| Link games, computer games, casual quick match | Yes                                                    | Yes                                           |
| History and stats                              | Yes                                                    | Yes                                           |
| Ranked quick match, leaderboard, friends       | No                                                     | Yes                                           |
| Name                                           | A display name they type, shown with a "guest" mark    | A unique username, plus a display name        |
| Lapses                                         | Disabled after 3 months without a visit                | Never; the owner of the account can delete it |

- **Why ranked, leaderboard and friends need a full account (my call):** a guest is one browser, so anyone could make unlimited fresh guests.
- **A lapsed guest** is gone from the player's point of view: the next visit makes a new guest. Their games stay in the game-wide totals with no player attached, and opponents see "Former guest" in their history.
- **Signing in from a guest browser:**
  - First time ever: the guest account becomes the full account. Its id, history and stats are kept. The player picks a username.
  - Into a full account that already exists: the guest's games are moved onto that account, and the guest account is removed. _(my call)_
- **Signing out** leaves the browser with no account; the next game makes a new guest.

### Sign-in

- **Google:** the main path.
- **Email magic link:** type an email, get a link, press "Sign in" on the page it opens. The link lasts 15 minutes and works once.
- **Passkey:** added from the account page after a first sign-in, then usable to sign in. Email or Google stays the way back in if a device is lost.
- The same email through Google and through a magic link is the same account.

### Playing

- **Link game:** as today. Either player may be a guest or a full account.
- **Computer game:** as today, in the browser. It is counted (see Stats) but never affects ranking.
- **Lobby:** shows who is online, open tables anyone can join, and two quick-match buttons.
  - **Casual quick match:** anyone.
  - **Ranked quick match:** full accounts only.
  - **Direct challenge:** to a friend or any online player. It expires after 2 minutes.
  - A room made by the lobby is reserved for its two players; nobody else with the link can take a seat.
- **Rematch** in a ranked room is a casual game.
- **Open tables** are made in the lobby, by a guest or a full account, and are always casual. Link games stay private and are never listed. Ranked games come only from ranked quick match. _(my call)_
- **Settings.** Quick-match, challenge and open-table rooms always use BINGO, shuffled boards and a random first player, so there is no untimed placing step. Link games keep today's choices. _(my call)_
- **Resign.** Any game between two people gets a Resign button; resigning is a loss. A dropped connection is handled by the clock as today: three turns missed in a row loses the game. _(my call)_
- **No-show.** If a player matched or challenged through the lobby has not joined the room within 60 seconds, the game is cancelled, recorded as abandoned, and never rated. The player who did join goes back to the lobby. _(my call)_
- **If the CodeOni Passport can't be reached**, the player can still play link and computer games, as an unnamed player in that browser as today. The app says the game will not be recorded. The lobby needs the CodeOni Passport. _(my call)_
- **Signing in during a game:** the seat follows the player to their full account, and the game is recorded under it. _(my call)_

### Ranking and leaderboard

- A chess-style (Elo) rating. Start at 1200. A win over a stronger player earns more. A draw is half a win.
- The rating moves by up to 40 points a game for a player's first 20 ranked games, then by up to 24.
- Only ranked quick-match games change it.
- Leaving or losing on the clock in a ranked game is a loss.
- A player's rating is hidden, and they are left off the leaderboard, until they have played 10 ranked games.
- **Leaderboard:** the top 100 by rating, and your own position.
- Bingo is mostly luck, so ratings will sit close together. That is accepted.

### Friends

- Belong to the CodeOni account, so they carry into other games.
- Add by exact username, or from the result screen after a game. The other player accepts or declines.
- At most 20 requests waiting at once.
- You see which friends are online in the lobby and can challenge them.
- **Block:** ends the friendship and hides you from each other everywhere: requests, challenges, the lobby list, and quick match.

### History and stats for a player

- **History:** every recorded game, newest first: opponent, result, date, type, how it ended, number of calls, and both final boards.
- **Overall:** games played, wins, losses, draws, win rate, current and best winning streak, average calls in a win, games lost on the clock, and rating over time. Computer games are a separate line.
- **Head-to-head:** your record against one opponent, shown on their profile. Both must have accounts (guest or full).
- A full account's profile, with overall stats, is visible to other players. A guest's is visible only to the guest.

### Game-wide stats for the owner

A private dashboard, reached through the same owner sign-in (Cloudflare Access) that guards codeoni.com's admin pages. Each number can be seen per day over a chosen range.

- **Players:** active per day, week and month, split into guests and full accounts.
- **Growth:** new players per day; guests who went on to sign in, and how long that took.
- **Coming back:** of the players new on a day, how many played again 1, 7 and 30 days later.
- **Games:** per day by type (computer, link, casual, ranked); games per active player; length in calls and in minutes.
- **Trouble:** games abandoned before the end, games lost on the clock, quick-match waiting time, searches that found nobody.
- **Load:** peak players online per day, and an estimate of how close the day came to what the plan includes. The estimate is worked out from the game's own counts (games, connections, rows written) and labelled as an estimate; exact figures stay in Cloudflare's own dashboard. _(my call: exact figures would need a Cloudflare API token kept as a new secret)_

### Moderation

Not built in this work. An account can be marked banned by hand in the database; a banned account gets no tickets, so it can't play as itself or enter the lobby. Pages for banning or renaming players can follow if the game needs them. _(my call)_

### Privacy

- The game records its own numbers. No outside analytics.
- What is stored about a person: email (full accounts only), username, display name, and their games.
- A short privacy page says so, and the README's "there are no accounts" is corrected.
- A full account can be deleted by its owner, and can download its data. Deleting removes the person's details; their games stay with "Deleted player" in opponents' histories. The username is held for 90 days.

## Approaches considered

1. **A separate service, CodeOni Passport, that gives games short-lived signed passes (chosen by the owner).** A new small service at `passport.codeoni.com`, in its own public repo. Sign-in secrets live only there. A game asks it "who is this browser?" and gets a pass that lasts minutes and is valid only for that game. One more service to run, and one extra request per page load.
2. **Accounts inside codeoni.com's own server.** One fewer service, and it reuses the site's guest-account table. But sign-in would live in the private site repo, share its address with blog and link pages, and be redeployed with every site change.
3. **The sign-in code copied into every game, with one cookie shared across all subdomains.** No extra request. But every game could then read and write identities and sessions, and the secret would reach every subdomain. Dropped.

The first was chosen because secrets stay in one place, the code is public like the games, and it deploys on its own.

## How it is built

### Parts

| Part                 | Where                                                                                                                                                       | What it holds                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **CodeOni Passport** | New public repo `codeonicom/codeoni-passport`, at `passport.codeoni.com`. A Worker with its own D1 database.                                                | Guest and full accounts, sign-in, sessions, passes, profile, friends, blocks |
| **Bingo**            | This repo. Adds a D1 database, a `Lobby` Durable Object, and a link to the CodeOni Passport.                                                                | Games, ratings, activity, the lobby, the dashboard                           |
| **Email**            | Cloudflare Email Service, called from the accounts Worker through its email binding, sending from `no-reply@mail.codeoni.com` (needs the Workers Paid plan) | Magic links only                                                             |

### Identity

- **The session** is a cookie on `passport.codeoni.com` only (`__Host-session`). It holds a random secret; the database stores only its hash. It is the same idea as the site's `guests.js`.
- **The pass ("ticket").** When Bingo needs to know who a browser is, the app asks `passport.codeoni.com` for a ticket, sending the cookie. The ticket says: account id, kind (guest or full), username or display name, which game it is for, and when it expires (about 10 minutes). It is signed.
  - If the browser has no session and the app asked for one to be made, the service creates a guest account and session there and then. The app asks for that only when the player starts or joins a game, so merely opening the page creates nothing.
  - Bingo checks the signature itself, with a public key. It never sees the session secret.
  - Signing uses Ed25519 if Workers support it; otherwise a secret shared between the CodeOni Passport and that one game. _(builder to confirm)_
- **In a room.** The app sends the ticket with `join`. The room checks it and keeps the account id for that seat. The seat is then keyed by account id, so a full account can resume from another device.
  - With no ticket (the CodeOni Passport can't be reached), the room falls back to today's local secret for that seat. Such a seat has no account, and a game with no account in either seat is not recorded.
  - When a guest is merged into a full account, the next ticket names the guest id it replaced. A room holding a seat under that guest id moves the seat to the full account. Bingo also keeps a small `merged(from_id, to_id)` table and maps ids through it when a game is recorded, so a game never lands under an id that no longer exists.
- **Sign-in pages** are on `passport.codeoni.com`. A game sends the player there with a return address, which must be on a list of CodeOni addresses, and the player is sent back afterwards.
- **Passkeys** are registered to `codeoni.com` (the "RP ID"), so one passkey works on every subdomain. This cannot be changed later.
- **Socket safety.** Bingo's socket route checks the `Origin` header against a list of allowed addresses. It does not today.
- **Local runs and branch previews** can't use the real accounts cookie. They use a development mode that issues its own tickets, and never write to the live database.

### Accounts database (D1)

- `accounts(id, kind 'guest'|'full', handle UNIQUE NOCASE NULL, display_name, created, upgraded NULL, last_seen, handle_changed NULL, status 'active'|'banned')`
- `identities(provider 'google'|'email', subject, account_id, email, created, PK(provider, subject))`
- `passkeys(credential_id PK, account_id, public_key, counter, transports, label, created, last_used)`
- `sessions(token_hash PK, account_id, created, expires, last_seen)`
- `login_tokens(token_hash PK, email, expires, used_at)`
- `challenges(id PK, account_id NULL, challenge, expires)` for passkeys
- `friend_requests(from_id, to_id, created, PK(from_id, to_id))`
- `friends(a, b, since, PK(a, b), CHECK(a < b))`
- `blocks(blocker, blocked, created, PK(blocker, blocked))`
- `held_handles(handle PK, until)`
- `limits(key PK, window_start, n)`

`last_seen` is written at most once a day per account.

### Bingo database (D1)

- `games(id PK, started_at, finished_at, mode 'computer'|'link'|'casual'|'ranked', word, fill, reason, winner_seat NULL, calls, waited_ms NULL)`
- `merged(from_id PK, to_id)`
- `game_players(game_id, seat, account_id NULL, account_kind NULL, opponent_id NULL, outcome 'win'|'loss'|'draw'|'abandoned', board, rating_before NULL, rating_after NULL, PK(game_id, seat))`, indexed by `(account_id, finished_at)` and `(account_id, opponent_id)`
- `ratings(account_id PK, rating, games, peak, updated)`
- `activity(day, account_id, account_kind, first_day, PK(day, account_id))`: one row per player per day they played
- `daily(day PK, peak_online, searches, searches_unmatched)`: numbers the lobby keeps

A player's stats and head-to-head are worked out by queries over `game_players`. Only ratings are kept as running totals. The dashboard is queries over `games`, `activity` and `daily`, plus counts it asks the CodeOni Passport for (sign-ups, guests who signed in).

### Recording a game exactly once

- A room gets a random id when it is made (codes are reused). A game's id is that id plus the round number.
- When a game ends, the room saves the record in its own storage in the same step as the final state, then writes it to D1 with "insert unless already there", and only then clears its copy.
- If the write fails, the room's alarm tries again. The room does not delete itself while a record is waiting.
- A room that is deleted with a game unfinished records it as abandoned.
- **Computer games** run in the browser, so the app reports the result with a ticket when one ends. They are recorded as `computer` and trusted only for counting.

### Rating

- Worked out by one pure function in `shared/`, with tests.
- The room hands a ranked result to the lobby object, which is the only writer of ratings. Because it handles one thing at a time, two results can't overwrite each other. The rating change is written in the same "unless already there" step as the game.

### Lobby

- One `Lobby` Durable Object, with sleeping WebSockets like the rooms.
- A browser connects and sends `hello` with a ticket. Guests can use casual play only.
- Who is online is read from the open sockets, so it costs no writes.
- The quick-match queue and open challenges are kept in the object's storage.
- Ranked matching prefers close ratings and widens every 10 seconds; an alarm runs only while someone is waiting.
- On a match, the lobby makes a reserved room and sends both players its code.
- Friends and blocks are fetched from the CodeOni Passport when a player connects.

### Between the services

- Bingo asks the CodeOni Passport for friends, blocks and profiles through a Cloudflare service binding (a direct, private call between two Workers on the same account).
- The CodeOni Passport tells Bingo when an account is deleted, lapses, or is merged into another (`forgetAccount`, `mergeAccount`), and asks it for a player's data on export. Every future game must offer the same three calls.
- A daily scheduled run in the CodeOni Passport disables guests not seen for 3 months and tells the games.

### Limits against abuse

- **Magic links:** 3 per email per hour, 10 per address per hour, 300 a day in total. The plan includes 3,000 emails a month, then $0.35 per 1,000, so the daily ceiling holds the worst month to about $2 extra. Only the hash of a link's token is stored.
- **Usernames:** 3 to 20 characters from `a-z 0-9 _`, not case-sensitive; reserved words such as admin, codeoni, guest; a small blocklist; one change every 30 days.
- **Tickets, friend requests and challenges** are rate-limited per account.

### Plan fit

Magic-link email moves the account to the Workers Paid plan ($5 a month). The numbers below were sized against the free plan's daily caps; the paid plan's allowances are larger, so they fit with room to spare. The difference is that going past an allowance is now billed, not refused, which is one more reason the dashboard estimates load.

- A finished game is about 10 database rows written. The free plan's D1 allows 100,000 a day.
- A day's activity is one row per player.
- Rooms and the lobby share the free plan's Durable Object allowance of 100,000 requests and 100,000 rows written a day; sleeping sockets and outgoing messages cost nothing.
- Email: 3,000 a month included, then $0.35 per 1,000. The service's own ceiling of 300 a day keeps the bill small. Cloudflare also sets its own daily sending quota per account, which starts low for a new account and rises with good sending; a higher one can be asked for in the dashboard. Google sign-in sends no email.

## Build order

Each phase ships on its own and leaves the live game working.

| Phase                       | What ships                                                                                                                                                                    | How it is checked                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 0. Groundwork               | Origin check on sockets, a random id per room, an account field in the shared game state                                                                                      | Existing tests, plus a refused bad-origin connection                                           |
| 1. Accounts                 | The CodeOni Passport: guest accounts, Google, magic link, username, sessions, tickets, sign-out, delete, download. Bingo shows who you are and resumes a seat across devices. | Unit tests for tickets, sessions and limits; sign in on two browsers and continue a game       |
| 2. History and player stats | Bingo's database, exactly-once recording, computer games reported, profile with history, overall stats and head-to-head                                                       | A live test finishes a game and finds exactly one record, also after a forced database failure |
| 3. Owner dashboard          | Activity recording and the private dashboard                                                                                                                                  | Seeded data gives known numbers; the page is closed without the owner sign-in                  |
| 4. Friends                  | Requests, friends, blocks, in the CodeOni Passport and shown in Bingo                                                                                                         | Tests of the calls between the services                                                        |
| 5. Lobby                    | Presence, open tables, challenges, casual quick match, reserved rooms                                                                                                         | A live test with two connections                                                               |
| 6. Ranking                  | Ranked quick match, rating, leaderboard                                                                                                                                       | Pure rating tests; a live ranked game changes both ratings once                                |
| 7. Passkeys                 | Add a passkey, sign in with it                                                                                                                                                | Register and sign in on Chrome and Safari                                                      |

Account merging ships with phase 1, because signing in needs it. Guest lapsing ships with phase 2, when there is first something of a guest's to remove.

## What the owner needs to do

These need the owner's own accounts and can't be done for them:

- Create a Google sign-in client (Google Cloud console) for `passport.codeoni.com`.
- Move the Cloudflare account to the Workers Paid plan ($5 a month).
- Onboard `codeoni.com` for email sending in Cloudflare (Email Service), which adds its DNS records. Check the domain's DMARC record first: if there is none, Cloudflare adds a strict one.
- Put the Google secret into the CodeOni Passport's settings. Email needs no secret.
- Add the Bingo dashboard address to Cloudflare Access.
- Approve each first deploy and the new public repo.

## Risks

1. **A guest's cookie is lost** (Safari may shorten cookie life in some cases; a player clears their browser). The guest loses their history. Signing in is the answer, and the app says so where a guest sees their stats.
2. **The exactly-once record and the room's self-delete interact.** A mistake loses games. It has its own test.
3. **Deleting an account must reach every game.** Each game has to offer the calls above.
4. **Email delivery.** A new Cloudflare sending account starts with a low daily quota that is not published, and a new sender's mail can land in spam. When sending fails the page says so and offers Google, which is shown first. Each email past the included 3,000 a month costs money; the 300-a-day ceiling bounds it.
5. **Thin queues.** With few players, ranked search may find nobody; the dashboard counts those searches.

## Left to the builder

- File layout in the codeoni-passport repo; it follows this repo's (`Source/`, `docs/`, MIT).
- Whether Google sign-in is hand-written or uses a small library, and the passkey library (SimpleWebAuthn is the expected choice).
- The exact shape of tickets and messages.
- Screen layout and wording, in the game's existing paper-drawn look. The accounts pages get a plain CodeOni look.
- The dashboard's layout and charts.
- Exact rate-limit numbers beyond those given.
