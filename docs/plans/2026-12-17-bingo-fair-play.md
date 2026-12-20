# Fair play: first moves, missed turns, pause, give up, and getting back to a game

**Goal:** nobody is left waiting for a player who is not there, a player can stop for a moment or give up, hears when the other player arrives, and can find their way back to a game.

## The rules

| Rule                 | Exactly                                                                                                                                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First moves          | Each player has 15 seconds for their own first move of a round. If it runs out, the game is called off: nobody wins or loses, and it does not count in stats or in the public total. Both can press "Play again".            |
| After that           | A turn is 30 seconds, as before. The first time a player's turn runs out, a number is called for them. The second time in the same round, they lose. Calling a number yourself no longer clears the count.                   |
| Pause                | Once both have made their first move, each player may pause once a round, on either player's turn. Nobody can call while it is paused. It ends by itself after 2 minutes, or sooner if the player who paused presses Resume. |
| More time            | While it is paused, the other player can give more time. That sets the pause to end 2 minutes from then. They can do it again.                                                                                               |
| After a pause        | The turn goes on with the time that was left, and at least 5 seconds.                                                                                                                                                        |
| Give up              | Asks once more before it happens. The other player wins ("resign"). Before both have made their first move it calls the game off instead. It works during a pause.                                                           |
| Against the computer | No 15-second limit, since nobody is waiting. The rest is the same; there is nobody to give more time.                                                                                                                        |
| Joining              | A short sound for the player who was waiting, and the tab says "Bob joined - Bingo" until they look at it. A Sound on/off button in the game is remembered in the browser.                                                   |
| Games in progress    | The front page lists this browser's games that are waiting or being played, with whose turn it is and a button back.                                                                                                         |

No database change: `games.reason` already allows `resign` and `abandoned`.

## Part 1: the game and the room

**Files:** `Source/shared/game.ts`, `shared/messages.ts`, `shared/computer-report.ts`, `worker/room.ts`, `worker/index.ts`, `worker/computer-report.ts`, their tests, `Source/tests/room.live.mjs`.

```ts
export const FIRST_MOVE_SECONDS = 15;
export const TURN_SECONDS = 30;
export const TIMEOUTS_TO_FORFEIT = 2;   // in one round, not in a row
export const PAUSE_SECONDS = 120;
export const RESUME_AT_LEAST_MS = 5000;

Result.reason: 'win' | 'draw' | 'forfeit' | 'resign' | 'abandoned'   // abandoned has no winner
Player:  pauseUsed?: boolean
Game:    pause?: { by: Seat; left: number } | null   // left: what remained of the turn, ms
         solo?: boolean                              // against the computer: no first-move limit
Game.deadline: while paused, when the pause ends. So the room's one alarm needs no change.

pause(game, seat, now): string | null
resume(game, seat, now): string | null      // only the player who paused
moreTime(game, seat, now): string | null    // only the other player
giveUp(game, seat): string | null

ClientMessage adds: { type: 'pause' } | { type: 'resume' } | { type: 'more-time' } | { type: 'give-up' }
RoomState adds: pause: { by: Seat } | null; started: boolean   // both have made their first move
PlayerState adds: pauseUsed: boolean
```

- New fields are optional on `Game` and `Player`, because rooms saved by the old code are read back.
- `turnTimedOut` ends a pause, calls the game off, calls a number, or forfeits. It returns true for each.
- A rematch clears timeouts, the pause and `pauseUsed`.
- The room adds nothing to the public total for a game that was called off.
- A computer game that was given up is reported and counts as a loss; one that was called off is not reported.
- `POST /api/rooms/CODE/status` with `{ secret }` answers `{ phase, yourTurn, opponent, paused }` to a browser that holds a seat, and 404 to anyone else, or when there is no such room. It only reads: it saves nothing, moves no alarm and shows nobody as connected.

## Part 2: the app

**Files:** new `Source/src/sound.ts`, `src/myGames.ts` and tests, `src/GamesInProgress.tsx`; `RoomScreen.tsx`, `Home.tsx`, `useRoom.ts`, `useSoloRoom.ts`, `styles.css`, `README.md`, `docs/architecture.md`, `docs/design.md`.

- The turn bar says what is at stake: "Make your first move, or the game is called off." and, after one miss, "Miss one more turn and you lose."
- Paused: "Bob paused the game." with the time left. The other player gets "Give more time"; the one who paused gets "Resume".
- Under the board: Pause, Give up, Sound.
- `sound.ts` uses Web Audio, no files. Browsers keep sound off until the first press, so it is unlocked on the first press anywhere.
- `myGames.ts` keeps up to 5 room codes in `localStorage` (`bingo-games`). A code is added when the room first answers and dropped when its game ends or is gone.

## Left out on purpose

- Finding a game from another device. The list is this browser's. A list by account needs a table of live games, and belongs with the lobby.
- The turn sounds, nudges, clock choice and reactions in `2026-12-17-bingo-livelier-play.md`, which build on this.
