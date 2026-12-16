# Bingo: accounts, lobby, friends, ranking and stats — working notes

Research notes from 16 December 2026, behind the design in `docs/specs/2026-12-16-accounts-and-social-design.md`. Where the two differ, the design is right.

## Decided by the owner

- Anyone can play as a guest, as today, with no sign-up wall.
- An optional account is a CodeOni account, valid for every game on codeoni.com. Bingo is its first user.
- Sign-in: Google and email magic link. Passkeys if feasible.
- Wanted in Bingo: accounts, ranking, lobby, friends, game history, games played, head-to-head stats, overall stats.

## Proposed behaviour, waiting for the owner's check

- Guest: link games, the computer, casual quick match. Nothing recorded.
- Account: all of that plus ranked quick match, friends, history and stats.
- Computer games are never recorded (they run in the browser).
- Lobby: who is online, open tables, Casual and Ranked quick match, direct challenges.
- Ranking: chess-style rating; only Ranked quick-match games change it; leaderboard with your own position; leaving or timing out of a ranked game is a loss.
- Friends: add by username or from the result screen; accept; see online friends; challenge; block. Friends belong to the CodeOni account.
- History: every recorded game with opponent, result, date, how it ended, both final boards.
- Overall stats: played, wins, losses, draws, win rate, current and best streak, rating over time.
- Head-to-head: record against one opponent, on their profile.
- Account: unique username, display name, generated avatar, delete account and data.

## Research report: architecture

Two changes recommended to the first proposals:

1. No shared `.codeoni.com` session cookie. The session cookie belongs to passport.codeoni.com alone. Games get short-lived signed tickets from it and pass them in the WebSocket `join`/`hello` message.
2. Cloudflare's own email sending cannot deliver magic links on the free plan. Use Resend (free: 100 emails a day).

### Platform facts

| Fact | Status |
|---|---|
| D1 free: 10 databases, 500 MB each, 5 GB total, 5M rows read and 100k rows written a day, 50 queries per invocation, resets 00:00 UTC | Confirmed |
| Durable Objects free: 100k requests/day, 13,000 GB-s/day, SQLite 5M reads and 100k writes/day, 5 GB. Incoming WebSocket messages count 20:1. Hibernating objects are not billed for duration | Confirmed |
| Workers free: 100k requests/day, 10 ms CPU per request, 50 subrequests, 100 Workers per account | Confirmed |
| Cloudflare Email Sending on Free sends only to verified addresses in your own account. Paid ($5) includes 3,000/month, then $0.35 per 1,000 | Confirmed; unusable for magic links on Free |
| Resend free: 3,000/month, 100/day, 3 domains, no overage (sending stops) | Confirmed |
| Service bindings: same account; RPC through `WorkerEntrypoint`; no additional request fees; at most 32 Worker invocations per request | Confirmed. Works across repos because it binds by Worker name (inferred) |
| How a binding call counts against the Free 100k/day | Not confirmed |
| SimpleWebAuthn server v14.x supports Workers; `expectedOrigin` and `expectedRPID` accept arrays | Confirmed |
| WebAuthn RP ID `codeoni.com` works on every subdomain; cannot be changed later without breaking existing passkeys | Confirmed |
| Browsers send cookies on WebSocket upgrades; SameSite does not protect against sibling subdomains, so the server must check `Origin` | Confirmed |
| Safari ITP caps server-set cookies at 7 days when the responding server's IP differs from the site's; third-party blocking applies only cross-site, and bingo→accounts is same-site | Mostly confirmed |
| Lucia is deprecated; Arctic (OAuth) runs on Workers; Better Auth works with D1 through an adapter | Not confirmed |
| Ed25519 in Workers WebCrypto | Not confirmed (HMAC-SHA256 is the safe fallback) |
| Workers Rate Limiting binding on Free | Not confirmed |
| Google OAuth with only openid/email/profile needs no Google app verification | Not confirmed |

### Approaches

**A. Separate accounts Worker with signed tickets (recommended).**
- New public repo `accounts` on passport.codeoni.com with its own D1: sign-in pages, sessions, profile, friends, blocks.
- Session cookie `__Host-session`, host-only on passport.codeoni.com.
- A game calls `POST passport.codeoni.com/api/ticket` with `credentials:'include'` and gets a ticket signed for that game's audience, about 10 minutes long.
- The game Worker or Durable Object checks the ticket locally with a public key (or a per-game HMAC secret if Ed25519 is unavailable).
- Service-binding RPC only for data lookups: friends, blocks, profiles (Bingo → Accounts); deletion and export (Accounts → Bingo).
- Trade-offs: one more Worker and repo and one extra fetch per page load; the long-lived secret never reaches a game Worker or the site; no cross-site WebSocket hijacking risk because game sockets carry no auth cookie; sign-in is always a top-level visit to accounts, which sidesteps the ITP IP rule.

