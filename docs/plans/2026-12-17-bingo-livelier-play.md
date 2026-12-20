# Livelier play: turn signal, clock setting, nudges and reactions

**Goal:** two people in a live game notice their turn, can hurry each other up, can react to each other, and can choose how long a turn lasts.

**Not here:** the look of the home page, board themes and general animation are designed separately. This plan adds plain controls and two class names (`ping`, `shake`) that the theme work can restyle.

## What the player sees

| When                              | You                                                                       | The other player                         |
| --------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------- |
| Your turn starts                  | Two soft notes, one pulse around the board, tab title "Your turn - Bingo" | Nothing new                              |
| You have not moved for 15 seconds | The notes again, a little louder, another pulse, "Still your turn."       | A "Nudge" button appears in the turn bar |
| They press Nudge                  | Three sharp pings, the board shakes, "Ann is waiting for you."            | "Nudged", then the button returns        |
| Someone reacts                    | A bubble by that player's name for 4 seconds, a small pop                 | The same bubble, no pop for the sender   |

```
 Ann (you)  B I N G O     Bob  B I N G O   ( Tick tock... )
 [ Bob's turn. You called 12.        Nudge      0:14 ]
 [ board ]
 [ React ]  [ Sound: on ]  [ Mute Bob ]
```

On the start form, after "Who goes first": **Time for each turn:** 30 seconds (chosen) / 1 minute / No limit.

## Decisions

### Reactions (the chat)

| Point           | Decision                                                                                                                                                                                     | Why                                                                                                 |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Kind            | Presets only, no typing                                                                                                                                                                      | Strangers will meet in the planned lobby; free text needs filters, reports and someone to read them |
| Where, how long | Bubble on the sender's score card, 4 seconds, a new one replaces the old                                                                                                                     | It is clear who spoke, and nothing covers the board                                                 |
| When            | While both seats are filled, including after the result; the tray is off while the other player is away                                                                                      | "Good game!" belongs at the end; nobody is there to see it otherwise                                |
| Stored          | No. Not in the room, the record or the database; missed if you are disconnected                                                                                                              | Nothing to moderate later and nothing for the deletion promise to cover                             |
| Limit           | One every 2 seconds per sender, checked by the room; the tray waits 2 seconds too. Extra ones are dropped silently                                                                           | One number is easy to keep and to test                                                              |
| Mute            | "Mute Bob" hides their reactions and their nudges in this browser. Kept in `sessionStorage` as `bingo-muted:CODE`, so it lasts through refreshes and rematches. The other player is not told | Muting should not start an argument. Your own 15-second reminder still works, so you lose nothing   |

Only the id travels. The fixed list lives in `shared/reactions.ts`; an unknown id is dropped by the room and ignored by the app.

| Emoticon id | Character               |     | Taunt id  | Text                       |
| ----------- | ----------------------- | --- | --------- | -------------------------- |
| `clap`      | U+1F44F clapping hands  |     | `nice`    | Nice one!                  |
| `laugh`     | U+1F602 tears of joy    |     | `thanks`  | Thanks, I needed that one! |
| `wow`       | U+1F62E open mouth      |     | `saw-it`  | Saw that coming.           |
| `think`     | U+1F914 thinking        |     | `final`   | Is that your final answer? |
| `phew`      | U+1F605 cold sweat      |     | `tick`    | Tick tock...               |
| `cool`      | U+1F60E sunglasses      |     | `fire`    | My board is on fire.       |
| `luck`      | U+1F91E crossed fingers |     | `not-yet` | Not so fast!               |
| `party`     | U+1F389 party popper    |     | `gg`      | Good game!                 |

### The turn signal

- **Sound:** made with Web Audio in `src/sound.ts`, no files. Values: `turn` sine 660 then 880 Hz, 120 ms each, gain 0.08; `waiting` the same twice, gain 0.12; `nudge` square 1200 Hz, three of 80 ms, 90 ms apart, gain 0.15; `pop` sine 520 Hz, 60 ms, gain 0.05. Reason: nothing to download, and easy to tune.
- **Before the first press:** browsers keep an audio context suspended until the person presses something. The app creates or resumes one context on `pointerup` and `keydown`. Whoever made the game has already pressed a button. A friend who opens the link may not have, so until the context runs the control reads "Press anywhere for sound" and the visual signal does the work. Missed sounds are not queued.
- **Control:** one Sound on/off button in the game, on by default, kept in `localStorage` as `bingo-sound`. Reason: one switch people can find is better than levels.
- **Background tab:** the title changes to "Your turn - Bingo", or "You were nudged - Bingo", and returns to "Bingo" when you move or leave. No name in the title, since names may get much longer. The 15-second reminder is one `setTimeout`, not a count on the 250 ms ticker, because browsers slow repeating timers in hidden tabs to as little as once a minute. A phone that has suspended the tab stays silent; only push notifications would fix that, and they are left out.
- **Reduced motion:** no pulse and no shake. A steady thicker outline shows your turn, and the nudge text does the rest.
- **Screen readers:** one hidden polite live region says "Your turn. Bob called 12.", "Still your turn. 15 seconds left.", "Bob is waiting for you." and "Bob: Tick tock...". Today the whole turn bar, ticking clock included, is `role="status"` (`RoomScreen.tsx`, `Turn`), so it can be read out every second. The role moves to the new region.
- **Once per turn:** a turn is `round + ':' + called.length`. A state re-sent because someone reconnected does not ping again.

