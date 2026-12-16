# Phase 1: CodeOni Passport Implementation Plan

> Note: the service was named "accounts" while it was being built and is now CodeOni Passport (repo and Worker `codeoni-passport`, at `passport.codeoni.com`).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new CodeOni Passport at `passport.codeoni.com` gives every player a guest account when they start or join a game, lets them sign in with Google or an email magic link, and hands games short-lived signed tickets; Bingo checks those tickets, keys a seat by account, and shows the player who they are.

**Architecture:** Two codebases. `D:\Code\GitHub\codeoni-passport` (new) is a TypeScript Worker with its own D1 database; it owns sessions (a host-only cookie on passport.codeoni.com), sign-in pages and ticket signing with an Ed25519 private key. Bingo (`D:\Code\GitHub\bingo-nxn`) fetches a ticket from the browser with `credentials: 'include'`, sends it in `join`, and the room verifies it with the public key and a byte-identical copy of the codeoni-passport repo's `ticket-verify.ts`. With no ticket, a seat falls back to today's browser secret.

**Tech Stack:** TypeScript 5.9, Cloudflare Workers, D1, Durable Objects, WebCrypto Ed25519, Vitest (+ `@cloudflare/vitest-plugin` in the codeoni-passport repo), Cloudflare Email Service (the `send_email` Worker binding; needs the Workers Paid plan), Google OAuth 2.0 code flow with PKCE, React 19 (Bingo app), Node 22 for live tests.

**Spec:** `D:\Code\GitHub\bingo-nxn\docs\specs\2026-12-16-accounts-and-social-design.md`. Phase 0 (`docs/plans/2026-12-16-phase-0-groundwork.md`) must be merged into Bingo's `main` first: it provides `PlayerAccount`, `Player.account`, `PlayerState.account`, `join(..., account)` and `ticket?` on the join message.

## Global Constraints

