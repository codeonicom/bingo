# Phase 0: Groundwork Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the socket to other sites, give every room a random id that survives code reuse, and add an optional account to a player in the shared game state and the `join` message, with no change to how the game plays.

**Architecture:** A small pure module in `Source/worker/` decides whether a request's `Origin` may reach the game; `index.ts` applies it to room creation and the socket route. The room's saved record gains a `uid`, backfilled once for rooms saved before this change. `shared/` gains a `PlayerAccount` type, an optional `account` on `Player` and `PlayerState`, and an optional `ticket` on `join`; nothing fills them yet (phase 1 does).

**Tech Stack:** TypeScript, Cloudflare Workers + Durable Objects, React 19, Vitest 4, Node 22 for the live test. No new dependencies.

**Spec:** `docs/specs/2026-12-16-accounts-and-social-design.md` (sections "Identity → Socket safety", "Recording a game exactly once" first bullet, "Build order" phase 0)

## Global Constraints

- Work on branch `improvements/phase-0-groundwork`, cut from `main`. No commits to `main`.
- Commit messages: `feat:` / `fix:` / `chore:` / `docs:` + a plain lowercase sentence, as in `git log`. No tool or AI attribution anywhere (commits, code, comments, docs).
- No new dependencies.
- Match the house style: small files, plain-language comments that say *why*, vitest for pure code, the live `.mjs` test for the running server.
- The live game must keep working for rooms that already exist, for `npx wrangler dev`, for `npm run dev` (Vite on another port proxying `/api`), and for workers.dev previews.
- **Origin rule (decided here):** a request is allowed when it has **no** `Origin` header (browsers always send one on a WebSocket handshake and on a POST, so its absence means a non-browser client, which could forge any header anyway); or its `Origin` equals the request URL's own origin (covers bingo.codeoni.com and every workers.dev preview, since each preview serves its page and socket from one host); or both the `Origin` host and the request host are local (`localhost`, `127.0.0.1`, `[::1]`, any port; covers Vite's proxy). Everything else, including the literal `Origin: null`, is refused with `403` and `{ "error": "This address is not allowed to use the game." }`.
- `uid` is `crypto.randomUUID()`, made once per room and never changed.
- A missing `account` anywhere (old saved rooms, solo games) reads as `null`.

## Review Focus

- A room saved before this change wakes from hibernation several times before its next move: its backfilled `uid` must be the same every time (phase 2 keys recorded games on it). Test in Task 2.
- A preview on `*.workers.dev` and Vite on `localhost:5173` proxying to `127.0.0.1:8787` must still connect. Tests in Task 1.
- Look-alike origins (`https://bingo.codeoni.com.evil.example`, `http://bingo.codeoni.com` against an `https` request, `null`) must be refused. Tests in Task 1.
- A browser still running the old app (no `ticket` in `join`) must join exactly as before. Test in Task 3.
- A room saved before this change has players with no `account` field; `stateFor` must still produce `account: null`, not `undefined`, so the app never has to tell the two apart. Test in Task 3.

---

### Task 1: Refuse other sites at room creation and on the socket

**Files:**
- Create: `Source/worker/origins.ts`
- Create: `Source/worker/origins.test.ts`
- Modify: `Source/worker/index.ts` (the `fetch` handler)
- Modify: `Source/vite.config.ts` (`test.include`)
- Modify: `Source/tests/room.live.mjs` (new block after "a room that does not exist")
- Modify: `docs/architecture.md` (step 2 "Connecting")

**Interfaces:**
- Produces: `originAllowed(origin: string | null, requestUrl: string): boolean` in `Source/worker/origins.ts`. It imports nothing from `cloudflare:*`, so vitest can load it.
- Produces: vitest now also runs `worker/**/*.test.ts` (Task 2 relies on this).

- [ ] **Step 1: Write the failing tests** in `Source/worker/origins.test.ts`