### The nudge

- **Your own reminder** is made in your browser from the turn's start time. Once per turn. Reason: it needs no message, so it works with the other player gone.
- **The button** appears 15 seconds into the other player's turn. The room checks everything: game being played, not your turn, 15 seconds passed by its own clock, the other player connected, and the gap since the last nudge.
- **How often:** 10 seconds apart for the first three in a turn, then once a minute. With 30 seconds that allows two; with no limit it never becomes a siren.
- **Away:** the button gives way to "Bob is away". The room refuses too. Nothing is saved up for their return, when they get the normal turn signal.
- **Sound off:** they still get the shake, the text and the title. The sender is not told that sound is off.
- A nudge never changes the deadline or the game.

### The clock setting

Values are `30 | 60 | 0` seconds, where **0 means no limit**. Not `null`: a missing value must read as 30, and `?? 30` would turn `null` into 30 by accident.

| Step                   | What happens                                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home form (`Home.tsx`) | Sends `turnSeconds` with `fill` and `starts`                                                                                                                                                            |
| `readSettings`         | Missing reads as 30. Anything except 30, 60 or 0 is refused (400), like the other settings                                                                                                              |
| Stored game            | `turnSeconds?` and `turnStartedAt?` on `Game`, both optional so older rooms read. A rematch keeps the setting                                                                                           |
| Deadline               | Set in one new helper, `beginTurn`, used by `startWhenReady` and `markAndMoveOn`; `null` for no limit. `turnTimedOut` already returns false for `null`                                                  |
| Alarm                  | No change. `nextAlarmAt` already skips a missing deadline and picks the record retry or the clean-up day                                                                                                |
| Forfeit                | Three missed turns, with 30 or 60 seconds. Cannot happen with no limit                                                                                                                                  |
| Turn bar               | Counts down, or says "No limit" without the low-time flashing                                                                                                                                           |
| Record and stats       | No new column. Timed games keep "lost on the clock"; nothing reads the setting yet                                                                                                                      |
| Never finished         | With no limit, the room closes a day after its last move or join and is recorded as "not finished", as today. `statsLine` leaves those out. The form says "The game closes after a day without a move." |

**While it is being released.** A room that is awake can keep the old code for up to 5 minutes, and sleeping sockets stay open across a release, so old and new do meet:

| Case                    | Result                                                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Room stored before this | No `turnSeconds`: 30. No `turnStartedAt`: deadline minus 30 seconds                                                                                                                                          |
| Old tab, new room       | `useRoom` treats an unknown message as an error with no text, so it shows nothing. In a no-limit game an old tab would show a flashing "0s" until refreshed. That needs an old tab joining by code; accepted |
| New tab, old room       | Missing fields read as 30 seconds. Nudge shows only when `turnStartedAt` was sent. A reaction is ignored by the old room for those minutes; accepted                                                         |
| Release rolled back     | A no-limit game gets 30-second turns from its next move. Nothing is lost                                                                                                                                     |

### Against the computer

It gets the pulse, the 15-second reminder with its sound, the title and the Sound button. It gets no turn sound (the computer answers in about a second, so it would chirp all game), no nudges, no reactions and no mute. The clock stays at 30 seconds. Note for whoever changes that: with a `null` deadline the timer in `useSoloRoom.ts` would fire again and again.

### Cost and abuse

- **No storage writes.** A nudge or reaction must return before `save()`, which writes two rows (the game and the alarm) and moves the clean-up day.
- **Limits live on the receiver's socket**, in the small note that already holds the seat. A room can sleep after 10 idle seconds and forget its memory, but the note survives. On the receiver's side, a sender cannot reset a limit by reconnecting. It costs no row.
- **Messages:** outgoing ones are free, 20 incoming count as one request. A reaction every 2 seconds for an hour is 90 requests, and keeps the room awake for about 450 of the 13,000 GB-seconds in the free daily allowance.
- **Flooding:** dropped messages still wake the room, as any message does today. Only the two seated players can send them. A limit on all messages belongs with the lobby.