- Branches: codeoni-passport repo `features/accounts-service`; Bingo `features/sign-in` (cut from `main` after phase 0 is merged). No commits to `main` except the codeoni-passport repo's empty root commit in Task 1 (a pull request needs a base).
- Commit messages: `feat:` / `fix:` / `chore:` / `docs:` + plain lowercase sentence. No tool or AI attribution in commits, code, comments, docs or PR text.
- House style: small single-purpose files, plain-language comments saying *why*, vitest for units, a live `.mjs` test against a running copy.
- Accounts repo layout: `README.md`, `LICENSE` (MIT, "Copyright (c) 2026 CodeOni", same text as Bingo's), `.gitignore` (copy Bingo's), `wrangler.jsonc`, `docs/architecture.md`, `Source/` (package, configs, `worker/`, `shared/`, `migrations/`, `scripts/`, `tests/`).
- Dependencies, codeoni-passport repo: devDependencies only — `typescript`, `@cloudflare/workers-types`, `vitest`, `@cloudflare/vitest-plugin` (runs tests inside the real Workers runtime with a real local D1, so SQL and Ed25519 are tested where they run). Install the plugin first and pin `vitest` to the range its peer dependency names. No runtime dependencies: Google sign-in, sessions and tickets are hand-written, and email goes through Cloudflare's own binding. Bingo: no new dependencies.
- **Ticket format (pinned; Ed25519 confirmed):** Cloudflare's Web Crypto page lists standard `Ed25519` (Secure Curves) for sign/verify, generateKey, importKey and exportKey (checked 16 Dec 2026). Its key formats are not listed, so keys are JWK and Task 2's tests, which run in workerd, prove JWK import there; Node 22 runs Bingo's unit tests and supports the same. A ticket is a compact JWT: `base64url(header).base64url(payload).base64url(signature)`, header exactly `{"alg":"EdDSA","typ":"JWT"}`, signed over the ASCII of the first two parts.
- **Ticket claims, in this order:** `iss` = `"https://passport.codeoni.com"`, `aud` (game name, `"bingo"`), `sub` (account id), `kind` (`"guest"` | `"full"`), `name` (display name), `handle` (string or `null`), `iat`, `exp` (seconds; `exp = iat + 600`), `merged_from` (only present when set). Valid iff signature verifies, `alg` is `EdDSA`, `iss` and `aud` match, `exp * 1000 > now`, `iat * 1000 <= now + 60000`, and `sub`, `kind`, `name` have the right types.
- **Times:** D1 columns hold milliseconds since 1970 (`Date.now()`); ticket `iat`/`exp` are seconds.
- **Account ids:** `crypto.randomUUID()`.
- **Cookies:** on `https:` the names are `__Host-session` and `__Host-oauth`, with `Path=/; HttpOnly; Secure; SameSite=Lax`; on `http:` (local only) `dev-session` and `dev-oauth`, same flags without `Secure`. Session cookie `Max-Age=34560000` (400 days); oauth cookie `Max-Age=600`. The cookie holds 32 random bytes as 64 hex characters; D1 stores only its SHA-256 hex.
- **Env (accounts):** `DB: D1Database`; `TICKET_PRIVATE_KEY` (secret, private JWK as JSON text); `GOOGLE_CLIENT_ID` (var, may be empty); `GOOGLE_CLIENT_SECRET` (secret, optional); `EMAIL` (optional `send_email` binding to Cloudflare Email Service, declared in `wrangler.jsonc` from Task 9; there is no email key or secret); `MAIL_FROM` (var, the bare sender address `"no-reply@mail.codeoni.com"`; the display name "CodeOni" is set in code because the binding takes `{ email, name }`); `DEV_MODE` (only in `.dev.vars`, `"yes"`). (Tasks 1–8 built `RESEND_API_KEY?` and `MAIL_FROM = "CodeOni <no-reply@mail.codeoni.com>"`; Task 9 replaces them.)
- **Env (Bingo):** `TICKET_PUBLIC_KEY` (var, public JWK as JSON text; `""` until the owner's key exists).
- **Development mode** is on only when `DEV_MODE === "yes"` **and** the request host is `localhost`, `127.0.0.1` or `[::1]`. It adds: a "sign in without email" form, magic links printed to the console instead of sent (local `wrangler dev` only simulates the email binding anyway: it logs and saves the message but delivers nothing, and we never set `remote: true`), and local `http://` origins accepted for CORS and return addresses. Local `wrangler dev` uses a local D1, so it never writes to the live database. A dev key pair is committed in `Source/tests/dev-ticket-key.json` in both repos and is never trusted live (the live key is a secret, set by the owner). Bingo previews on workers.dev get no `TICKET_PUBLIC_KEY` and no accounts address, so they play as today and show no notice (nothing is expected to be recorded there).
- **Allowed game origins:** `{ bingo: ['https://bingo.codeoni.com'] }`; in development mode any `http://` origin on a local host, for any audience.
- **Return addresses:** absolute `https:` URLs whose host is `codeoni.com` or ends with `.codeoni.com`, with no user or password part; in development mode also `http:` URLs on a local host. Anything else becomes `/account`.
- **Rate limits** (fixed windows aligned to the window size, e.g. a UTC hour or UTC day): magic link 3 per email per hour, 10 per IP per hour, 300 per day in total (Workers Paid includes 3,000 emails a month, then $0.35 per 1,000; 300 a day caps a month at about 9,300, so the worst-case extra cost is about $2.20 a month while leaving room to grow; Google sign-in costs nothing and is not counted; Cloudflare also applies its own account daily quota, which starts low and is not published); tickets 120 per account per hour; new guests 20 per IP per hour. Limit keys hash emails and IPs (SHA-256 hex); no raw email or IP is stored in `limits`.
- **Usernames:** 3–20 of `a-z 0-9 _`, stored lowercase, unique case-insensitively; reserved: `admin administrator codeoni guest support help root system moderator mod staff official bingo accounts api null undefined deleted former_guest me you`; a blocklist of about 20 common English profanities and slurs matched as substrings; one change every 30 days (the first choice counts); a deleted account's handle is held 90 days.
- Display names: trimmed, at most 20 characters, empty → `"Player"`.
- The daily guest-lapse sweep, `BINGO.forgetAccount` / `mergeAccount` / `exportAccount`, friends, blocks and passkeys are **not** in this phase.
- Secrets (Google, signing key) and the email sending domain are set up by the owner. Every task is testable without them: dev mode, the committed dev key, and injected `fetch` and `sendEmail`.

## Review Focus

- The post-sign-in redirect from a form POST to a game on another subdomain: Chrome applies CSP `form-action` to redirects after a form, so `form-action 'self'` alone would strand players on passport.codeoni.com. Test in Task 4.
- Hostile return addresses (`https://codeoni.com.evil.example`, `//evil.example`, `https://evil.example/?a=.codeoni.com`, `https://x@evil.example`, `javascript:alert(1)`, `http://bingo.codeoni.com`) must all become `/account`. Test in Task 4.
- The same email through Google and through a magic link, differing only in letter case, must reach one account. Test in Task 8.
- A magic link opened by an email scanner (a GET) must not use it up, and a second press of "Sign in" must fail cleanly. Test in Task 9.
- A player who took a seat without a ticket (accounts unreachable) and reconnects from the same browser with a ticket must get their own seat back, not the free one, which would seat them against themselves. Test in Task 14.

---

## Part 1: the CodeOni Passport (`D:\Code\GitHub\codeoni-passport`, branch `features/accounts-service`)

### Task 1: The repository, Worker config and schema

**Files:**
- Create: `README.md`, `LICENSE`, `.gitignore`, `wrangler.jsonc`, `.dev.vars.example` (filled in Task 2), `docs/architecture.md` (skeleton; filled in Task 12)
- Create: `Source/package.json`, `Source/tsconfig.json`, `Source/vitest.config.ts`, `Source/tests/apply-migrations.ts`, `Source/tests/env.d.ts`
- Create: `Source/migrations/0001_accounts.sql`
- Create: `Source/worker/env.ts`, `Source/worker/index.ts` (stub)
- Test: `Source/tests/schema.test.ts`

**Interfaces:**
- Produces: `interface Env` in `Source/worker/env.ts` with exactly the accounts bindings in Global Constraints.
- Produces: tests import `env` from `cloudflare:workers` and get a migrated `env.DB`; `env.TEST_MIGRATIONS` is applied by `tests/apply-migrations.ts` (a vitest `setupFiles` entry calling `applyD1Migrations(env.DB, env.TEST_MIGRATIONS)` from `cloudflare:test`).
- Produces: the tables below, used by every later task.

- [ ] **Step 1: Start the repository**

```bash
mkdir D:/Code/GitHub/codeoni-passport && cd D:/Code/GitHub/codeoni-passport
git init -b main
git commit --allow-empty -m "chore: start the repository"
git checkout -b features/accounts-service
```

- [ ] **Step 2: Write `wrangler.jsonc`**

`name: "codeoni-passport"`, `main: "Source/worker/index.ts"`, `compatibility_date: "2026-06-01"`, `routes: [{ "pattern": "passport.codeoni.com", "custom_domain": true }]`, `workers_dev: false` (a workers.dev copy could never share the cookie with games), `d1_databases: [{ "binding": "DB", "database_name": "accounts", "database_id": "00000000-0000-0000-0000-000000000000", "migrations_dir": "Source/migrations" }]` (comment: the real id is pasted in at the first deploy; local runs ignore it), `vars: { "MAIL_FROM": "CodeOni <no-reply@mail.codeoni.com>", "GOOGLE_CLIENT_ID": "" }`. Comment each block in plain language as Bingo's file does.

- [ ] **Step 3: Write `Source/package.json`** — `"name": "codeoni-passport"`, `"private": true`, `"type": "module"`, scripts `"test": "vitest run"`, `"typecheck": "tsc --noEmit"`. Install the devDependencies named in Global Constraints. `tsconfig.json`: as Bingo's `tsconfig.worker.json` but `include: ["worker", "shared", "tests", "scripts"]`, `resolveJsonModule: true`, `types: ["@cloudflare/workers-types", "@cloudflare/vitest-plugin/types"]` (use the types entry the plugin documents).

- [ ] **Step 4: Write `Source/vitest.config.ts`** — `defineConfig` from `vitest/config` with `plugins: [cloudflareTest({ wrangler: { configPath: '../wrangler.jsonc' }, miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations('./migrations'), TICKET_PRIVATE_KEY: <privateKey from tests/dev-ticket-key.json as JSON text>, DEV_MODE: 'yes' } } })]`, `test.setupFiles: ['./tests/apply-migrations.ts']`. If option names differ in the installed plugin version, follow the D1 recipe in the workers-sdk repository; the bindings and their values are what matter. (`dev-ticket-key.json` arrives in Task 2; until then pass `TICKET_PRIVATE_KEY: ''`.)

- [ ] **Step 5: Write the failing test** `Source/tests/schema.test.ts`

```ts
it('has the phase 1 tables and no others of ours', async () => {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' AND name != 'd1_migrations' ORDER BY name").all();
  expect(results.map((row) => row.name)).toEqual(['accounts', 'held_handles', 'identities', 'limits', 'login_tokens', 'sessions']);
});
it('treats usernames as the same whatever their case', async () => {
  const insert = (id: string, handle: string) => env.DB.prepare("INSERT INTO accounts (id, kind, handle, display_name, created, last_seen) VALUES (?, 'full', ?, 'x', 1, 1)").bind(id, handle).run();
  await insert('a', 'ann');
  await expect(insert('b', 'ANN')).rejects.toThrow();
});
```

Run: `cd Source && npx vitest run tests/schema.test.ts` — Expected: FAIL (no tables).

- [ ] **Step 6: Write `Source/migrations/0001_accounts.sql`**

```sql
-- Players. A guest has no handle; a full account picks one after its first sign-in.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('guest', 'full')),
  handle TEXT UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  created INTEGER NOT NULL,
  upgraded INTEGER,
  last_seen INTEGER NOT NULL,
  handle_changed INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned'))
);
-- Ways into a full account. For 'email' the subject is the lowercased address.
CREATE TABLE identities (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'email')),
  subject TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  email TEXT NOT NULL COLLATE NOCASE,
  created INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_email ON identities(email);
CREATE INDEX identities_account ON identities(account_id);
-- Signed-in browsers. Only a hash of the cookie's secret is kept.
-- merged_from: the guest this browser was before it signed into an existing account; tickets name it.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  merged_from TEXT
);
CREATE INDEX sessions_account ON sessions(account_id);
CREATE TABLE login_tokens (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL, used_at INTEGER);
CREATE TABLE held_handles (handle TEXT PRIMARY KEY COLLATE NOCASE, until INTEGER NOT NULL);
CREATE TABLE limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, n INTEGER NOT NULL);
```

(`sessions.merged_from` is the one column beyond the design's list; it is how "the next ticket names the guest id it replaced".)

- [ ] **Step 7: Stub `Source/worker/index.ts`** — default export whose `fetch` answers every request `404 Not found.`; `env.ts` as in Interfaces.

- [ ] **Step 8: Run** `cd Source && npx vitest run && npx tsc --noEmit` — Expected: PASS, no type errors.

- [ ] **Step 9: README and LICENSE** — README: what the service is (one CodeOni account for every game; guests made automatically; Google and email sign-in; games get short-lived signed tickets), the table of folders, "Run it locally" (`cp .dev.vars.example .dev.vars`, `npx wrangler dev --port 8789`), "Tests", "Deploy" (owner's), and "What it keeps" (email for full accounts, username, display name; no analytics). Keep it the length of Bingo's README.

- [ ] **Step 10: Commit** — `git add -A && git commit -m "chore: set up the CodeOni Passport and its database"`

---

### Task 2: Signed tickets

**Files:**
- Create: `Source/shared/ticket-verify.ts` (the file every game copies verbatim)
- Create: `Source/worker/ticket-sign.ts`
- Create: `Source/scripts/make-ticket-key.mjs`, `Source/scripts/make-ticket-vector.mjs`
- Create: `Source/tests/dev-ticket-key.json`, `Source/shared/ticket-vector.json`
- Modify: `.dev.vars.example`, `Source/vitest.config.ts` (real `TICKET_PRIVATE_KEY`)
- Test: `Source/tests/ticket.test.ts`

**Interfaces:**
- Produces, `Source/shared/ticket-verify.ts` (imports nothing; runs in Workers and Node 22):
  - `export const TICKET_ISSUER = 'https://passport.codeoni.com'`
  - `export interface TicketClaims { iss: string; aud: string; sub: string; kind: 'guest' | 'full'; name: string; handle: string | null; iat: number; exp: number; merged_from?: string }`
  - `export function verifyTicket(ticket: unknown, publicKeyJwk: string | undefined, audience: string, now: number): Promise<TicketClaims | null>` — never throws; `null` for anything not valid per Global Constraints, for a ticket longer than 4096 characters, or an empty/absent key.
  - `export function base64UrlEncode(bytes: Uint8Array): string`, `export function base64UrlDecode(text: string): Uint8Array`
- Produces, `Source/worker/ticket-sign.ts`:
  - `export const TICKET_SECONDS = 600`
  - `export function ticketClaims(account: { id: string; kind: 'guest' | 'full'; display_name: string; handle: string | null }, audience: string, now: number, mergedFrom: string | null): TicketClaims` — builds claims in the pinned order; omits `merged_from` when null.
  - `export function signTicket(claims: TicketClaims, privateKeyJwk: string): Promise<string>`
- Produces: `Source/tests/dev-ticket-key.json` = `{ "privateKey": JWK, "publicKey": JWK }` (local runs only); `Source/shared/ticket-vector.json` = `{ "publicKey": JWK, "now": 1800000300000, "ticket": string, "claims": TicketClaims }` with claims `{ iss: TICKET_ISSUER, aud: 'bingo', sub: 'test-account', kind: 'full', name: 'Test Player', handle: 'test_player', iat: 1800000000, exp: 1800000600, merged_from: 'test-guest' }`. Bingo copies the verify file, the vector and the key file in Task 13.

- [ ] **Step 1: Make the dev key and the vector**

`make-ticket-key.mjs`: Node WebCrypto `generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])`, export both as JWK, print `{ privateKey, publicKey }` as JSON. Run it once: `node scripts/make-ticket-key.mjs > tests/dev-ticket-key.json`. The owner runs the same script for the live key (Owner steps).
`make-ticket-vector.mjs`: reads `tests/dev-ticket-key.json`, signs the vector claims above with Node WebCrypto independently of `ticket-sign.ts` (header and payload via `JSON.stringify` in the pinned key order), writes `shared/ticket-vector.json`. Run it once.
Put the private JWK on one line into `.dev.vars.example` as `TICKET_PRIVATE_KEY=...`, plus `DEV_MODE=yes`, with a comment that this key is for local runs only. Point `vitest.config.ts` at it.

- [ ] **Step 2: Write the failing tests** `Source/tests/ticket.test.ts` (these run inside workerd)

```ts
const NOW = vector.now;
it('accepts the shared test vector', async () =>
  expect(await verifyTicket(vector.ticket, JSON.stringify(vector.publicKey), 'bingo', NOW)).toEqual(vector.claims));
it('signs the vector byte for byte (Ed25519 is deterministic, claim order is fixed)', async () =>
  expect(await signTicket(vector.claims, JSON.stringify(devKey.privateKey))).toBe(vector.ticket));
it('round-trips a guest with no merge, and leaves merged_from out', async () => {
  const claims = ticketClaims({ id: 'g1', kind: 'guest', display_name: 'Ann', handle: null }, 'bingo', NOW, null);
  expect(claims).toEqual({ iss: TICKET_ISSUER, aud: 'bingo', sub: 'g1', kind: 'guest', name: 'Ann', handle: null, iat: 1800000300, exp: 1800000900 });
  const ticket = await signTicket(claims, JSON.stringify(devKey.privateKey));
  expect(await verifyTicket(ticket, JSON.stringify(devKey.publicKey), 'bingo', NOW)).toEqual(claims);
});
it('refuses another game, an expired ticket, one from the future, and a tampered one', async () => {
  const key = JSON.stringify(vector.publicKey);
  expect(await verifyTicket(vector.ticket, key, 'dink', NOW)).toBeNull();
  expect(await verifyTicket(vector.ticket, key, 'bingo', 1800000600000)).toBeNull();
  expect(await verifyTicket(vector.ticket, key, 'bingo', 1800000000000 - 61000)).toBeNull();
  const [h, p, s] = vector.ticket.split('.');
  const forged = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ ...vector.claims, sub: 'someone-else' })));
  expect(await verifyTicket([h, forged, s].join('.'), key, 'bingo', NOW)).toBeNull();
});
it('refuses junk without throwing', async () => {
  const key = JSON.stringify(vector.publicKey);
  for (const junk of [undefined, null, 42, '', 'a.b', 'a.b.c', 'x'.repeat(5000)]) expect(await verifyTicket(junk, key, 'bingo', NOW)).toBeNull();
  expect(await verifyTicket(vector.ticket, '', 'bingo', NOW)).toBeNull();
  expect(await verifyTicket(vector.ticket, undefined, 'bingo', NOW)).toBeNull();
});
it('refuses a ticket whose header names another algorithm', async () => {
  const [, p, s] = vector.ticket.split('.');
  const none = base64UrlEncode(new TextEncoder().encode('{"alg":"none","typ":"JWT"}'));
  expect(await verifyTicket([none, p, s].join('.'), JSON.stringify(vector.publicKey), 'bingo', NOW)).toBeNull();
});
```

Run: `cd Source && npx vitest run tests/ticket.test.ts` — Expected: FAIL (modules missing).

- [ ] **Step 3: Implement** both modules. `crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['verify' | 'sign'])`, cache the imported key per JWK text in a module-level `Map`. Head `ticket-verify.ts` with a comment: "Copied verbatim into every CodeOni game. Change it here first, then copy; `ticket-vector.json` must still pass in both places." If workerd refuses JWK import for Ed25519 (the test above fails on import), switch both keys to `pkcs8`/`spki` base64url text and record that in the PR; nothing else changes.

- [ ] **Step 4: Run** `npx vitest run tests/ticket.test.ts` — Expected: PASS. This is the proof that Ed25519 works in workerd.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: sign tickets with ed25519 and share the check games use"`

---

### Task 3: Rate limits

**Files:**
- Create: `Source/worker/limits.ts`
- Test: `Source/tests/limits.test.ts`

**Interfaces:**
- Produces:
  - `export const HOUR = 3_600_000, DAY = 86_400_000`
  - `export const LIMITS = { magicPerEmail: { max: 3, window: HOUR }, magicPerIp: { max: 10, window: HOUR }, magicPerDay: { max: 80, window: DAY }, ticketsPerAccount: { max: 120, window: HOUR }, guestsPerIp: { max: 20, window: HOUR } } as const`
  - `export function hit(db: D1Database, key: string, limit: { max: number; window: number }, now: number): Promise<boolean>` — counts this request; `true` when it is within the limit. One `INSERT … ON CONFLICT(key) DO UPDATE … RETURNING n` statement; the window starts at `now - now % window`.
  - `export function sha256Hex(text: string): Promise<string>` (used for limit keys here and token hashes in Task 5).

- [ ] **Step 1: Write the failing tests**

```ts
const limit = { max: 3, window: HOUR };
const T = 10 * HOUR; // the start of an hour
it('allows up to the limit in one window, then refuses', async () => {
  for (let i = 0; i < 3; i++) expect(await hit(env.DB, 'k1', limit, T + i)).toBe(true);
  expect(await hit(env.DB, 'k1', limit, T + 10)).toBe(false);
});
it('starts again in the next window', async () => {
  for (let i = 0; i < 4; i++) await hit(env.DB, 'k2', limit, T + i);
  expect(await hit(env.DB, 'k2', limit, T + HOUR)).toBe(true);
});
it('keeps keys apart', async () => {
  for (let i = 0; i < 4; i++) await hit(env.DB, 'k3', limit, T);
  expect(await hit(env.DB, 'k4', limit, T)).toBe(true);
});
it('hashes text to 64 hex characters', async () => expect(await sha256Hex('a')).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb'));
```

- [ ] **Step 2: Run** `npx vitest run tests/limits.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `limits.ts` per Interfaces.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -am "feat: count requests against fixed-window limits"` (add the new files first).

---

### Task 4: Addresses, cookies and page headers

**Files:**
- Create: `Source/worker/http.ts`
- Test: `Source/tests/http.test.ts`

**Interfaces:**
- Produces, `Source/worker/http.ts` (pure; no D1):
  - `isLocal(url: URL): boolean` — hostname in `localhost`, `127.0.0.1`, `[::1]`.
  - `isDevMode(env: Pick<Env, 'DEV_MODE'>, url: URL): boolean`
  - `GAME_ORIGINS: Record<string, readonly string[]>` = `{ bingo: ['https://bingo.codeoni.com'] }`
  - `gameOriginAllowed(origin: string | null, audience: string, dev: boolean): boolean`
  - `corsHeaders(origin: string): Record<string, string>` — `Access-Control-Allow-Origin: origin`, `Access-Control-Allow-Credentials: true`, `Access-Control-Allow-Methods: POST`, `Access-Control-Allow-Headers: Content-Type`, `Access-Control-Max-Age: 600`, `Vary: Origin`.
  - `safeReturn(input: string | null, dev: boolean): string` — rules in Global Constraints; fallback `'/account'`.
  - `cookieName(url: URL, base: 'session' | 'oauth'): string`
  - `readCookie(request: Request, name: string): string | null`
  - `setCookie(url: URL, base: 'session' | 'oauth', value: string, maxAgeSeconds: number): string` (a `Set-Cookie` value); `clearCookie(url: URL, base: 'session' | 'oauth'): string` (`Max-Age=0`).
  - `formPostAllowed(request: Request): boolean` — method is POST and `Origin` equals the request URL's origin (sibling subdomains are same-site, so `SameSite=Lax` alone does not stop them).
  - `clientIp(request: Request): string` — `CF-Connecting-IP`, else `'local'`.
  - `pageHeaders(dev: boolean): Record<string, string>` — `Content-Type: text/html; charset=utf-8`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self' https://codeoni.com https://*.codeoni.com[ http://localhost:* http://127.0.0.1:*]; frame-ancestors 'none'; base-uri 'none'` (bracketed part only in dev), `Referrer-Policy: no-referrer` (a magic-link page must not leak its token), `X-Content-Type-Options: nosniff`.

- [ ] **Step 1: Write the failing tests**

```ts
it('takes only CodeOni https addresses as return addresses', () => {
  expect(safeReturn('https://bingo.codeoni.com/r/abc234', false)).toBe('https://bingo.codeoni.com/r/abc234');
  expect(safeReturn('https://codeoni.com/', false)).toBe('https://codeoni.com/');
  for (const bad of ['https://codeoni.com.evil.example/', '//evil.example', 'https://evil.example/?a=.codeoni.com', 'https://x@evil.example', 'https://x:y@bingo.codeoni.com/', 'javascript:alert(1)', 'http://bingo.codeoni.com/', 'http://127.0.0.1:8788/', '', null])
    expect(safeReturn(bad, false)).toBe('/account');
});
it('takes local addresses only in development mode', () => expect(safeReturn('http://127.0.0.1:8788/r/abc234', true)).toBe('http://127.0.0.1:8788/r/abc234'));
it('allows only each game its own origin, plus local ones in development', () => {
  expect(gameOriginAllowed('https://bingo.codeoni.com', 'bingo', false)).toBe(true);
  expect(gameOriginAllowed('https://dink.codeoni.com', 'bingo', false)).toBe(false);
  expect(gameOriginAllowed('https://bingo.codeoni.com', 'dink', false)).toBe(false);
  expect(gameOriginAllowed(null, 'bingo', false)).toBe(false);
  expect(gameOriginAllowed('http://127.0.0.1:8788', 'bingo', false)).toBe(false);
  expect(gameOriginAllowed('http://127.0.0.1:8788', 'bingo', true)).toBe(true);
});
it('is in development mode only when asked and local', () => {
  expect(isDevMode({ DEV_MODE: 'yes' }, new URL('http://127.0.0.1:8789/'))).toBe(true);
  expect(isDevMode({ DEV_MODE: 'yes' }, new URL('https://passport.codeoni.com/'))).toBe(false);
  expect(isDevMode({}, new URL('http://localhost:8789/'))).toBe(false);
});
it('names and flags cookies by scheme', () => {
  const live = new URL('https://passport.codeoni.com/');
  expect(setCookie(live, 'session', 'abc', 34560000)).toBe('__Host-session=abc; Path=/; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax');
  expect(setCookie(new URL('http://127.0.0.1:8789/'), 'session', 'abc', 10)).toBe('dev-session=abc; Path=/; Max-Age=10; HttpOnly; SameSite=Lax');
  expect(readCookie(new Request(live, { headers: { Cookie: 'a=1; __Host-session=abc' } }), '__Host-session')).toBe('abc');
});
it('accepts a form post only from its own origin', () => {
  const post = (origin: string | null) => new Request('https://passport.codeoni.com/sign-out', { method: 'POST', headers: origin ? { Origin: origin } : {} });
  expect(formPostAllowed(post('https://passport.codeoni.com'))).toBe(true);
  expect(formPostAllowed(post('https://bingo.codeoni.com'))).toBe(false);
  expect(formPostAllowed(post(null))).toBe(false);
});
it('lets a form send the player back to a game subdomain', () =>
  expect(pageHeaders(false)['Content-Security-Policy']).toContain("form-action 'self' https://codeoni.com https://*.codeoni.com;"));
```

- [ ] **Step 2: Run** `npx vitest run tests/http.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `http.ts` per Interfaces.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: check origins, return addresses and cookies"` (after `git add`).

---

### Task 5: Sessions and guest accounts

**Files:**
- Create: `Source/worker/sessions.ts`, `Source/worker/accounts.ts`
- Test: `Source/tests/sessions.test.ts`

**Interfaces:**
- Consumes: `sha256Hex` (Task 3).
- Produces, `Source/worker/accounts.ts`:
  - `export interface AccountRow { id: string; kind: 'guest' | 'full'; handle: string | null; display_name: string; created: number; upgraded: number | null; last_seen: number; handle_changed: number | null; status: 'active' | 'banned' }`
  - `export const NAME_MAX_LENGTH = 20`
  - `export function cleanDisplayName(input: unknown): string` — trimmed, cut to 20, empty → `'Player'`.
  - `export function createGuest(db: D1Database, name: unknown, now: number): Promise<AccountRow>`
  - `export function setDisplayName(db: D1Database, id: string, name: unknown): Promise<void>`
  - `export function getAccount(db: D1Database, id: string): Promise<AccountRow | null>`
- Produces, `Source/worker/sessions.ts`:
  - `export const SESSION_DAYS = 400`
  - `export function newSecret(): string` — 32 random bytes, hex.
  - `export interface Session { tokenHash: string; account: AccountRow; mergedFrom: string | null }`
  - `export function createSession(db: D1Database, accountId: string, now: number, mergedFrom?: string | null): Promise<string>` — returns the cookie token.
  - `export function findSession(db: D1Database, token: string | null, now: number): Promise<Session | null>` — `null` for no token, unknown, expired, or missing account; writes `last_seen` on the session and the account only when the stored value is a day or more old.
  - `export function endSession(db: D1Database, token: string | null): Promise<void>`

- [ ] **Step 1: Write the failing tests**

```ts
const T = 1_800_000_000_000;
it('makes a guest with a cleaned display name', async () => {
  const guest = await createGuest(env.DB, '  Ann  ', T);
  expect(guest).toMatchObject({ kind: 'guest', handle: null, display_name: 'Ann', created: T, last_seen: T, status: 'active' });
  expect((await createGuest(env.DB, '', T)).display_name).toBe('Player');
  expect((await createGuest(env.DB, 'x'.repeat(50), T)).display_name).toHaveLength(20);
});
it('finds a session by its token and stores only a hash', async () => {
  const guest = await createGuest(env.DB, 'Ann', T);
  const token = await createSession(env.DB, guest.id, T);
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  expect((await findSession(env.DB, token, T + 1))!.account.id).toBe(guest.id);
  const stored = await env.DB.prepare('SELECT token_hash FROM sessions WHERE account_id = ?').bind(guest.id).first('token_hash');
  expect(stored).toBe(await sha256Hex(token));
});
it('finds nothing for no token, a wrong token, an expired session or an ended one', async () => {
  const guest = await createGuest(env.DB, 'Ann', T);
  const token = await createSession(env.DB, guest.id, T);
  expect(await findSession(env.DB, null, T)).toBeNull();
  expect(await findSession(env.DB, newSecret(), T)).toBeNull();
  expect(await findSession(env.DB, token, T + SESSION_DAYS * DAY)).toBeNull();
  await endSession(env.DB, token);
  expect(await findSession(env.DB, token, T)).toBeNull();
});
it('carries the guest a session replaced', async () => {
  const full = await createGuest(env.DB, 'F', T);
  const token = await createSession(env.DB, full.id, T, 'old-guest');
  expect((await findSession(env.DB, token, T))!.mergedFrom).toBe('old-guest');
});
it('writes last_seen at most once a day', async () => {
  const guest = await createGuest(env.DB, 'Ann', T);
  const token = await createSession(env.DB, guest.id, T);
  await findSession(env.DB, token, T + DAY - 1);
  expect((await getAccount(env.DB, guest.id))!.last_seen).toBe(T);
  await findSession(env.DB, token, T + DAY);
  expect((await getAccount(env.DB, guest.id))!.last_seen).toBe(T + DAY);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/sessions.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** both modules per Interfaces. Comment in `sessions.ts` that it is the same idea as codeoni.com's `guests.js`: the cookie is the secret, the database keeps a fingerprint.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: keep sessions and make guest accounts"`

---

### Task 6: The ticket route and the router

**Files:**
- Modify: `Source/worker/index.ts` (router)
- Create: `Source/worker/ticket-route.ts`
- Create: `Source/tests/helpers.ts`
- Test: `Source/tests/ticket-route.test.ts`

**Interfaces:**
- Consumes: `hit`, `LIMITS`, `sha256Hex` (Task 3); `gameOriginAllowed`, `corsHeaders`, `cookieName`, `readCookie`, `setCookie`, `clientIp`, `isDevMode` (Task 4); `createGuest`, `setDisplayName`, `createSession`, `findSession`, `SESSION_DAYS` (Task 5); `ticketClaims`, `signTicket` (Task 2).
- Produces, `Source/worker/index.ts`:
  - `export interface Deps { fetch: typeof fetch; now: () => number }`
  - `export function makeHandler(deps: Deps): ExportedHandler<Env>`; `export default makeHandler({ fetch: (input, init) => fetch(input, init), now: Date.now })`.
  - Routes are matched by method and exact path in one `switch`-style table; later tasks add rows. Unknown → `404` page.
- Produces, the ticket route:
  - `OPTIONS /api/ticket` — allowed origin (for any audience in `GAME_ORIGINS`, or local in dev) → `204` with `corsHeaders`; otherwise `403`.
  - `POST /api/ticket`, JSON body `{ aud: string; create?: boolean; name?: string }`. Origin not allowed for `aud` → `403 { error }` with no CORS headers. Otherwise every reply carries `corsHeaders(origin)` and is JSON `TicketReply = { ticket: string | null; expires: number | null; account: { id: string; kind: 'guest' | 'full'; name: string; handle: string | null } | null }` (`expires` in ms):
    - no session, `create` not true → `200 { ticket: null, expires: null, account: null }` (opening a page makes nothing);
    - no session, `create: true` → `hit(guestsPerIp)` (refused → `429 { error: 'Too many new players from here. Try again later.' }`), `createGuest(name)`, session, `Set-Cookie`, ticket;
    - banned → `403 { error: 'This account cannot play.' }`;
    - `hit(ticketsPerAccount)` refused → `429 { error: 'Too many requests. Try again in a while.' }`;
    - a guest whose `name` differs from its display name gets it updated (full accounts keep theirs);
    - ticket claims from `ticketClaims(account, aud, now, session.mergedFrom)`. Every ticket issued counts toward `ticketsPerAccount`, the first one included.
- Produces, `Source/tests/helpers.ts`: `export const T = 1_800_000_000_000` (the tests' clock; every test file uses it); `export function call(path: string, init?: RequestInit & { cookie?: string; base?: string }, deps?: Partial<Deps>): Promise<Response>` (default base `https://passport.codeoni.com`, default `now` = `1_800_000_000_000`, default `fetch` throws); `export function sessionCookie(response: Response): string` (the `name=value` pair to send back).

- [ ] **Step 1: Write the failing tests**

```ts
const BINGO = 'https://bingo.codeoni.com';
const ask = (body: object, cookie?: string, origin = BINGO) =>
  call('/api/ticket', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cookie });

it('makes nothing when the page only asks who this is', async () => {
  const response = await ask({ aud: 'bingo' });
  expect(await response.json()).toEqual({ ticket: null, expires: null, account: null });
  expect(response.headers.get('Set-Cookie')).toBeNull();
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(BINGO);
  expect(response.headers.get('Access-Control-Allow-Credentials')).toBe('true');
});
it('makes a guest and a session when a game starts, and the ticket checks out', async () => {
  const response = await ask({ aud: 'bingo', create: true, name: 'Ann' });
  const reply = await response.json<TicketReply>();
  expect(reply.account).toMatchObject({ kind: 'guest', name: 'Ann', handle: null });
  expect(response.headers.get('Set-Cookie')).toMatch(/^__Host-session=[0-9a-f]{64}; Path=\/; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax$/);
  const claims = await verifyTicket(reply.ticket, JSON.stringify(devKey.publicKey), 'bingo', 1_800_000_000_000);
  expect(claims).toMatchObject({ sub: reply.account!.id, kind: 'guest', name: 'Ann' });
  expect(reply.expires).toBe(claims!.exp * 1000);
});
it('gives the same account on the next request with the cookie, and follows a new guest name', async () => {
  const first = await ask({ aud: 'bingo', create: true, name: 'Ann' });
  const cookie = sessionCookie(first);
  const again = await (await ask({ aud: 'bingo', name: 'Annie' }, cookie)).json<TicketReply>();
  expect(again.account).toMatchObject({ id: (await first.json<TicketReply>()).account!.id, name: 'Annie' });
});
it('refuses other sites and other games, with no CORS headers', async () => {
  for (const [origin, aud] of [['https://evil.example', 'bingo'], ['https://dink.codeoni.com', 'bingo'], [BINGO, 'dink']]) {
    const response = await ask({ aud, create: true }, undefined, origin);
    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  }
});
it('answers the preflight for allowed origins only', async () => {
  const pre = (origin: string) => call('/api/ticket', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' } });
  expect((await pre(BINGO)).status).toBe(204);
  expect((await pre('https://evil.example')).status).toBe(403);
});
it('accepts a local game in development mode', async () => {
  const response = await call('/api/ticket', { base: 'http://127.0.0.1:8789', method: 'POST', headers: { Origin: 'http://127.0.0.1:8788', 'Content-Type': 'application/json' }, body: '{"aud":"bingo","create":true}' });
  expect(response.status).toBe(200);
  expect(response.headers.get('Set-Cookie')).toMatch(/^dev-session=/);
});
it('gives a banned account no ticket', async () => {
  const first = await ask({ aud: 'bingo', create: true });
  await env.DB.prepare("UPDATE accounts SET status = 'banned' WHERE id = ?").bind((await first.clone().json<TicketReply>()).account!.id).run();
  expect((await ask({ aud: 'bingo' }, sessionCookie(first))).status).toBe(403);
});
it('stops after 120 tickets an hour for one account', async () => {
  const cookie = sessionCookie(await ask({ aud: 'bingo', create: true }));
  for (let i = 0; i < 119; i++) await ask({ aud: 'bingo' }, cookie);
  expect((await ask({ aud: 'bingo' }, cookie)).status).toBe(429);
});
```

(Read the reply body once per response, cloning where a test needs it twice.)

- [ ] **Step 2: Run** `npx vitest run tests/ticket-route.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the router and `ticket-route.ts` (`export function ticketRoute(request: Request, env: Env, deps: Deps): Promise<Response>`).
- [ ] **Step 4: Run** `npx vitest run` — Expected: all PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: hand games tickets, making a guest when a game starts"`

---

### Task 7: Usernames

**Files:**
- Create: `Source/worker/usernames.ts`
- Create: `Source/worker/pages.ts` (layout, `escapeHtml`, `messagePage`, `chooseUsernamePage`)
- Modify: `Source/worker/index.ts` (routes `GET /choose-username`, `POST /choose-username`)
- Test: `Source/tests/usernames.test.ts`

**Interfaces:**
- Consumes: `findSession`, `AccountRow` (Task 5); `formPostAllowed`, `safeReturn`, `pageHeaders`, `isDevMode`, `readCookie`, `cookieName` (Task 4); `call`, `sessionCookie` (Task 6 helpers).
- Produces, `Source/worker/usernames.ts`:
  - `export const RESERVED_HANDLES: readonly string[]` (the list in Global Constraints), `export const BLOCKED_WORDS: readonly string[]`
  - `export const HANDLE_CHANGE_DAYS = 30`, `export const HANDLE_HOLD_DAYS = 90`
  - `export function checkHandle(input: unknown): { handle: string } | { problem: string }` — problems: `'A username is 3 to 20 characters: letters a to z, digits and _.'` or `'That username is not available.'` (reserved/blocked).
  - `export function setHandle(db: D1Database, account: AccountRow, input: unknown, now: number): Promise<string | null>` — `null` on success (sets `handle` and `handle_changed = now`); problems: guest → `'Sign in before choosing a username.'`; taken or held (`held_handles.until > now`) → `'That username is not available.'`; changed less than 30 days ago → `'You can change your username once every 30 days.'`
- Produces, `Source/worker/pages.ts`:
  - `export function escapeHtml(text: string): string`
  - `export function page(title: string, body: string, dev: boolean, status?: number): Response` — the plain CodeOni layout (system font, one centred column, a "CodeOni Passport" heading), with `pageHeaders(dev)`.
  - `export function messagePage(title: string, text: string, dev: boolean, status?: number): Response`
  - `export function chooseUsernamePage(returnTo: string, dev: boolean, problem?: string): Response` — form posting `handle` and `return` to `/choose-username`.
- Routes: `GET /choose-username?return=` — no full account → `303 /sign-in?return=`; else the page. `POST /choose-username` (form, `formPostAllowed` else `403`) — `setHandle`; problem → page again with `400`; success → `303` to `safeReturn(return)`.

- [ ] **Step 1: Write the failing tests**

```ts
it('accepts 3 to 20 of a-z, 0-9 and _, lowercased', () => {
  expect(checkHandle(' Ann_99 ')).toEqual({ handle: 'ann_99' });
  for (const bad of ['ab', 'a'.repeat(21), 'ann-b', 'änn', 'a b', 42]) expect(checkHandle(bad)).toHaveProperty('problem');
});
it('refuses reserved names and blocked words', () => {
  expect(checkHandle('Admin')).toEqual({ problem: 'That username is not available.' });
  expect(checkHandle('former_guest')).toHaveProperty('problem');
  expect(checkHandle('xfuckx')).toHaveProperty('problem');
});
// fullAccount(): inserts kind 'full', no handle; returns the AccountRow
it('sets a handle once, refuses one taken in another case, and a change within 30 days', async () => {
  const ann = await fullAccount(); const bob = await fullAccount();
  expect(await setHandle(env.DB, ann, 'ann', T)).toBeNull();
  expect(await setHandle(env.DB, bob, 'ANN', T)).toBe('That username is not available.');
  const annNow = (await getAccount(env.DB, ann.id))!;
  expect(await setHandle(env.DB, annNow, 'ann2', T + 29 * DAY)).toBe('You can change your username once every 30 days.');
  expect(await setHandle(env.DB, annNow, 'ann2', T + 30 * DAY)).toBeNull();
});
it('refuses a guest and a held handle', async () => {
  expect(await setHandle(env.DB, await createGuest(env.DB, 'G', T), 'gee', T)).toBe('Sign in before choosing a username.');
  await env.DB.prepare('INSERT INTO held_handles (handle, until) VALUES (?, ?)').bind('held', T + DAY).run();
  expect(await setHandle(env.DB, await fullAccount(), 'held', T)).toBe('That username is not available.');
});
it('takes a username through the form and sends the player back', async () => {
  const cookie = await signedInCookie(); // inserts a full account and a session, returns the cookie pair
  const form = new URLSearchParams({ handle: 'cat', return: 'https://bingo.codeoni.com/' });
  const response = await call('/choose-username', { method: 'POST', body: form, headers: { Origin: 'https://passport.codeoni.com' }, cookie });
  expect(response.status).toBe(303);
  expect(response.headers.get('Location')).toBe('https://bingo.codeoni.com/');
  const refused = await call('/choose-username', { method: 'POST', body: form, headers: { Origin: 'https://bingo.codeoni.com' }, cookie });
  expect(refused.status).toBe(403);
});
```

(Add `fullAccount()` and `signedInCookie()` to `tests/helpers.ts`.)

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces. Every value written into HTML goes through `escapeHtml`.
- [ ] **Step 4: Run** `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: let a full account pick a username"`

---

### Task 8: What signing in does to an account

**Files:**
- Create: `Source/worker/sign-in.ts`
- Test: `Source/tests/sign-in.test.ts`

**Interfaces:**
- Consumes: `AccountRow`, `getAccount`, `cleanDisplayName` (Task 5); `createSession`, `findSession`, `endSession`, `SESSION_DAYS` (Task 5); `cookieName`, `readCookie`, `setCookie` (Task 4).
- Produces, `Source/worker/sign-in.ts`:
  - `export interface Identity { provider: 'google' | 'email'; subject: string; email: string; name: string | null }`
  - `export type SignInResult = { account: AccountRow; mergedFrom: string | null } | { problem: string }`
  - `export function completeSignIn(db: D1Database, identity: Identity, current: AccountRow | null, now: number): Promise<SignInResult>` — rules, in order:
    1. Email is compared lowercased. Find the account by `(provider, subject)`; else by any identity with that email (then add this identity to it). That is the **target**.
    2. Target is banned → `{ problem: 'This account cannot sign in.' }`.
    3. Target found and `current` is a guest → **merge**: delete the guest's sessions and the guest account; `mergedFrom = guest id`.
    4. Target found otherwise (no current, a full account, or the same account) → `mergedFrom = null`; no other account changes.
    5. No target and `current` is a guest → **upgrade**: same id, `kind = 'full'`, `upgraded = now`, display name kept; add the identity.
    6. No target and no guest → new full account, display name `cleanDisplayName(identity.name)`; add the identity.
  - `export function finishSignIn(request: Request, env: Env, identity: Identity, returnTo: string, now: number): Promise<Response>` — runs `completeSignIn` with the request's current session account, ends that old session, creates a new session (with `mergedFrom`), sets the session cookie, and answers `303` to `/choose-username?return=<returnTo>` when the account has no handle, else to `returnTo`. A problem → `messagePage('Could not sign in', problem, dev, 403)`.

- [ ] **Step 1: Write the failing tests**

```ts
const email = (address: string): Identity => ({ provider: 'email', subject: address.toLowerCase(), email: address, name: null });
const google = (sub: string, address: string, name = 'Ann G'): Identity => ({ provider: 'google', subject: sub, email: address, name });

it('makes a new full account with no username for a new email', async () => {
  const result = await completeSignIn(env.DB, email('new1@example.com'), null, T);
  expect(result).toMatchObject({ account: { kind: 'full', handle: null, display_name: 'Player' }, mergedFrom: null });
});
it('turns a guest signing in for the first time into the full account, keeping its id and name', async () => {
  const guest = await createGuest(env.DB, 'Ann', T);
  const result = await completeSignIn(env.DB, google('g-1', 'ann1@example.com'), guest, T + 5) as { account: AccountRow };
  expect(result.account).toMatchObject({ id: guest.id, kind: 'full', display_name: 'Ann', upgraded: T + 5 });
});
it('merges a guest into the existing account it signs into, and names the guest', async () => {
  const existing = (await completeSignIn(env.DB, email('ann2@example.com'), null, T) as { account: AccountRow }).account;
  const guest = await createGuest(env.DB, 'Ann', T);
  await createSession(env.DB, guest.id, T);
  const result = await completeSignIn(env.DB, email('ann2@example.com'), guest, T);
  expect(result).toEqual({ account: expect.objectContaining({ id: existing.id }), mergedFrom: guest.id });
  expect(await getAccount(env.DB, guest.id)).toBeNull();
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?').bind(guest.id).first('n')).toBe(0);
});
it('treats the same email through Google and a magic link as one account, whatever the case', async () => {
  const first = (await completeSignIn(env.DB, email('Ann3@Example.com'), null, T) as { account: AccountRow }).account;
  const second = (await completeSignIn(env.DB, google('g-3', 'ann3@example.com'), null, T) as { account: AccountRow }).account;
  expect(second.id).toBe(first.id);
  const third = (await completeSignIn(env.DB, email('ANN3@EXAMPLE.COM'), null, T) as { account: AccountRow }).account;
  expect(third.id).toBe(first.id);
});
it('switches from one full account to another without merging', async () => {
  const a = (await completeSignIn(env.DB, email('a4@example.com'), null, T) as { account: AccountRow }).account;
  const b = (await completeSignIn(env.DB, email('b4@example.com'), a, T) as { account: AccountRow; mergedFrom: null });
  expect(b.mergedFrom).toBeNull();
  expect(await getAccount(env.DB, a.id)).not.toBeNull();
});
it('refuses a banned account', async () => {
  const a = (await completeSignIn(env.DB, email('ban@example.com'), null, T) as { account: AccountRow }).account;
  await env.DB.prepare("UPDATE accounts SET status = 'banned' WHERE id = ?").bind(a.id).run();
  expect(await completeSignIn(env.DB, email('ban@example.com'), null, T)).toEqual({ problem: 'This account cannot sign in.' });
});
it('finishes a merge with a new session whose tickets name the guest', async () => {
  // guest cookie from POST /api/ticket {create:true}; an existing account for m@example.com;
  // finishSignIn(request carrying the guest cookie, env, email('m@example.com'), 'https://bingo.codeoni.com/', T)
  // → 303 to /choose-username?return=https%3A%2F%2Fbingo.codeoni.com%2F (no handle yet), new Set-Cookie;
  // POST /api/ticket with the new cookie → claims.merged_from === the guest id; the old cookie → { ticket: null }.
});
```

(Write the last test out in full from its comment.)

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `sign-in.ts`. Use `db.batch` for each multi-row change so a merge or upgrade is all-or-nothing. Comment where phase 2 will add `BINGO.mergeAccount(from, to)`.
- [ ] **Step 4: Run** `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: sign in by upgrading or merging the guest"`

---

### Task 9: Email magic links, the sign-in page, and development sign-in

**Files:**
- Create: `Source/worker/email.ts`
- Modify: `Source/worker/env.ts` (drop `RESEND_API_KEY`; add `EmailBinding` and `EMAIL?`)
- Modify: `wrangler.jsonc` (`send_email` binding; `MAIL_FROM`; the comment on `vars` no longer mentions Resend)
- Modify: `Source/worker/limits.ts` (`magicPerDay.max` 80 → 300; see Global Constraints)
- Modify: `Source/worker/pages.ts` (`signInPage`, `checkEmailPage`, `confirmEmailPage`)
- Modify: `Source/worker/index.ts` (`Deps.sendEmail`; routes below)
- Modify: `Source/tests/helpers.ts` (`call`'s default `sendEmail`)
- Test: `Source/tests/email.test.ts`

**Interfaces:**
- Consumes: `hit`, `LIMITS`, `sha256Hex` (Task 3); `formPostAllowed`, `safeReturn`, `isDevMode`, `clientIp`, `readBodyText` (Task 4); `findSession` (Task 5); `finishSignIn`, `Identity` (Task 8); `page`, `messagePage`, `escapeHtml` (Task 7); `Deps` (Task 6); test helper `call` (Task 6; its `env` option already overrides bindings).
- Cloudflare's send call (Email Service Workers API, checked 16 Dec 2026): `env.EMAIL.send({ to, from, subject, text, html })` returns `Promise<{ messageId: string }>`; `from` is a string or `{ email, name }`; failures are **thrown** as an `Error` with a string `code` (e.g. `E_SENDER_NOT_VERIFIED`, `E_RATE_LIMIT_EXCEEDED`, `E_DAILY_LIMIT_EXCEEDED`, `E_DELIVERY_FAILED`), and a malformed message throws a `TypeError` with no `code`. The docs do not say what the Vitest integration does with a `send_email` binding, so tests never touch the binding: the route calls `deps.sendEmail`, and the binding call is tested against a fake object.
- Changes, `Source/worker/env.ts`: remove `RESEND_API_KEY?: string`; keep `MAIL_FROM: string` (now a bare address); add, with a comment saying it covers only the call this service makes (so the code does not lean on a `workers-types` name that may change):
  - `export interface EmailBinding { send(message: { from: { email: string; name: string }; to: string; subject: string; text: string; html: string }): Promise<{ messageId: string }> }`
  - `EMAIL?: EmailBinding` on `Env` (optional: absent in a copy with no binding).
  `Source/tests/env.d.ts` needs no change (it extends `Env`).
- Changes, `wrangler.jsonc`: add `"send_email": [{ "name": "EMAIL", "allowed_sender_addresses": ["no-reply@mail.codeoni.com"] }]` with a comment (the allowlist means a bug cannot send as any other address; no `remote: true`, so `wrangler dev` never delivers mail); `vars.MAIL_FROM` → `"no-reply@mail.codeoni.com"`; the `vars` comment says secrets are the signing key and the Google secret. `.dev.vars.example` and `vitest.config.ts` need no change. Run the existing suite once right after adding the binding: if `@cloudflare/vitest-plugin` rejects the `send_email` entry, stop and report rather than working around it.
- Changes, `Source/worker/index.ts`: `Deps` gains `sendEmail: (env: Env, message: MailMessage) => Promise<void>`; the default export passes `sendEmail: sendWithCloudflare`. Changes, `Source/tests/helpers.ts`: `call`'s default deps gain `sendEmail: () => { throw new Error('unexpected email'); }` next to the throwing `fetch`, so a test that sends mail without injecting a sender fails loudly.
- Produces, `Source/worker/email.ts`:
  - `export const LINK_MINUTES = 15`
  - `export interface MailMessage { to: string; subject: string; text: string; html: string }`
  - `export function checkEmail(input: unknown): string | null` — trimmed, lowercased, at most 254 characters, `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`; else `null`.
  - `export function createLoginToken(db: D1Database, email: string, now: number): Promise<string>` — 64-hex token; stores its hash, `expires = now + 15 min`.
  - `export function useLoginToken(db: D1Database, token: string, now: number): Promise<string | null>` — one `UPDATE … SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires > ? RETURNING email`; the email, or `null`.
  - `export function magicLinkMessage(to: string, link: string): MailMessage` — subject `'Sign in to CodeOni'`; the text and HTML below.
  - `export async function sendWithCloudflare(env: Env, message: MailMessage): Promise<void>` — no `env.EMAIL` → throw `Error('email is not set up here')`; else `await env.EMAIL.send({ from: { email: env.MAIL_FROM, name: 'CodeOni' }, ...message })`.
  - `export async function sendMagicLink(env: Env, to: string, link: string, dev: boolean, send: Deps['sendEmail']): Promise<boolean>` — in dev, `console.log` the link and return `true` without sending; otherwise `await send(env, magicLinkMessage(to, link))` and return `true`; a throw → `console.error` with the error's `code` (or `message`), never the address, and return `false`.
  - Email text (exact): `Press the link to sign in to CodeOni. It works once, within 15 minutes.\n\n{link}\n\nIf you did not ask for this, you can ignore this email.`
  - Email HTML (exact, `{link}` passed through `escapeHtml`): `<p>Press the link to sign in to CodeOni. It works once, within 15 minutes.</p><p><a href="{link}">Sign in to CodeOni</a></p><p>If you did not ask for this, you can ignore this email.</p>`
- Produces, `Source/worker/pages.ts`: `signInPage(opts: { returnTo: string; dev: boolean; googleEnabled: boolean; current: AccountRow | null; problem?: string }): Response` — a "Continue with Google" link to `/auth/google?return=` when `googleEnabled`; an email form posting `email` and `return` to `/auth/email`; in dev, a "Sign in without email (development)" form posting `email` and `return` to `/auth/dev`; when `current` is full, a line "Signed in as @handle" with a link back. `checkEmailPage(dev)`, `confirmEmailPage(token, returnTo, dev)` (a form posting `token` and `return` to `/auth/email/confirm` with one "Sign in" button).
- Routes:
  - `GET /sign-in?return=` → `signInPage` (`googleEnabled = !!env.GOOGLE_CLIENT_ID`).
  - Every form POST below reads its fields the way `POST /choose-username` does: `formPostAllowed` (else `403`), then `application/x-www-form-urlencoded` through `readBodyText(request, 4096)` into `URLSearchParams` (wrong type or too big → `messagePage('Bad request', 'That form could not be read.', dev, 400)`).
  - `POST /auth/email` (form) → bad email → sign-in page `400` "That does not look like an email address."; limits in order `magicPerEmail` (key `magic-email:` + hash), `magicPerIp` (key `magic-ip:` + hash of IP), `magicPerDay` (key `magic-all`) — any refusal → sign-in page `429` "Too many sign-in emails. Try again later, or continue with Google."; create token; link `${origin}/auth/email/confirm?token=…&return=…`; `sendMagicLink(env, email, link, dev, deps.sendEmail)` false → `503` "We could not send the email just now. Try again later, or continue with Google."; else `checkEmailPage`.
  - `GET /auth/email/confirm` → `confirmEmailPage` (does **not** use the token: email scanners open links).
  - `POST /auth/email/confirm` (form) → `useLoginToken`; `null` → `messagePage('This link has expired', 'It was already used, or is more than 15 minutes old. Ask for a new one.', dev, 400)`; else `finishSignIn({ provider: 'email', subject: email, email, name: null })`.
  - `POST /auth/dev` (form; `404` unless dev mode) → `finishSignIn` with the typed email as an email identity.

- [ ] **Step 1: Write the failing tests**

```ts
const sent: MailMessage[] = [];
const sender: Deps['sendEmail'] = async (_env, message) => { sent.push(message); };

it('sends one email with a link that signs in once', async () => {
  const form = new URLSearchParams({ email: 'Link@Example.com', return: 'https://bingo.codeoni.com/' });
  const asked = await call('/auth/email', { method: 'POST', body: form, headers: { Origin: 'https://passport.codeoni.com' } }, { sendEmail: sender });
  expect(asked.status).toBe(200);
  const mail = sent.at(-1)!;
  expect(mail).toMatchObject({ to: 'link@example.com', subject: 'Sign in to CodeOni' });
  const link = new URL(mail.text.match(/https:\/\/\S+/)![0]);
  expect(mail.html).toContain(`href="${escapeHtml(link.href)}"`);
  expect(link.pathname).toBe('/auth/email/confirm');

  expect((await call(link.pathname + link.search)).status).toBe(200); // a scanner's GET uses nothing
  const confirm = () => call('/auth/email/confirm', { method: 'POST', headers: { Origin: 'https://passport.codeoni.com' }, body: new URLSearchParams({ token: link.searchParams.get('token')!, return: link.searchParams.get('return')! }) });
  const first = await confirm();
  expect(first.status).toBe(303);
  expect(first.headers.get('Set-Cookie')).toMatch(/^__Host-session=/);
  expect((await confirm()).status).toBe(400);
});
it('refuses a fourth email to one address within the hour', async () => { /* three 200s, then 429; sender called three times */ });
it('refuses a link older than 15 minutes', async () => {
  const token = await createLoginToken(env.DB, 'old@example.com', T);
  expect(await useLoginToken(env.DB, token, T + 15 * 60_000)).toBeNull();
});
it('says it could not send when sending throws', async () => { /* sendEmail throws Object.assign(new Error('x'), { code: 'E_DAILY_LIMIT_EXCEEDED' }) → 503 */ });
it('hands Cloudflare the sender, the recipient and both bodies, and refuses without a binding', async () => {
  const seen: unknown[] = [];
  const EMAIL: EmailBinding = { send: async (m) => { seen.push(m); return { messageId: 'm1' }; } };
  const message = magicLinkMessage('a@example.com', 'https://passport.codeoni.com/auth/email/confirm?token=ab');
  await sendWithCloudflare({ ...env, EMAIL }, message);
  expect(seen).toEqual([{ from: { email: env.MAIL_FROM, name: 'CodeOni' }, ...message }]);
  await expect(sendWithCloudflare({ ...env, EMAIL: undefined }, message)).rejects.toThrow();
});
it('prints the link instead of sending in development mode', async () => {
  // POST /auth/email with base and Origin http://127.0.0.1:8789, no sendEmail injected (the default throws):
  // 200, and console.log (spied) was called with a string containing /auth/email/confirm?token=
});
it('signs in without email only in development mode', async () => {
  const form = new URLSearchParams({ email: 'dev@example.com', return: 'http://127.0.0.1:8788/' });
  const dev = await call('/auth/dev', { base: 'http://127.0.0.1:8789', method: 'POST', headers: { Origin: 'http://127.0.0.1:8789' }, body: form });
  expect(dev.status).toBe(303);
  expect(dev.headers.get('Set-Cookie')).toMatch(/^dev-session=/);
  expect((await call('/auth/dev', { method: 'POST', headers: { Origin: 'https://passport.codeoni.com' }, body: form })).status).toBe(404);
});
it('checks email addresses', () => {
  expect(checkEmail(' Ann@Example.COM ')).toBe('ann@example.com');
  for (const bad of ['', 'ann', 'ann@', 'a b@c.d', 'x'.repeat(250) + '@e.com', null]) expect(checkEmail(bad)).toBeNull();
});
```

(Write out the bodies given as comments. Env overrides go through `call`'s existing `env` option; there is no separate helper.)

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: sign in with an email link"`

---

### Task 10: Google sign-in

**Files:**
- Create: `Source/worker/google.ts`
- Modify: `Source/worker/index.ts` (routes `GET /auth/google`, `GET /auth/google/callback`)
- Test: `Source/tests/google.test.ts`

**Interfaces:**
- Consumes: `cookieName`, `readCookie`, `setCookie`, `clearCookie`, `safeReturn`, `isDevMode` (Task 4); `newSecret` (Task 5); `base64UrlEncode`, `base64UrlDecode` (Task 2); `finishSignIn` (Task 8); `messagePage` (Task 7); `Deps` (Task 6); test helper `call` (Task 6), whose `env` option overrides bindings.
- Produces, `Source/worker/google.ts`:
  - `export const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'`, `export const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token'`
  - `export interface GoogleProfile { subject: string; email: string; emailVerified: boolean; name: string | null }`
  - `export function pkceChallenge(verifier: string): Promise<string>` — base64url SHA-256.
  - `export function googleAuthUrl(clientId: string, redirectUri: string, state: string, challenge: string): string` — params `client_id`, `redirect_uri`, `response_type=code`, `scope=openid email profile`, `state`, `code_challenge`, `code_challenge_method=S256`, `prompt=select_account`.
  - `export function exchangeGoogleCode(input: { clientId: string; clientSecret: string; code: string; verifier: string; redirectUri: string }, fetchImpl: typeof fetch, now: number): Promise<GoogleProfile | null>` — form POST to `GOOGLE_TOKEN` with `grant_type=authorization_code`; reads `id_token`'s payload. The signature is not checked: the token came straight from Google over TLS in reply to our own request (OpenID Connect Core 3.1.3.7). It checks `aud === clientId`, `iss` is `https://accounts.google.com` or `accounts.google.com`, `exp * 1000 > now`. Any failure → `null`.
- Routes:
  - `GET /auth/google?return=` — no `GOOGLE_CLIENT_ID` → `messagePage('Google sign-in is not set up here', …, 404)`. Else `state = newSecret()`, `verifier = newSecret()`, `returnTo = safeReturn(return, dev)` (longer than 1,000 characters → `/account`, so the cookie stays well under the 4,096-byte browser limit; game addresses are short), oauth cookie value `state + verifier + hex(UTF-8 of returnTo)` — all lowercase hex, so `setCookie` takes it unchanged — `302` to `googleAuthUrl` with `redirectUri = origin + '/auth/google/callback'`.
  - `GET /auth/google/callback?code&state` — the cookie is split as 64 characters of state, 64 of verifier, and the rest decoded from hex and passed through `safeReturn` again; cookie missing, shorter than 128 characters, not even-length lowercase hex, or `state` differs → `400` "Sign-in took too long or was started elsewhere. Please try again."; exchange fails → `502` "Google did not confirm the sign-in. Please try again."; `emailVerified` false → `403` "Google has not confirmed this email address."; else clear the oauth cookie and `finishSignIn({ provider: 'google', subject, email, name })` with the cookie's return address.

- [ ] **Step 1: Write the failing tests**

```ts
const googleEnv = { ...env, GOOGLE_CLIENT_ID: 'client-1', GOOGLE_CLIENT_SECRET: 'secret-1' };
const idToken = (claims: object) => ['e30', base64UrlEncode(new TextEncoder().encode(JSON.stringify(claims))), 'sig'].join('.');
const fakeGoogle = (claims: object, seen: Request[] = []) => (async (input: RequestInfo, init?: RequestInit) => {
  seen.push(new Request(input, init));
  return Response.json({ id_token: idToken(claims) });
}) as typeof fetch;
const good = { iss: 'https://accounts.google.com', aud: 'client-1', sub: 'g-77', email: 'Gee@Example.com', email_verified: true, name: 'Gee', exp: 1_800_000_600 };

it('sends the player to Google with PKCE and remembers where to come back to', async () => {
  const start = await call('/auth/google?return=' + encodeURIComponent('https://bingo.codeoni.com/'), { env: googleEnv });
  expect(start.status).toBe(302);
  const to = new URL(start.headers.get('Location')!);
  expect(to.origin + to.pathname).toBe(GOOGLE_AUTH);
  expect(Object.fromEntries(to.searchParams)).toMatchObject({ client_id: 'client-1', redirect_uri: 'https://passport.codeoni.com/auth/google/callback', response_type: 'code', scope: 'openid email profile', code_challenge_method: 'S256' });
  expect(start.headers.get('Set-Cookie')).toMatch(/^__Host-oauth=.+; Max-Age=600;/);
});
it('signs in on the way back and sends the player on', async () => {
  // start → take state from Location and the oauth cookie; callback with ?code=c1&state=<state> and that cookie, deps.fetch = fakeGoogle(good, seen)
  // → 303 to /choose-username?return=https%3A%2F%2Fbingo.codeoni.com%2F; session cookie set;
  // seen[0]: POST to GOOGLE_TOKEN, form has code=c1, client_secret=secret-1, grant_type=authorization_code, a code_verifier whose pkceChallenge equals the start's code_challenge.
});
it('refuses a wrong state, a token for another client, an expired one, and an unconfirmed email', async () => {
  // state mismatch → 400; good with aud 'other' → 502; exp in the past → 502; email_verified false → 403
});
it('says Google is not set up when there is no client id', async () => expect((await call('/auth/google')).status).toBe(404));
```

(Write out the bodies given as comments.)

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: sign in with google"`

---

### Task 11: The account page, sign-out, download, delete and privacy

**Files:**
- Modify: `Source/worker/accounts.ts` (`deleteAccount`, `exportAccount`)
- Modify: `Source/worker/pages.ts` (`accountPage`, `signOutPage`, `deletedPage`, `privacyPage`)
- Modify: `Source/worker/index.ts` (routes below)
- Test: `Source/tests/account.test.ts`

**Interfaces:**
- Consumes: everything above; `HANDLE_HOLD_DAYS` (Task 7).
- Produces, `Source/worker/accounts.ts`:
  - `export interface AccountExport { exported: string; account: Omit<AccountRow, 'status'>; identities: { provider: string; email: string; created: number }[]; sessions: { created: number; last_seen: number; expires: number }[] }` (`exported` is an ISO date; phase 2 adds `games` from `BINGO.exportAccount`).
  - `export function exportAccount(db: D1Database, id: string, now: number): Promise<AccountExport>`
  - `export function deleteAccount(db: D1Database, id: string, now: number): Promise<void>` — one batch: hold the handle until `now + 90 days` (if any), delete sessions, identities, the account.
- Routes:
  - `GET /` → `303 /account`.
  - `GET /account?return=` — no session → `303 /sign-in?return=`. Guest → "You are playing as NAME, a guest on this browser. Sign in to keep your games on any device." + sign-in link + sign-out button. Full → display name form (`POST /account/name`), username and a change link (`/choose-username`), "Download my data" (`/account/data`), sign-out button, delete form (type `delete` to confirm). A "Back to the game" link when `return` is given.
  - `POST /account/name` (form) → `setDisplayName`, `303 /account`.
  - `GET /sign-out?return=` → a page with one "Sign out" button (form POST). `POST /sign-out` (form) → `endSession`, clear the cookie, `303` to `safeReturn(return)`.
  - `GET /account/data` → full accounts only (guest/none → `403`); `200` JSON with `Content-Disposition: attachment; filename="codeoni-account.json"`.
  - `POST /account/delete` (form, full only) → field `confirm` must equal `delete` (else `400` page); `deleteAccount`; clear cookie; `deletedPage` ("Your account is deleted. Your username is held for 90 days so nobody can pose as you.").
  - `GET /privacy` → `privacyPage`: what is kept (email for full accounts, username, display name, which browsers are signed in), that there is no outside analytics, that games keep their own records of play (phase 2), how to download and delete, that a guest not seen for 3 months is removed (phase 2 enforces it). Plain, short.

- [ ] **Step 1: Write the failing tests**

```ts
it('signs out and the next ticket request finds no one', async () => { /* signedInCookie → POST /sign-out (own Origin, return=https://bingo.codeoni.com/) → 303 to it, Set-Cookie Max-Age=0; POST /api/ticket with old cookie → { ticket: null } */ });
it('refuses sign-out posted from a game page', async () => { /* Origin https://bingo.codeoni.com → 403 */ });
it('downloads a full account as a JSON file, and refuses a guest', async () => {
  // full account with handle 'dl_user' and an email identity → 200, Content-Disposition attachment; filename="codeoni-account.json",
  // body.account.handle === 'dl_user', body.identities[0] equals { provider: 'email', email: 'dl@example.com', created: T }
  // guest cookie → 403
});
it('deletes only after typing delete, removes everything, and holds the username 90 days', async () => {
  // confirm=nope → 400; confirm=delete → 200, cookie cleared; getAccount → null; identities and sessions for the id → 0 rows;
  // a new full account: setHandle('gone_user') at T → 'That username is not available.'; at T + 90 days → null
});
it('shows a guest how to sign in, and a full account its username', async () => { /* GET /account → 200, guest body contains 'guest' and '/sign-in'; full body contains '@dl_user' */ });
it('serves the privacy page to anyone', async () => expect((await call('/privacy')).status).toBe(200));
```

(Write out the bodies given as comments.)

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces. Keep every page to plain HTML through `page()`.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` — Expected: PASS, no type errors.
- [ ] **Step 5: Commit** — `git commit -m "feat: an account page with sign-out, download and delete"`

---

### Task 12: The accounts live test and docs

**Files:**
- Create: `Source/tests/accounts.live.mjs`
- Modify: `docs/architecture.md`, `README.md`

**Interfaces:**
- Consumes: the running service on `http://127.0.0.1:8789` with `.dev.vars` copied from `.dev.vars.example`; `Source/tests/dev-ticket-key.json`.

- [ ] **Step 1: Write `Source/tests/accounts.live.mjs`** in the style of Bingo's `room.live.mjs` (`assert`, `step()`, argument 2 = site, default `http://127.0.0.1:8789`). A tiny cookie jar per "browser" keeps the `dev-session` value from `Set-Cookie`. Every ticket POST sends `Origin: http://127.0.0.1:8788`. Inline a 10-line Node WebCrypto check of a ticket against the dev public key. Steps:
  1. A page that only asks gets `{ ticket: null }` and no cookie.
  2. `create: true, name: 'Ann'` makes a guest; its ticket verifies, `kind: 'guest'`.
  3. `Origin: https://evil.example` → 403 with no `Access-Control-Allow-Origin`.
  4. Browser A dev-signs-in as `live-a@example.com` (`POST /auth/dev`, Origin = site) → 303 to `/choose-username`; the next ticket has the **same** `sub`, `kind: 'full'` (upgrade).
  5. A picks username `live_a_<random>` → next ticket's `handle` matches.
  6. Browser B gets a guest, then dev-signs-in as the same email → next ticket's `sub` is A's id and `merged_from` is B's guest id.
  7. `GET /account/data` for A returns the handle.
  8. A signs out → `{ ticket: null }`.
  9. B deletes the account → B's next ticket request is `{ ticket: null }`.
  Ends with `All checks passed.`

- [ ] **Step 2: Run it** — shell 1: `cp .dev.vars.example .dev.vars && npx wrangler dev --port 8789` (repo root); shell 2: `cd Source && node tests/accounts.live.mjs`. Expected: `All checks passed.` and a magic-link line is not needed (dev sign-in used).

- [ ] **Step 3: Write `docs/architecture.md`** — a walk like Bingo's: the parts; a guest made at a game's first `create`; the cookie and what D1 keeps; a ticket (claims, Ed25519, 10 minutes, how a game checks it with `ticket-verify.ts` and why it never sees the cookie); signing in (upgrade, merge, `merged_from`); magic link (why the link opens a page with a button; sent through Cloudflare Email Service's `EMAIL` binding from `no-reply@mail.codeoni.com`, which needs the Workers Paid plan; printed to the console instead in development mode; the 300-a-day ceiling and why); Google (PKCE, why the id token's signature is not checked); development mode; limits; what is not here yet (lapsing, friends, passkeys, the calls to games).

- [ ] **Step 4: Commit** — `git add -A && git commit -m "docs: explain the CodeOni Passport, and test it live"`

---

## Part 2: Bingo (`D:\Code\GitHub\bingo-nxn`, branch `features/sign-in` from `main` after phase 0)

**What building Part 1 taught us — every Part 2 task must respect these:**

- **Replies from `/api/ticket`.** `200` is `{ ticket, expires, account }` (all `null` when nobody is signed in and `create` was not asked). Errors are JSON `{ error }` with CORS: `403` for a banned account, `429` over a limit, `500`. A `400` sent before the game is known carries no CORS headers, so `fetch` rejects. The app treats a banned reply as its own case, not as "could not reach accounts".
- **The request allows only the `Content-Type` header** and needs `credentials: 'include'`. Add no custom headers.
- **A signed-in account can have `handle: null`** (the person left the username step). Labels must cope.
- **New signed-in accounts start with the display name `Player`.** Sending `name` in a ticket request renames a *guest* every time, even with `create: false`; it never renames a signed-in account.
- **`merged_from` rides on every ticket** for the life of the session (up to 400 days). Moving a seat or a record from the old id must be safe to repeat.
- **Tickets are not withdrawn.** After a ban or a deletion, a ticket still checks out for up to 10 minutes.
- **The development key must never be trusted live.** `Source/shared/ticket-verify.ts` exports `DEV_TICKET_KEY_X`; the game refuses a public key with that `x` unless the request host is `localhost`, `127.0.0.1` or `[::1]`. `shared/ticket-vector.json` is a validly signed development ticket.
- **Running both locally.** Accounts: `npx wrangler dev --port 8789 --local-upstream 127.0.0.1:8789` (without the flag Wrangler gives the Worker its live host name and development mode stays off). Open the game on the **same host name** as the accounts address it calls (`127.0.0.1` with `127.0.0.1`): `localhost` and `127.0.0.1` are different sites, and the cookie would not be sent. Check whether Bingo's own `wrangler dev` needs the same flag.
- **Names come from other people.** Render display names and usernames inside `<bdi>` so a name cannot reorder the text around it.

### Task 13: Check tickets in Bingo

**Files:**
- Create: `Source/worker/ticket-verify.ts` (byte-identical copy of accounts' `Source/shared/ticket-verify.ts`)
- Create: `Source/worker/ticket-vector.json` (copy of accounts' `Source/shared/ticket-vector.json`)
- Create: `Source/tests/dev-ticket-key.json` (copy of accounts' file)
- Create: `.dev.vars.example` (`TICKET_PUBLIC_KEY=<the dev public JWK on one line>`, comment: local runs only)
- Create: `Source/worker/ticket-verify.test.ts`
- Modify: `Source/worker/index.ts` (`Env` gains `TICKET_PUBLIC_KEY?: string`), `wrangler.jsonc` (`"vars": { "TICKET_PUBLIC_KEY": "" }` with a comment: the public half of the CodeOni Passport's signing key; empty until it is live, and then nothing is checked so every seat falls back to the browser secret; previews get no vars), `Source/tsconfig.worker.json` (`resolveJsonModule: true`)

**Interfaces:**
- Produces: `verifyTicket(ticket: unknown, publicKeyJwk: string | undefined, audience: string, now: number): Promise<TicketClaims | null>` and `TicketClaims` from `Source/worker/ticket-verify.ts` (signatures as accounts Task 2).

- [ ] **Step 1: Copy the three files** from `D:\Code\GitHub\codeoni-passport` and check: `diff D:/Code/GitHub/codeoni-passport/Source/shared/ticket-verify.ts Source/worker/ticket-verify.ts` prints nothing.
- [ ] **Step 2: Write the tests** `Source/worker/ticket-verify.test.ts` — the "accepts the shared test vector", "refuses another game, an expired ticket, one from the future, and a tampered one" and "refuses junk without throwing" tests from accounts Task 2, verbatim (they run in Node here).
- [ ] **Step 3: Run** `cd Source && npx vitest run worker/ticket-verify.test.ts` — Expected: PASS (copied code; this proves Node agrees with workerd on the vector).
- [ ] **Step 4: Typecheck** `npm run typecheck` — Expected: no errors.
- [ ] **Step 5: Commit** — `git commit -m "feat: check tickets from the CodeOni Passport"`

---

### Task 14: A seat follows its account

**Files:**
- Modify: `Source/shared/game.ts` (`join`)
- Modify: `Source/shared/game.test.ts` (extend `describe('accounts')`)

**Interfaces:**
- Consumes: `PlayerAccount`, `Player.account` (phase 0).
- Produces: `join(game, key, name, now, random = Math.random, account: PlayerAccount | null = null, mergedFrom: string | null = null): Seat | string`. Seat lookup, first match wins:
  1. `account` given and a seat's `account.id === account.id` → that seat; its `account` is replaced by the one given (kind or handle may have changed, e.g. a guest who signed in).
  2. `account` and `mergedFrom` given and a seat's `account.id === mergedFrom` → that seat; its `account` becomes `account`.
  3. A seat whose `key === key` (same browser) → that seat; if it has no account and one is given, it gets it; an account it already has is **not** replaced.
  4. Otherwise a free seat as today, holding `account`.
  The name of an existing seat never changes (as today).

- [ ] **Step 1: Write the failing tests**

```ts
const guest = { id: 'g-1', kind: 'guest' as const, handle: null };
const full = { id: 'f-1', kind: 'full' as const, handle: 'ann' };
const fresh = () => newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });

it('gives an account its seat from another browser', () => {
  const game = fresh();
  join(game, 'key-a', 'Ann', NOW, Math.random, full);
  join(game, 'key-b', 'Bob', NOW);
  expect(join(game, 'key-other-device', 'Ann', NOW, Math.random, full)).toBe(0);
});
it('moves a guest seat to the full account it was merged into', () => {
  const game = fresh();
  join(game, 'key-a', 'Ann', NOW, Math.random, guest);
  join(game, 'key-b', 'Bob', NOW);
  expect(join(game, 'key-c', 'Ann', NOW, Math.random, full, 'g-1')).toBe(0);
  expect(game.players[0]!.account).toEqual(full);
});
it('keeps the seat of a guest who signed in for the first time, now full', () => {
  const game = fresh();
  join(game, 'key-a', 'Ann', NOW, Math.random, guest);
  expect(join(game, 'key-a', 'Ann', NOW, Math.random, { id: 'g-1', kind: 'full', handle: 'ann' })).toBe(0);
  expect(game.players[0]!.account).toEqual({ id: 'g-1', kind: 'full', handle: 'ann' });
});
it('gives a browser that joined without a ticket its own seat when it comes back with one', () => {
  const game = fresh();
  join(game, 'key-a', 'Ann', NOW);
  expect(join(game, 'key-a', 'Ann', NOW, Math.random, guest)).toBe(0);
  expect(game.players[0]!.account).toEqual(guest);
  expect(game.players[1]).toBeNull();
});
it('does not hand a seat to a different account from the same browser', () => {
  const game = fresh();
  join(game, 'key-a', 'Ann', NOW, Math.random, full);
  expect(join(game, 'key-a', 'Ann', NOW, Math.random, { id: 'g-9', kind: 'guest', handle: null })).toBe(0);
  expect(game.players[0]!.account).toEqual(full);
});
it('lets a browser with no ticket back into an account seat it took', () => {
  const game = fresh();
  join(game, 'key-a', 'Ann', NOW, Math.random, full);
  expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
});
it('turns away an account that is in neither seat of a full room', () => {
  const game = started();
  expect(join(game, 'key-z', 'Zed', NOW, Math.random, full)).toBe('This game already has two players.');
});
```

- [ ] **Step 2: Run** `cd Source && npx vitest run shared/game.test.ts` — Expected: the new tests FAIL, the old ones pass.
- [ ] **Step 3: Implement** the lookup in `join`, with a comment on why each rule exists (another device; a merge; a guest who upgraded; a ticket that arrived late).
- [ ] **Step 4: Run** `npm test` — Expected: all PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: let a seat follow its account across browsers and merges"`

---

### Task 15: The room checks the ticket at join

**Files:**
- Modify: `Source/worker/room.ts` (the `join` branch of `webSocketMessage`)
- Create: `Source/tests/tickets.mjs` (`signTestTicket`)
- Modify: `Source/tests/room.live.mjs` (new section before `All checks passed.`)
- Modify: `docs/architecture.md` (step 3 "Joining")

**Interfaces:**
- Consumes: `verifyTicket` (Task 13); `join(..., account, mergedFrom)` (Task 14); `env.TICKET_PUBLIC_KEY`.
- Room behaviour: `claims = await verifyTicket(message.ticket, this.env.TICKET_PUBLIC_KEY, 'bingo', now)`. With claims: `account = { id: claims.sub, kind: claims.kind, handle: claims.handle }`, `name = claims.name`, `mergedFrom = claims.merged_from ?? null`. Without: `account = null`, `name = message.name`, as today. The secret is still required and fingerprinted: it is the fallback key and how a browser finds a seat it took before its ticket arrived.
- Produces, `Source/tests/tickets.mjs`: `export async function signTestTicket(claims: { sub: string; kind: 'guest' | 'full'; name: string; handle?: string | null; merged_from?: string }, options?: { aud?: string; expiresIn?: number }): Promise<string>` — signs with `tests/dev-ticket-key.json`'s private key, `iss` `https://passport.codeoni.com`, `aud` default `'bingo'`, `iat` now, `exp` now + `expiresIn` (default 600), claims in the pinned order.

- [ ] **Step 1: Add the live checks** (they fail until Step 2). `player()` in `room.live.mjs` gains an optional `ticket` sent in `join`. New section:
  - A first check that the local copy trusts the dev key: Ann joins a fresh room with `signTestTicket({ sub: 'live-ann', kind: 'full', name: 'Ann', handle: 'ann' })`; if `state.players[0].account` is null, fail with `'Copy .dev.vars.example to .dev.vars and restart wrangler dev.'`. Then assert it equals `{ kind: 'full', handle: 'ann' }`.
  - Bob joins as a guest ticket (`sub: 'live-bob-guest'`); Ann sees `players[1].account` `{ kind: 'guest', handle: null }`. Step: "a ticket names the player and marks a guest".
  - Ann joins again with a **different secret** and a fresh ticket for `live-ann`: she gets seat 0; her old socket closes with `4000`. Step: "a signed-in player gets their seat from another device".
  - Bob joins with a different secret and a ticket `{ sub: 'live-bob', kind: 'full', name: 'Bob', handle: 'bob', merged_from: 'live-bob-guest' }`: he gets seat 1 and Ann sees `{ kind: 'full', handle: 'bob' }`. Step: "a seat follows a guest merged into a full account".
  - In a new room, a tampered ticket (last character of the signature changed) and an expired one (`expiresIn: -1`) each still seat the player, with `account` null. Step: "a bad ticket falls back to the browser's secret".
  - A ticket with `aud: 'dink'` → `account` null. Step: "a ticket for another game is not taken".
- [ ] **Step 2: Implement** the room change per Interfaces. Comment: the ticket is checked here with only a public key, so the room never sees the player's sign-in secret.
- [ ] **Step 3: Run** — repo root: `cp .dev.vars.example .dev.vars`, `cd Source && npm run build && cd .. && npx wrangler dev --port 8788`; then `cd Source && node tests/room.live.mjs`. Expected: `All checks passed.` with the new steps listed.
- [ ] **Step 4: Update `docs/architecture.md`** step 3: the `join` may carry a ticket; the room checks it with the public key and keys the seat by account; without one, the browser's secret as before; a merged guest's seat moves to the full account.
- [ ] **Step 5: Commit** — `git commit -m "feat: seat players by their account when they bring a ticket"`

---

### Task 16: The app knows who you are

**Files:**
- Create: `Source/src/account.ts`, `Source/src/account.test.ts`
- Create: `Source/src/labels.ts`, `Source/src/labels.test.ts`
- Create: `Source/src/WhoAmI.tsx`
- Modify: `Source/src/useRoom.ts` (fetch a ticket before connecting; send it; expose `unrecorded`)
- Modify: `Source/src/App.tsx` (header shows `<WhoAmI />`), `Source/src/Home.tsx` and `Source/src/RoomScreen.tsx` (name field / `AskName` skipped for a full account; player labels; the notice), `Source/src/styles.css` (header right side, notice)
- Modify: `README.md` ("What it sends", "Run it locally")

**Interfaces:**
- Produces, `Source/src/account.ts`:
  - `export interface TicketAccount { id: string; kind: 'guest' | 'full'; name: string; handle: string | null }`
  - `export interface TicketReply { ticket: string | null; expires: number | null; account: TicketAccount | null }` (same shape as accounts Task 6)
  - `export function accountsAddress(host: string): string | null` — `bingo.codeoni.com` → `https://passport.codeoni.com`; `localhost` → `http://localhost:8789`; `127.0.0.1` → `http://127.0.0.1:8789`; anything else (previews) → `null`.
  - `export function ticketStillGood(reply: TicketReply | null, now: number): boolean` — has a ticket and `expires - 60_000 > now`.
  - `export function accountLink(accounts: string, page: 'sign-in' | 'account' | 'sign-out', returnTo: string): string` — `${accounts}/${page}?return=${encodeURIComponent(returnTo)}`.
  - `export function getTicket(create: boolean, name?: string): Promise<TicketReply | null>` — `null` means no CodeOni Passport here or it could not be reached. `POST ${accountsAddress}/api/ticket`, `credentials: 'include'`, JSON `{ aud: 'bingo', create, name }`. Reuses a cached reply while `ticketStillGood`, or while it says "no one" and `create` is false.
  - `export function onAccountChange(listener: (reply: TicketReply | null) => void): () => void` — told after every `getTicket` result, so the header updates when a game makes a guest.
- Produces, `Source/src/labels.ts`: `export function playerLabel(player: { name: string; account: { kind: 'guest' | 'full'; handle: string | null } | null }): string` — full with handle → `Name @handle`; guest → `Name (guest)`; no account → `Name`.
- `useRoom(code, name)` additionally returns `unrecorded: boolean` — true when the join went without a ticket. It calls `getTicket(true, name)` before each new socket and sends `{ type: 'join', name, secret, ticket }` (no `ticket` key when there is none).
- `WhoAmI` (header, right): accounts address `null` → nothing. No one → "Sign in". Guest → "NAME (guest) · Sign in". Full → "@handle" (link to the account page) "· Sign out". Every link carries `return = location.href`. It calls `getTicket(false)` on mount and listens with `onAccountChange`.
- The notice (`RoomScreen`, under the scores, only when `unrecorded`): the builder writes the wording; it says plainly that this game will not be saved to the player's history because their account could not be reached, and that the game itself works.

- [ ] **Step 1: Write the failing tests**

```ts
// account.test.ts
it('finds the CodeOni Passport for the live game and local runs only', () => {
  expect(accountsAddress('bingo.codeoni.com')).toBe('https://passport.codeoni.com');
  expect(accountsAddress('127.0.0.1')).toBe('http://127.0.0.1:8789');
  expect(accountsAddress('localhost')).toBe('http://localhost:8789');
  expect(accountsAddress('abc-bingo.someone.workers.dev')).toBeNull();
});
it('reuses a ticket until a minute before it runs out', () => {
  const reply = { ticket: 't', expires: 600_000, account: null };
  expect(ticketStillGood(reply, 539_999)).toBe(true);
  expect(ticketStillGood(reply, 540_000)).toBe(false);
  expect(ticketStillGood({ ticket: null, expires: null, account: null }, 0)).toBe(false);
  expect(ticketStillGood(null, 0)).toBe(false);
});
it('builds links that bring the player back', () =>
  expect(accountLink('https://passport.codeoni.com', 'sign-in', 'https://bingo.codeoni.com/r/abc234')).toBe('https://passport.codeoni.com/sign-in?return=https%3A%2F%2Fbingo.codeoni.com%2Fr%2Fabc234'));
// labels.test.ts
it('marks guests and shows usernames', () => {
  expect(playerLabel({ name: 'Ann', account: { kind: 'full', handle: 'ann' } })).toBe('Ann @ann');
  expect(playerLabel({ name: 'Bob', account: { kind: 'guest', handle: null } })).toBe('Bob (guest)');
  expect(playerLabel({ name: 'Cat', account: null })).toBe('Cat');
});
```

- [ ] **Step 2: Run** `cd Source && npx vitest run src` — Expected: FAIL.
- [ ] **Step 3: Implement** `account.ts`, `labels.ts`, then the components and hook per Interfaces. `RoomScreen` uses `playerLabel` in both `Score` names (keeping " (you)" / " (away)"). `Home` and `AskName` skip the name field when the known account is full and show "Playing as NAME" instead.
- [ ] **Step 4: Run** `npm test && npm run build` — Expected: PASS, build succeeds.
- [ ] **Step 5: README** — replace "There are no accounts." with: a player can play as a guest (an account made for that browser when they start or join a game) or sign in at passport.codeoni.com; the game gets a short-lived signed ticket saying who they are, never their sign-in secret; link to `https://passport.codeoni.com/privacy`. Keep the secret and counts paragraphs. Under "Run it locally", add: to try accounts, run the CodeOni Passport on port 8789 (its README) and copy `.dev.vars.example` to `.dev.vars` here; without it the game still works and says games are not recorded.
- [ ] **Step 6: Commit** — `git commit -m "feat: show who is playing, with sign-in and sign-out"`

---

### Task 17: Verify phase 1

**Files:** none changed.

- [ ] **Step 1: Accounts unit tests and types** — `cd D:/Code/GitHub/codeoni-passport/Source && npx vitest run && npx tsc --noEmit`. Expected: all pass, no errors.
- [ ] **Step 2: Bingo unit tests and build** — `cd D:/Code/GitHub/bingo-nxn/Source && npm test && npm run build`. Expected: all pass; build exits 0.
- [ ] **Step 3: Ticket file still identical** — `diff D:/Code/GitHub/codeoni-passport/Source/shared/ticket-verify.ts D:/Code/GitHub/bingo-nxn/Source/worker/ticket-verify.ts`. Expected: no output.
- [ ] **Step 4: Live tests** — accounts on 8789 and Bingo on 8788 (both with `.dev.vars` from their examples); `node tests/accounts.live.mjs` and `node tests/room.live.mjs`. Expected: both `All checks passed.`
- [ ] **Step 5: Manual two-browser check** — browser A (normal window) and browser B (private window, or another browser), both at `http://127.0.0.1:8788`:
  - [ ] A opens the start page: header shows "Sign in"; no guest is made (accounts DB has no new row: `npx wrangler d1 execute codeonipassport --local --command "SELECT COUNT(*) FROM accounts"` before and after).
  - [ ] A starts a link game: header turns to "NAME (guest)"; B opens the link and joins; both see the other marked "(guest)".
  - [ ] A presses "Sign in", uses "Sign in without email (development)", picks a username, and is sent back to the room: A keeps seat and game; B now sees A as "Name @handle".
  - [ ] A opens the same room in a third browser profile, signed in with the same email: it takes A's seat; A's first window says the game is open elsewhere.
  - [ ] B (guest) signs in with the same email A used: back in the room, B's seat follows the merged account (header shows @handle). (Both seats now belong to one account; that is expected in this contrived check.)
  - [ ] Magic link: ask for an email link; in development mode it is printed in the accounts console, not sent; opening it shows a "Sign in" page; pressing it signs in; pressing again on a reloaded page says the link expired.
  - [ ] Stop the CodeOni Passport; B starts a new game: it plays normally and shows the "won't be recorded" notice; restart the service.
  - [ ] A signs out from the header: header shows "Sign in"; the next game makes a new guest.
  - [ ] A (signed in) downloads their data (a JSON file) and deletes the account; signing in again makes a new account; the old username is refused.
  - [ ] Play against the computer while signed in and while signed out: unchanged.
- [ ] **Step 6: Push both branches and open pull requests** (only after every check is green). Bingo: `git push -u origin features/sign-in` and `gh pr create --base main` with a plain description linking this plan. Accounts: there is no GitHub repository until the owner approves it (Owner steps); push and open its PR after that.

---

## Owner steps

These need the owner's own accounts or approval. The builder prepares commands and waits.

1. **Approve the public GitHub repository** `codeonicom/codeoni-passport`; once created, the builder adds it as `origin`, pushes `main` (the empty root commit) and `features/accounts-service`, and opens the PR.
2. **Create the D1 database:** `npx wrangler d1 create codeonipassport`, and give the builder the id for `wrangler.jsonc`.
3. **Make the live ticket key:** `node Source/scripts/make-ticket-key.mjs` in the codeoni-passport repo; `npx wrangler secret put TICKET_PRIVATE_KEY` with the private JWK (accounts Worker); give the builder the **public** JWK for Bingo's `wrangler.jsonc` `vars.TICKET_PUBLIC_KEY`. Do not reuse the dev key.
4. **Google sign-in client** (Google Cloud console): a Web application OAuth client; authorised redirect URI `https://passport.codeoni.com/auth/google/callback`; scopes `openid`, `email`, `profile`; consent screen with app name "CodeOni" and the privacy page `https://passport.codeoni.com/privacy`. Put the client id in `wrangler.jsonc` `vars.GOOGLE_CLIENT_ID` (the builder can commit it; it is public) and `npx wrangler secret put GOOGLE_CLIENT_SECRET`.
5. **Email sending (Cloudflare):** (a) move the Cloudflare account to **Workers Paid** ($5 a month; on the free plan the binding can only mail the account's own verified addresses). (b) Before onboarding, check whether `codeoni.com` already has a `_dmarc` TXT record: if none exists, onboarding adds `v=DMARC1; p=reject;`, which makes receivers reject any other mail sent as `@codeoni.com` that is not properly signed (for example from another mail provider set up later), so decide the DMARC policy first. (c) Dashboard → **Compute** → **Email Service** → **Email Sending** → **Onboard Domain** → `codeoni.com` (the domain must use Cloudflare DNS, which it does), and let it add its records: `MX` and SPF `TXT` on `cf-bounce.codeoni.com`, DKIM `TXT` on `cf-bounce._domainkey.codeoni.com`, and `_dmarc` only if missing. (d) Wait until the domain shows as verified. No key or secret is needed: the Worker's `EMAIL` binding is the permission. New accounts start with a low daily quota that Cloudflare raises over time; ask for more under **Manage account** → **Limits** if sign-in emails start failing with "could not send".
6. **Approve the first deploy** of the CodeOni Passport (which also creates `passport.codeoni.com` through `custom_domain: true`) and then the Bingo deploy.

### Task 18: Deploy (only after the owner's go-ahead for each step)

**Files:**
- Modify (accounts): `wrangler.jsonc` (`database_id`, `GOOGLE_CLIENT_ID`)
- Modify (Bingo): `wrangler.jsonc` (`vars.TICKET_PUBLIC_KEY`)

- [ ] **Step 1: Wait** for Owner steps 1–5 and an explicit "deploy accounts" from the owner. Do not run any command below before that.
- [ ] **Step 2: Fill in and commit** the database id and Google client id on `features/accounts-service`: `git commit -m "chore: point the CodeOni Passport at its live database"`; merge the PR as the owner directs.
- [ ] **Step 3: Migrate and deploy Passport** — `npx wrangler d1 migrations apply codeonipassport --remote`, then `npx wrangler deploy`. Expected: both succeed.
- [ ] **Step 4: Smoke-check accounts** — `curl -s -o /dev/null -w "%{http_code}" https://passport.codeoni.com/privacy` → `200`; `curl -s -X POST https://passport.codeoni.com/api/ticket -H "Origin: https://evil.example" -H "Content-Type: application/json" -d '{"aud":"bingo"}' -o /dev/null -w "%{http_code}"` → `403`; `/sign-in` shows the Google button and no development form; ask for an email link to an address the owner reads: it arrives from `no-reply@mail.codeoni.com` within a minute (if the page says it could not send, `npx wrangler tail` shows the error code, e.g. `E_SENDER_NOT_VERIFIED` means Owner step 5 is not finished).
- [ ] **Step 5: Wait** for an explicit "deploy Bingo".
- [ ] **Step 6: Bingo** — on `features/sign-in`, set `vars.TICKET_PUBLIC_KEY` to the owner's public JWK; `git commit -m "chore: trust the live CodeOni Passport's tickets"`; after the PR is merged, `npx wrangler deploy` from `main`.
- [ ] **Step 7: Live check** — on bingo.codeoni.com in two browsers: a guest game between both; one signs in with Google and returns to the same seat; the other signs in with an email link that arrives from `no-reply@mail.codeoni.com`; the signed-in player continues the game from a second device.