```ts
describe('originAllowed', () => {
  it('lets a request with no Origin through (not a browser)', () =>
    expect(originAllowed(null, 'https://bingo.codeoni.com/api/rooms')).toBe(true));
  it('lets the page through from its own address', () =>
    expect(originAllowed('https://bingo.codeoni.com', 'https://bingo.codeoni.com/api/rooms/abc234/socket')).toBe(true));
  it('lets a preview through from its own address', () =>
    expect(originAllowed('https://abc123-bingo.someone.workers.dev', 'https://abc123-bingo.someone.workers.dev/api/rooms')).toBe(true));
  it('lets local development through across ports', () => {
    expect(originAllowed('http://localhost:5173', 'http://127.0.0.1:8787/api/rooms')).toBe(true);
    expect(originAllowed('http://[::1]:5173', 'http://localhost:8788/api/rooms')).toBe(true);
  });
  it('refuses other sites, look-alikes and opaque origins', () => {
    expect(originAllowed('https://evil.example', 'https://bingo.codeoni.com/api/rooms')).toBe(false);
    expect(originAllowed('https://bingo.codeoni.com.evil.example', 'https://bingo.codeoni.com/api/rooms')).toBe(false);
    expect(originAllowed('http://bingo.codeoni.com', 'https://bingo.codeoni.com/api/rooms')).toBe(false);
    expect(originAllowed('https://codeoni.com', 'https://bingo.codeoni.com/api/rooms')).toBe(false);
    expect(originAllowed('null', 'https://bingo.codeoni.com/api/rooms')).toBe(false);
  });
  it('refuses a local page talking to the live game', () =>
    expect(originAllowed('http://localhost:5173', 'https://bingo.codeoni.com/api/rooms')).toBe(false));
});
```

- [ ] **Step 2: Extend vitest and run to see it fail**

Set `test.include` in `Source/vite.config.ts` to `['shared/**/*.test.ts', 'worker/**/*.test.ts', 'src/**/*.test.ts']` (the `src` pattern is used in phase 1; it matches nothing yet).
Run: `cd Source && npx vitest run worker/origins.test.ts`
Expected: FAIL, cannot resolve `./origins`.

- [ ] **Step 3: Implement `originAllowed` in `Source/worker/origins.ts`**

Exactly the Origin rule in Global Constraints. Local hosts: `new Set(['localhost', '127.0.0.1', '[::1]'])` compared against `URL.hostname`. A value that does not parse as a URL is refused. Head the file with a comment saying why: a browser sends cookies with a WebSocket handshake from any page, so a hostile page could otherwise open a socket that a later phase treats as signed in.

- [ ] **Step 4: Run the tests**

Run: `cd Source && npx vitest run worker/origins.test.ts`
Expected: PASS.

- [ ] **Step 5: Apply it in `Source/worker/index.ts`**

At the top of `fetch`, for any path starting with `/api/`: if `!originAllowed(request.headers.get('Origin'), request.url)` return `Response.json({ error: 'This address is not allowed to use the game.' }, { status: 403 })`. Update the file's header comment to say both routes check the Origin.

- [ ] **Step 6: Add the live check** to `Source/tests/room.live.mjs`, right after the "a code nobody made is refused" block

```js
// --- another site ---
{
  const made = await fetch(site + '/api/rooms', { method: 'POST', body: '{}', headers: { Origin: 'https://evil.example' } });
  assert.equal(made.status, 403);
  const code = await makeRoom();
  const socket = await fetch(site + '/api/rooms/' + code + '/socket', { headers: { Origin: 'https://evil.example' } });
  assert.equal(socket.status, 403);
  const own = await fetch(site + '/api/rooms', { method: 'POST', body: '{}', headers: { Origin: site } });
  assert.equal(own.status, 200);
  step('another site can neither make a room nor open its socket');
}
```

- [ ] **Step 7: Run the live test against a local copy**

Run (repo root): `cd Source && npm run build && cd .. && npx wrangler dev --port 8788` in one shell; `cd Source && node tests/room.live.mjs` in another.
Expected: ends with `All checks passed.` and prints the new step.

- [ ] **Step 8: Update `docs/architecture.md`** step 2: one sentence that the Worker first checks the page asking is the game's own address (or a local one while developing), and why.

- [ ] **Step 9: Commit**

```bash
git add Source/worker/origins.ts Source/worker/origins.test.ts Source/worker/index.ts Source/vite.config.ts Source/tests/room.live.mjs docs/architecture.md
git commit -m "feat: refuse other sites at the game's socket and room creation"
```

---

### Task 2: A random id for every room

**Files:**
- Create: `Source/worker/saved.ts`
- Create: `Source/worker/saved.test.ts`
- Modify: `Source/worker/room.ts` (`Saved` moves out; `load()` and `create()`)