## As built: what changed since this plan was written

Pull request 1 is live. First moves, missed turns, pause and give up (`2026-12-17-bingo-fair-play.md`) came in between. Where this section and the rest differ, this section holds. Pull requests 2, 3 and 4 are built together on `features/nudges-and-taunts`.

| Point                | Now                                                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First moves          | 15 seconds with a 30-second or 1-minute clock. "No limit" has no clock at all, so none for a first move either: a game can be played over a day                                         |
| Missed turns         | The second miss in a game loses it, with 30 or 60 seconds. Cannot happen with no limit                                                                                                  |
| Pause                | Refused with no limit ("This game has no clock to pause."), and the button is not shown                                                                                                 |
| Give up              | As now, with any clock                                                                                                                                                                  |
| Start of a turn      | `turnStartedAt` on the game, sent in the state. After a pause it is moved on, so the time already used still counts. A room saved without it: the deadline minus the length of the turn |
| Reminder and nudge   | 15 seconds after the start of a turn; 7 seconds into a 15-second first move                                                                                                             |
| Nudge while paused   | Refused                                                                                                                                                                                 |
| Where a nudge shows  | The button sits in the turn bar, which keeps its height                                                                                                                                 |
| Questions at the end | Both as recommended: a no-limit game can simply be left, and there is no typed chat                                                                                                     |

## Tasks

Four pull requests, each live on its own. Branches: `features/turn-signal`, `features/turn-clock-setting`, `features/nudge`, `features/reactions`. Write the tests first. Before each merge: `npm test`, `npm run build`, `node tests/room.live.mjs`, and one game by hand in two browsers.

Work on board sizes and on longer names is under way and may also touch `shared/game.ts` and `Home.tsx`. Start pull request 2 from the latest `main`.

### Pull request 1: the turn catches your attention (browser only)

1. **Sound.** Create `src/sound.ts`: `type Sound = 'turn' | 'waiting' | 'nudge' | 'pop'`, `playSound(sound)`, `soundReady(): boolean`, `unlockSound()`, `soundOn()`, `setSoundOn(on)`. If Web Audio is missing, everything does nothing.
   - Verify: by hand in Chrome, Firefox and Safari, and on an iPhone with the silent switch both ways. Note what the switch does in the pull request.
2. **When to signal.** Create `src/attention.ts` with plain functions `turnKey(state): string`, `turnJustStarted(before, after): boolean`, `reminderAt(state): number | null` (here deadline minus 15 seconds, since every turn is 30) and `titleFor(state, nudged): string`, plus the hook `useAttention(state, clockAhead, { turnSound })`.
   - Tests, `src/attention.test.ts`: my turn starts; the same turn sent again gives nothing; the first state after a refresh gives no sound; a rematch that starts with me; a reminder time already past is skipped; titles for my turn, their turn and finished.
3. **Show it.** `RoomScreen.tsx`: `ping` on `.sheet`, the Sound button, the hidden live region, and no `role="status"` on the turn bar. `styles.css`: `ping`, the reduced-motion outline and a hidden-text class.
   - Verify: leave the tab hidden for 6 minutes in an open game and check the reminder; turn reduced motion on; listen with a screen reader and confirm it no longer counts down.
4. **Docs.** README: the sound choice is kept in the browser.

### Pull request 2: choose the clock

1. **The game.** `shared/game.ts`:

   ```ts
   export type TurnSeconds = 30 | 60 | 0; // 0 is no limit
   interface Settings {
     word: string;
     fill: Fill;
     starts: Starts;
     turnSeconds: TurnSeconds;
   }
   interface Game {
     /* as now */ turnSeconds?: TurnSeconds;
     turnStartedAt?: number | null;
   }
   ```

   `TURN_SECONDS` stays as the default. Add `beginTurn(game, now)`. `finish` clears `turnStartedAt`. `shared/messages.ts`: `RoomState` gains `turnSeconds: TurnSeconds` and `turnStartedAt: number | null`.
   - Tests, `game.test.ts`: the three values, missing, and refused values (`null`, `45`, `'60'`); the deadline for each at the start, after a call and after a rematch; no limit never times out; an old game with neither field still gets 30 seconds and a worked-out start time.
   - Tests, `saved.test.ts`: a no-limit game wakes at the clean-up day, or at the retry when a record waits. `record.test.ts`: such a game left behind is "abandoned".