**B. Accounts inside the codeoni.com Worker.** Its D1 already has an `accounts` table with `kind='guest'` and a comment that a guest can later become a full account (`Source/worker/database.js`).
- Pros: one Worker fewer, reuses that table and the existing admin access, links site reactions naturally.
- Cons: auth in a private repo while game repos are public; auth shares an origin with blog and link pages; every site deploy also deploys auth.
- Same ticket model as A. A reasonable second choice.

**C. Shared library plus shared D1 in every game, with a `.codeoni.com` cookie.**
- Pros: no extra network hop.
- Cons: every game Worker can write identities and sessions; auth code copied and versioned per repo; coordinated migrations; the session secret reaches every subdomain; every game socket needs an Origin check.
- Not recommended.

**Library choice.** Better Auth covers Google, magic link, passkeys and cross-subdomain cookies, but is a large dependency against a 10 ms CPU budget and dictates the schema. Hand-rolling is small and matches the house style: sessions as a random token with its SHA-256 hash stored; Google via Arctic or about 60 lines of OAuth code flow with PKCE; passkeys via SimpleWebAuthn.

### Recommended design (A)

**Repos and components**
- `accounts` (new): the Worker, the accounts D1, sign-in and profile pages.
- `bingo`: adds a D1 `bingo`, a `Lobby` Durable Object, a service binding `ACCOUNTS`, a `TICKET_PUBLIC_KEY` variable.
- Resend sends from a subdomain such as `mail.codeoni.com`.

**Accounts D1 schema**
- `accounts(id TEXT PK random, handle TEXT UNIQUE COLLATE NOCASE, created, handle_changed, status 'active'|'banned')`
- `identities(provider 'google'|'email', subject, account_id, email, created, PK(provider,subject))`
- `passkeys(credential_id PK, account_id, public_key BLOB, counter, transports, label, created, last_used)`
- `sessions(token_hash PK, account_id, created, expires, last_seen)` — last_seen written at most once a day
- `login_tokens(token_hash PK, email, expires, used_at)`
- `challenges(id PK, account_id NULL, challenge, expires)` — WebAuthn
- `friend_requests(from_id, to_id, created, PK(from_id,to_id))`
- `friends(a, b, since, PK(a,b), CHECK(a<b))`
- `blocks(blocker, blocked, created, PK)`
- `limits(key PK, window_start, n)`

**Bingo D1 schema**
- `games(id TEXT PK, finished_at, word, mode 'casual'|'ranked', reason, winner_seat NULL, calls)`
- `game_players(game_id, seat, account_id NULL, opponent_id NULL, outcome 'win'|'loss'|'draw', rating_before NULL, rating_after NULL, PK(game_id,seat))` with indexes on `(account_id, finished_at)` and `(account_id, opponent_id)`
- `ratings(account_id PK, rating REAL, games INT, peak, updated)`
- `rated_pairs(a, b, day, n, PK(a,b,day))` — anti-collusion cap

**How the Room learns a verified account at join**
1. The app fetches a ticket.
2. It sends `{type:'join', name, secret, ticket?}`.
3. The Room checks the signature, `aud='bingo'` and `exp`, then stores `account` and `handle` on the Player. For account players the seat key becomes the account id, so a player can resume from another device.
4. Lobby-made rooms are reserved to two account ids, so someone else with the link can't take a seat.

Also add an `Origin` allowlist check on the socket upgrade; `index.ts` does not check it today.

**Writing a finished game exactly once**
- Each room gets a random `uid` at create, because codes are reused after deletion. Game id = `uid:round`.
- On finish, the Room puts the record into an outbox key in its own storage in the same save.
- It sends the record to D1 as one batch with `INSERT … ON CONFLICT DO NOTHING` and clears the outbox only on success.
- On failure the alarm retries. The 24-hour self-delete waits until the outbox is empty.
- Recorded: any game with at least one account (a guest shows as "Guest" with a null id). This differs from the first proposal of account-vs-account only. Head-to-head covers account pairs only. Computer games are never recorded.

**Stats as queries, not aggregates.** Games played, W/L/D and head-to-head are `GROUP BY outcome` over `game_players` using the indexes. Maintain only `ratings`, plus a leaderboard query on it. A finished game costs about 10 D1 row writes, so about 10k games a day before limits.