**Interfaces:**
- Consumes: vitest running `worker/**/*.test.ts` (Task 1).
- Produces, in `Source/worker/saved.ts` (no `cloudflare:*` imports):
  - `interface Saved { game: Game; origin: string; lastActive: number; uid: string }` — `uid` documented as "random id of this room; codes are reused, this never is. A game's id will be `uid + ':' + round`."
  - `newSaved(game: Game, origin: string, now: number): Saved` — makes a fresh `uid`.
  - `readSaved(raw: unknown): { saved: Saved; changed: boolean } | null` — `null` for nothing stored; gives a room saved before this change a `uid` and reports `changed: true`; otherwise returns it as stored with `changed: false`.

- [ ] **Step 1: Write the failing tests** in `Source/worker/saved.test.ts`

```ts
const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'random' });

it('gives a new room a random id', () => {
  const a = newSaved(game, 'https://bingo.codeoni.com', 1);
  const b = newSaved(game, 'https://bingo.codeoni.com', 1);
  expect(a.uid).toMatch(/^[0-9a-f-]{36}$/);
  expect(a.uid).not.toBe(b.uid);
});
it('reads nothing as no room', () => expect(readSaved(undefined)).toBeNull());
it('keeps the id of a room that has one', () => {
  const stored = newSaved(game, 'x', 1);
  expect(readSaved(structuredClone(stored))).toEqual({ saved: stored, changed: false });
});
it('gives a room saved before ids existed one, and says so', () => {
  const old = { game, origin: 'x', lastActive: 1 };
  const read = readSaved(old)!;
  expect(read.changed).toBe(true);
  expect(read.saved.uid).toMatch(/^[0-9a-f-]{36}$/);
  expect(read.saved.game).toEqual(game);
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd Source && npx vitest run worker/saved.test.ts`
Expected: FAIL, cannot resolve `./saved`.

- [ ] **Step 3: Implement `Source/worker/saved.ts`** with the signatures above. Move the `Saved` interface and its comments out of `room.ts`.

- [ ] **Step 4: Run the tests**

Run: `cd Source && npx vitest run worker/saved.test.ts`
Expected: PASS.

- [ ] **Step 5: Use it in `Source/worker/room.ts`**

- `create()` saves `newSaved(newGame(code, settings), origin, Date.now())`.
- `load()` reads with `readSaved(await this.ctx.storage.get('room'))`; when `changed` is true it writes the record back with `this.ctx.storage.put('room', saved)` at once (not through `save()`, which would move `lastActive` and the alarm). Comment why: a sleeping room wakes many times; an id made on each wake and never stored would differ every time.

- [ ] **Step 6: Typecheck, unit tests, live test**

Run: `cd Source && npm run typecheck && npm test`
Expected: no type errors; all tests pass.
Run the live test as in Task 1 Step 7. Expected: `All checks passed.`

- [ ] **Step 7: Commit**

```bash
git add Source/worker/saved.ts Source/worker/saved.test.ts Source/worker/room.ts
git commit -m "feat: give every room a random id that outlives its code"
```

---

### Task 3: An optional account on a player

**Files:**
- Modify: `Source/shared/game.ts` (`Player`, `join`, `stateFor`; new exported types)
- Modify: `Source/shared/messages.ts` (`ClientMessage` join, `PlayerState`)
- Modify: `Source/shared/game.test.ts` (new `describe('accounts')`)

**Interfaces:**
- Produces, in `Source/shared/game.ts`:
  - `type AccountKind = 'guest' | 'full'`
  - `interface PlayerAccount { id: string; kind: AccountKind; handle: string | null }` — "who the player is on accounts.codeoni.com; null for a player with no account".
  - `Player.account?: PlayerAccount | null` (optional so rooms saved before it still type-check when read).
  - `join(game, key, name, now, random = Math.random, account: PlayerAccount | null = null): Seat | string` — the new parameter is stored on a **new** seat only; a returning player's seat is found by `key` exactly as today. (Phase 1 changes the lookup; do not anticipate it.)
- Produces, in `Source/shared/messages.ts`:
  - `ClientMessage` join becomes `{ type: 'join'; name: string; secret: string; ticket?: string }` — comment: "a signed pass from accounts.codeoni.com; the room ignores it until phase 1".
  - `PlayerState.account: { kind: AccountKind; handle: string | null } | null` — the account id is deliberately not sent to the other player.