2. **The app.** `Home.tsx`: the choice. `RoomScreen.tsx`: "No limit", and minutes as `1:00`. `attention.ts`: `reminderAt` becomes the turn's start plus 15 seconds, with missing fields read as 30 seconds. `useSoloRoom.ts`: pass `turnSeconds: 30`.
3. **Live test.** Make rooms with 60 and 0 and check `deadline`; `turnSeconds: 45` answers 400.
4. **Docs.** README, `docs/design.md` (Clock) and `docs/architecture.md` (steps 5, 6 and 11) say 30 seconds today.

### Pull request 3: nudge

1. **Messages.** `shared/messages.ts`:

   ```ts
   ClientMessage: | { type: 'nudge' }
   ServerMessage: | { type: 'nudge'; from: Seat; nextAt: number } // sent to both; nextAt is by the room's clock
   ```

2. **The rule.** Create `worker/signals.ts`, plain functions with no Cloudflare in them:

   ```ts
   interface SocketNote { seat: Seat; nudges?: { turn: string; count: number; at: number }; reactedAt?: number }
   nudge(game: Game, from: Seat, note: SocketNote, now: number): { note: SocketNote; nextAt: number } | string | null
   ```

   A string is an error to show ("You can nudge again in a moment."). `null` is dropped silently, for a turn that has just passed. `NUDGE_AFTER_SECONDS = 15` goes in `shared/game.ts`, where the app uses it too.
   - Tests, `worker/signals.test.ts`: at 14.9 and 15 seconds; on your own turn; not playing; gaps of 10, 10 and then 60 seconds; a new turn starts afresh; a note from before this change (`{ seat }` only); an old stored game with no `turnStartedAt`.

3. **The room.** `worker/room.ts`: handle `nudge` after the seat check and return before `save()`. Find the open socket of the other seat; with none, answer "The other player is away." Save the new note there and send to both.
4. **The app.** `useRoom.ts`: handle `state`, `error` and `nudge` by name and ignore any other type; return the latest nudge. `RoomScreen.tsx`: the button, with its space kept free so the bar does not jump, plus `shake`, the text, and "Mute" (in `src/mute.ts`).
5. **Live test.** In a no-limit game: an early nudge is refused; one after 15 seconds arrives; a second at once is refused; one 11 seconds later arrives, which gives the room time to sleep; `called` and `deadline` have not changed. Adds about 30 seconds; update the stated length.

### Pull request 4: reactions

1. **The list.** Create `shared/reactions.ts`: `REACTIONS`, `type ReactionId`, `isReaction(id: unknown): id is ReactionId`. Messages: `{ type: 'reaction'; id: ReactionId }` to the room, and the same with `from: Seat` to both players.
   - Tests, `shared/reactions.test.ts`: ids are unique; unknown ids, non-strings and `'toString'` are refused.
2. **The room.** `worker/signals.ts`: `reaction(note, id, now): SocketNote | null`, 2 seconds apart by `reactedAt`. `room.ts`: the same early return as a nudge. The sender gets a copy only when it was delivered.
   - Tests: at 1.9 and 2 seconds; a bad id; nudge and reaction limits do not affect each other.
3. **The app.** Create `src/Reactions.tsx`: the React button, a tray of 16 real buttons with spoken names, closed by Escape, and the bubble. Mute now covers reactions.
   - Verify: on a 360-pixel-wide phone, with a very long name, and muted.
4. **Live test.** A reaction reaches both; a second at once does not arrive; an unknown id does not; a player who reconnects gets no old reaction.
5. **Docs.** README, "What it keeps": reactions and nudges are passed on and never stored. `docs/design.md`: chat leaves the "not in the first version" list.

## Left out on purpose

- Typed chat, and any history of reactions.
- Push notifications, phone vibration, volume levels and a choice of sounds.
- Other clock lengths, a clock for the whole game, and changing the clock during a game.
- Storing the clock setting in the history.
- A clock choice, reactions or taunts from the computer.
- Keeping the keyboard's place on the board between turns (the numbers are disabled while you wait). Worth its own small fix.

## Questions for the owner

1. **With no limit, may a losing player simply leave?** Today the clock turns leaving into a loss. With no limit the game ends a day later as "not finished" and counts for nobody. Recommendation: accept that for games shared by link, and do not offer "No limit" in the lobby or in ranked games. The other answer adds a "claim the win" rule to the room.
2. **Are presets enough, with no typing?** Recommendation: yes, and please change any line in the list you do not like. Typing would need filtering, reporting and a rule on what is kept, and would be a plan of its own.

## Sources checked

Cloudflare: [WebSockets and socket notes](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), [room lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/), [code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/), [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). Browsers: [sound before a press](https://developer.chrome.com/blog/autoplay), [what counts as a press](https://developer.mozilla.org/en-US/docs/Web/Security/User_activation), [timers in hidden tabs](https://developer.chrome.com/blog/timer-throttling-in-chrome-88).
