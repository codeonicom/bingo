# Bringing players to Bingo: implementation plan

**Goal:** someone who visits codeoni.com sees that Bingo exists and can start a game in one press, and every invite a player sends shows what it is.

**Two parts, two pull requests.** They do not depend on each other. Part 1 is in this repository, part 2 in `codeoni.com`.

**Already done:** Bingo is first in the Playground (codeoni.com pull request 26).

**Starting point, 17 December 2026:** 50 visits and 22 finished games, from the totals on codeoni.com. Compare against these two weeks after both parts are live.

## Rules for both parts

- Branches: `features/invite-previews` here, `features/bingo-on-home` in codeoni.com. Each lands by pull request.
- No new dependencies.
- A preview never wakes a room. Chat apps open a link to build its preview, so that must not read, create or join a game.
- A preview says nothing about the game or its players. Anyone who has the link can see the preview, so the inviter's name stays out of it.

---

## Part 1: Bingo

### Task 1: Previews for invites and the front page

**Files:** `wrangler.jsonc`, `Source/index.html`, new `Source/worker/preview.ts` and `Source/worker/preview.test.ts`, `Source/worker/index.ts`, new `Source/public/preview.png` and `Source/public/invite.png`, `docs/architecture.md`.

What a chat app shows:

| Address   | Title                                  | Text                                                                                              | Picture        |
| --------- | -------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------- |
| `/`       | Bingo for two, played live             | Share a link, take turns calling numbers, and cross out BINGO first. Free, and no sign-up needed. | `/preview.png` |
| `/r/CODE` | You've been invited to a game of Bingo | Open the link to take your seat. Free, and no sign-up needed.                                     | `/invite.png`  |

- [ ] Draw both pictures at 1200×630 in the game's own look: cream paper, a 5×5 board with one finished line, and the title in large type that can be read at thumbnail size. Keep each under 300 KB.
- [ ] Put the front page's tags in `index.html`: `og:title`, `og:description`, `og:image`, `og:url`, `og:type`, `og:site_name` and `twitter:card` (`summary_large_image`). Picture addresses are complete ones, starting `https://bingo.codeoni.com`.
- [ ] Write tests for `invitePage(page: Response): Response`: the title and the matching tags are the invite's, `og:url` is removed, `robots` is `noindex`, and the rest of the page is unchanged.
- [ ] Write `invitePage` with `HTMLRewriter`. These tests need the Workers runtime, so name the file `preview.d1.test.ts` if the existing test settings require it.
- [ ] In `wrangler.jsonc`, name the files binding `ASSETS` and add `/r/*` to `run_worker_first`. In `worker/index.ts`, answer `GET` and `HEAD` for `/r/CODE` with `invitePage(await env.ASSETS.fetch(request))`. It never touches `env.ROOMS`.
- [ ] Verify on a local copy: `/r/abc234` has the invite's tags and still opens the game; `/`, `/solo` and `/me` are unchanged; the live test (`room.live.mjs`) passes.
- [ ] Verify once live: send an invite in one real chat app and look at it.

### Task 2: Challenge a friend, after a computer game

**Files:** `Source/src/RoomScreen.tsx`, `Source/src/Home.tsx`, new `Source/src/startRoom.ts` and its test, `Source/src/App.tsx`.

- [ ] Move the request that makes a room out of `Home.tsx` into `startRoom(settings): Promise<string>`. It returns the code, or throws with the message to show. Test both outcomes. `Home` uses it and behaves as before.
- [ ] In the result panel of a computer game, add a second button, **Challenge a friend**, beside "Play again". It makes a room with the usual settings (shuffled boards, random start) and opens it, where the invite link is waiting to be copied.
- [ ] While it works the button says "Starting…" and cannot be pressed twice. If it fails, the message shows under the buttons and the finished game stays on screen.
- [ ] A game between two people does not get this button.
- [ ] Verify in a browser: finish a computer game, press it, open the link in a second browser and play a turn.

---

## Part 2: codeoni.com

### Task 3: A Bingo game on the home page

**Files:** `Source/index.html`, new `Source/assets/scripts/bingo-demo.js` and `tests/bingo-demo.test.mjs`, `Source/assets/scripts/main.js`, `Source/assets/styles/home.css`, `Source/assets/styles/phone.css`.

A panel between the banner and the three tiles:

```
+--------------------------------------------------------------+
|  LIVE GAME                              [x][x][x] G O       |
|  Bingo, for two.                       +--+--+--+--+--+      |
|  Take turns calling numbers.           | 7|██|12| 3|21|      |
|  Cross out all five letters first.     |██|██|██|██|██|      |
|                                        |19| 5|██|24| 9|      |
|  [ Play the computer ] [ Challenge     | 1|██|16|██|11|      |
|                          a friend ]    |22|14| 8|██| 2|      |
|  22 games played                       +--+--+--+--+--+      |
+--------------------------------------------------------------+
```

The board plays itself: a number is called every 1.2 seconds, finished lines light up and cross out a letter, and a new board starts 4 seconds after the word is complete. It is a picture of the game, not the game: one board, no server, nothing counted.

- [ ] Write tests, then the rules, as plain functions: `newBoard(random)` gives 1 to 25, each once; `finishedLines(board, called)` finds rows, columns and both diagonals.
- [ ] Draw it. "Play the computer" opens `https://bingo.codeoni.com/solo`, and "Challenge a friend" opens `https://bingo.codeoni.com/`. Both open in a new tab, like the other links to it.
- [ ] It runs only while it is on screen and the tab is in front. For someone who has asked for less motion, it shows one still board with two lines finished.
- [ ] The board is hidden from screen readers; the heading, text and buttons say everything it does.
- [ ] On a phone the board sits under the text, and the buttons stay on the first screen of the panel.
- [ ] It is a standard panel, not a featured one: the Blog tile already has the one accent offset on the page.
- [ ] Move Bingo to the top of the Projects tile.
- [ ] Add the panel to the Specification on `/projects/codeoni`.
- [ ] Verify at 375, 1280, 2000 and 3390 pixels, dark and light, with less motion on, and after moving to another page and back (one timer, never two).

---

## Left out on purpose

- **The inviter's name in the preview.** It would mean reading the room for every preview, and showing the name to anyone who has the link.
- **A share button that opens the phone's share sheet.** Useful, but copying the link works everywhere today. Worth adding if few computer games lead to an invite.
- **Posts on X, Medium or YouTube.** Those are yours to publish. They work better once a shared link has a picture, so part 1 comes first.

## Order

Task 1, task 2, pull request, merge. Then task 3, pull request, merge. A merge to `main` puts that part live, so each one waits for the owner's go-ahead.