- The room (`worker/room.ts`) and both hooks (`src/useRoom.ts`, `src/useSoloRoom.ts`) need no change: they call `join` without the new argument.

- [ ] **Step 1: Write the failing tests** in `Source/shared/game.test.ts`

```ts
describe('accounts', () => {
  const ann = { id: 'acc-ann', kind: 'full' as const, handle: 'ann' };

  it('seats a player with no account as before', () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
    expect(join(game, 'key-a', 'Ann', NOW)).toBe(0);
    expect(game.players[0]!.account).toBeNull();
    expect(stateFor(game, 0, [true, false], NOW).players[0]!.account).toBeNull();
  });

  it('keeps the account given with a new seat and shows its kind and handle, not its id', () => {
    const game = newGame('abc234', { word: 'BINGO', fill: 'random', starts: 'creator' });
    join(game, 'key-a', 'Ann', NOW, Math.random, ann);
    expect(game.players[0]!.account).toEqual(ann);
    expect(stateFor(game, 1, [true, true], NOW).players[0]!.account).toEqual({ kind: 'full', handle: 'ann' });
  });

  it('reads a player saved before accounts existed as having none', () => {
    const game = started();
    delete (game.players[0] as Partial<Player>).account;
    expect(stateFor(game, 0, [true, true], NOW).players[0]!.account).toBeNull();
  });
});
```

(Import `Player` as a type alongside the existing imports.)

- [ ] **Step 2: Run to see them fail**

Run: `cd Source && npx vitest run shared/game.test.ts`
Expected: FAIL (`account` is `undefined`; type errors on the new argument).

- [ ] **Step 3: Implement** the Interfaces above in `game.ts` and `messages.ts`. In `stateFor`, map `player.account` to `{ kind, handle }` or `null` (`?? null` for old saves).

- [ ] **Step 4: Run all tests and the typecheck**

Run: `cd Source && npm test && npm run typecheck`
Expected: all pass, including every existing test unchanged.

- [ ] **Step 5: Commit**

```bash
git add Source/shared/game.ts Source/shared/messages.ts Source/shared/game.test.ts
git commit -m "feat: let a player carry an account in the game state"
```

---

### Task 4: Verify phase 0 and open the pull request

**Files:** none changed.

- [ ] **Step 1: Unit tests** — `cd Source && npm test`. Expected: all pass (rules, game, computer, origins, saved).
- [ ] **Step 2: Typecheck and build** — `cd Source && npm run build`. Expected: exits 0, `dist/` written.
- [ ] **Step 3: Live test** — `npx wrangler dev --port 8788` (repo root), then `cd Source && node tests/room.live.mjs`. Expected: `All checks passed.` including "another site can neither make a room nor open its socket".
- [ ] **Step 4: Existing room survives the upgrade** — on `main`, run `wrangler dev`, start a link game in a browser and make one call; stop the server, check out this branch, build, start `wrangler dev` again on the same port (local storage persists in `.wrangler/`), and reload the room page. Expected: the game is still there and playable.
- [ ] **Step 5: Manual two-browser check** (`wrangler dev` on 8788, one normal window and one private window):
  - [ ] Start a link game in window A; open the link in window B; both see the game start.
  - [ ] Play to the end; both boards are shown; rematch works.
  - [ ] Close window B's tab mid-game and reopen the link; B gets the seat back.
  - [ ] `npm run dev` in `Source/` with `wrangler dev --port 8787`: a game works through Vite at `localhost:5173`.
  - [ ] Play against the computer; it works as before.
  - (A hostile page is not tried by hand: an `https` page cannot open a `ws://` local socket at all. The live test's 403 checks cover it.)
- [ ] **Step 6: Push and open the pull request** (after every check above is green)

```bash
git push -u origin improvements/phase-0-groundwork
gh pr create --base main --title "Phase 0: origin check, room ids, account field" --body "Groundwork for accounts: the socket and room creation refuse other sites; every room gets a random id that outlives its code; a player can carry an optional account in the shared state. No change to how the game plays. Plan: docs/plans/2026-12-16-phase-0-groundwork.md"
```

Merging and deploying are the owner's call.