**Rating**
- Elo starting at 1200; K = 40 for the first 20 games, then 24; a draw scores 0.5.
- Hide the number until 10 games.
- Only ranked-queue rooms are rated, and only their first round; rematches there are casual.
- A given pair is rated at most 3 times per UTC day.
- The Room hands ranked results to the Lobby by RPC. The Lobby is single-threaded, so it is the only rating writer; it writes the change in the same idempotent batch, keyed by game id.

**Lobby Durable Object**
- One instance, `idFromName('lobby')`, hibernating sockets.
- First message `hello{ticket?, name}`. Guests may join casual play only.
- Socket attachment `{account, handle, rating, status}`.
- `setWebSocketAutoResponse` handles ping/pong without waking the object.
- SQLite holds only the queue and challenges `(id, from, to NULL=open, settings, expires)`. Presence is rebuilt from `getWebSockets()`, so it costs no writes.
- Matchmaking runs on enqueue plus an alarm set only while the queue is non-empty. The rating window widens every 10 seconds.
- On a match, the Lobby creates a reserved room through `ROOMS` and pushes the code to both players.
- Friend lists and blocks come from `ACCOUNTS.friendsOf(id)` at hello and are cached in memory. Presence changes go only to online friends.

**Friends**
- Requests by exact handle only; no searchable directory. At most 20 pending outgoing requests.
- Accepting creates a canonical `(a<b)` row.
- A block removes the friendship and hides the blocked player everywhere, including the queue.
- Invites are Lobby challenges addressed to a friend; they expire after 2 minutes.

**Guest to account**
- Guest play unchanged; nothing is claimed after the fact.
- Signing in opens passport.codeoni.com with `?return=` (allowlisted origins only), then sends the player back.
- A seat taken as a guest stays a guest for that room.

**Deletion and export**
- Accounts deletes its rows, then calls `BINGO.forgetAccount(id)`.
- Bingo deletes `ratings` and nulls `account_id`/`opponent_id`; opponents see "Deleted player".
- Export: accounts data plus `BINGO.exportAccount(id)` in one JSON download.
- The handle is held for 90 days.

**Abuse controls**
- Magic links: 3 per email per hour, 10 per IP per hour, global ceiling 80 a day. Tokens single-use, 15 minutes, hash stored. The link opens a page with a "Sign in" button that POSTs, so email scanners can't use up the token.
- Handles: 3–20 characters `[a-z0-9_]`, case-insensitive; reserved words; a small offensive-word blocklist; one change every 30 days.
- Ticket and friend-request limits per account; challenges limited per minute in the Lobby.
- Passkeys: RP ID `codeoni.com`, decided now because it can't change. A passkey is added after a first Google or email sign-in, so email stays the recovery path.

### Risks

1. Resend's 100/day cap. Google should be the main path; the fallback is $5 Workers Paid, which unlocks Cloudflare email.
2. Ranked play: collusion and thin queues. Bingo is mostly luck, so ratings will cluster.
3. Room and Lobby share the Durable Object budget of 100k writes and 100k requests a day.
4. Previews on workers.dev are not same-site with accounts, so sign-in can't work there. Previews and local dev need a fake-ticket dev mode and must never write to the live D1.
5. The outbox and the 24-hour self-delete interact; a bug there loses results.
6. Deletion has to reach every future game, so each game must implement `forgetAccount`.
7. The README says there are no accounts, and the app will store email addresses. Needs a privacy note.

### Build order

| Phase | Ships | Test |
|---|---|---|
| 0 | Origin check, room `uid`, `account` field in `shared/` | Existing live test plus a bad-Origin case |
| 1 | Accounts: Google and magic link, handle, sessions, tickets, sign-out, delete; Bingo shows the signed-in handle and resumes the seat across devices | Unit tests for tickets and limits; sign in on two browsers |
| 2 | Bingo D1, outbox, profile with history, stats and head-to-head | Live test: exactly one row per game, including after a forced D1 failure |
| 3 | Passkeys (optional, any time after phase 1) | Register and sign in on Chrome and Safari |
| 4 | Friends and blocks | RPC tests |
| 5 | Lobby: presence, challenges and invites, casual quick match | Live test with two sockets |
| 6 | Ranked queue, Elo, leaderboard, pair cap | Pure Elo tests in `shared/`; live ranked game |

### Sources

- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/email-service/platform/limits/
- https://developers.cloudflare.com/email-service/platform/pricing/
- https://resend.com/pricing
- https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/
- https://simplewebauthn.dev/docs/packages/server
- https://web.dev/articles/webauthn-rp-id
- https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet
- https://webkit.org/blog/11338/cname-cloaking-and-web-privacy/

## Next steps

1. Owner checks the proposed behaviour above.
2. Owner picks the build approach (A recommended).
3. Write the design doc, get it approved, then plan and build phase by phase.
