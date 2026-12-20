# Bingo: design

What the game is, what the first version does and does not do, and why it is built the way it is. [architecture.md](architecture.md) describes how the code carries this out.

## The game

Two players agree on a word; its length sets the size of the board. A five-letter word gives a 5×5 board holding the numbers 1 to 25. Each player has their own arrangement of the numbers. They take turns calling a number, and a called number is marked on both boards. Every completed row, column or diagonal crosses out one letter of the word. The first to cross out the whole word wins.

## Goals

- Two people can play a full game in real time by sharing a link, on a phone or a desktop.
- It runs on Cloudflare Workers, and the game itself fits well inside the included allowances, with nothing to look after.
- The server is the referee: the rules, the turns and the clock run there, so a browser cannot cheat.
- A dropped connection or a refresh resumes the game.
- The code is small enough to read in one sitting, as an example of a real-time game room on Cloudflare.

## Not in the first version

A lobby and public challenges, friends, ranking, typed chat, more than two players, and a choice of word or board size in the app. Each can be added without changing the core. Sign-in is optional and comes from the CodeOni Passport. With an account, a player gets their game history and stats (below); friends, the lobby and ranking are not built.

## What would make it a failure

- A game that gets stuck: a turn that never ends, or a room nobody can rejoin.
- A game that only lives in memory.
- A game that is lost from a player's history, or counted twice, because a write failed or was repeated.
- A design so general that the code for a two-player room is hard to follow.

## History and stats

A finished game with at least one account in it (a guest counts) leaves a record: when it was played, how it ended, the numbers called, both final boards, what a replay needs (who started, the settings, each call with who made it and how long the turn ran, and the boards each player was given on the way to the one they played) and each player's account and the name they played under. Every board a room deals or accepts is also counted in an anonymous index that is linked to no account, name or game, even in a game with no account in it. Games against the computer, which are played in the browser, are reported once when they end and counted in a line of their own; their boards (made in the browser, so kept apart from the server's) are counted in the index only with a game that is reported and recorded. Two pages show it: **My games** (`/me`) is the player's own numbers and games, with each finished board drawn; a **profile** (`/u/USERNAME`) is a full account's overall numbers, plus the viewer's record against them when the viewer has an account. The list of games is private to its owner. The README says what is kept and what happens when an account is deleted.

## The board index page

`/boards` is a public page of the app that shows the index of boards, honestly and with a straight face: how many boards the server has dealt and how many of those were different, how many different shapes, and how far that is from all 25! of them. `/boards/NUMBER` looks one board up by its number (any number from 0 to 25! - 1, dealt or not: the board is computed, not stored) and says whether it has been dealt and the day it was first seen. It is linked from the footer of every page ("Board index"); the header has no room for it on a phone. It has the app's own look and both colour schemes, with nothing of its own beyond the rules below. The numbers about the server's dealing are never mixed with the figures from games against the computer, which the page does not show yet.

- **Layout:** one column of cards, 760 pixels wide at most, in this order: the lookup (only when an address names a number), how far along (the count of different boards, "of", all the boards there could be, "boards"), the count (dealt, different, shapes, boards there could be), the last board this browser played (when it has one), "At this rate" (only once there is a full day of data), where the boards fall, the first board, and the lookup (when no number is in the address). Before the first board the page says "No boards yet." and keeps only the count and the lookup.
- **Numbers:** the big numbers are written in groups of three with thousands commas, in tabular figures, and wrap only between groups, never inside one, so 15,511,210,043,330,985,984,000,000 folds onto two or three lines at 360 pixels wide and never scrolls sideways. The headline figures use the display face; the share is set in the mono face. Every figure is exact; a rounded one says "about".
- **The share and the bar:** the share of all boards is written out in full with every zero after the point and three significant digits, the zeros in the quiet colour and the digits that matter in ink. The bar under it is drawn at the true width, so it never visibly moves, and the page says "The bar is to scale." It is a progress bar for a screen reader, with its meaning in words (the share, and the two counts) as its text.
- **The number line:** 100 bars for 100 equal parts of the range from board 0 to the last board, for the boards made by chance, with the first and last numbers under it. It is a picture described in words for a screen reader (how many boards, in how many of the parts, and the busiest part). An empty part is a thin tick, a part with boards a bar in the page's orange.
- **A board:** drawn with the game's own board (`Board`, in a sheet in the player's theme), with no calls on it, beside its number, the name of the pattern when it is one, whether and how often it was dealt, and its shape number with how many boards share it (32 on 5 by 5).
- **Colour and type:** only the colour pairs the contrast test holds (ink and soft on the page and cards, the orange text colour for what needs notice); the bar's track is outlined in the quiet ink. The text is the app's, the numbers the display face with tabular figures.
- **Motion:** a found board fades in over a quarter of a second; with reduced motion asked for there is none. Nothing else moves.
- **Words:** dry and short; it never explains the joke. A number that is not a board gets a kind message that says what to do (digits only, nothing below 0, nothing past the last board).
- **Sizes:** the page shows 5 by 5 only. The API answers 4 to 8.

## The board builder

How a player in a Build room makes their board. It is drawn from the theme's variables, so it fits Paper, Chalkboard and Bingo hall, light or dark, and it is built for a thumb at 360 pixels wide.

- **Order, top to bottom:** "Build your board", the setup clock and what the other player is doing, the board, the board's own number, one line saying what was just done, **Use this board** (as wide as the page, at least 56 pixels tall), Jumble and Undo, Start empty and Fill the rest, then "Start from a pattern".
- **The board** is a square grid of squares at least 44 pixels across (about 58 at 360 wide). A number never changes its square's size, the lines of words under it keep their height (three lines for the line about what was just done, two for the number), and numbers are in tabular figures, so nothing moves when a board is swapped, jumbled or replaced; this was measured at 360 pixels across all nine patterns, a swap and a jumble.
- **Swapping:** tap a square (it turns orange and grows a little), then another, and they trade places; tap the same one again, or press Escape, to put it back. With a mouse, drag one onto another to swap them (the one dragged fades, the one under the pointer gets a dashed outline). A finger only taps, one square and then the other: dragging is for a mouse, so a thumb that starts on the board still scrolls the page (the squares have `touch-action: manipulation`). Even on an 8 by 8 board at 360 pixels the squares fit the width, with a tighter gap and smaller numbers. With a keyboard there is one tab stop on the board; the arrow keys move about and stop at the edges, Home and End go to the ends of the row, Enter or Space picks up and puts down, and Shift with an arrow moves the number to the next square. Each square is named by where it is and what it holds ("row 2, column 3: 17"), and each change is said in a status line a screen reader reads in full ("Swapped 17 and 4. 4 is now in row 2, column 3, and 17 in row 1, column 2.") while the screen shows the short half.
- **Patterns:** nine buttons in three columns, each at least 80 pixels tall with a 40-pixel picture of the pattern (squares faint where the numbers are low and solid where they are high, so the path of 1, 2, 3 shows) and its name; the description from `shared/patterns.ts` is the button's tooltip and is read by a screen reader. The pattern the board is exactly, if any, is outlined. Only patterns that exist for the board's size are offered.
- **Words** (the builder's own): "Build your board"; "Dealt for you."; "Jumbled. 19 jumbles left." (or "1 jumble left", "No jumbles left."); the pattern's name and description; "7 picked. Pick the square to swap it with."; "Swapped 7 and 17."; "Put back."; "Undone."; "Cleared. Tap a square to place 1."; "3 placed. Next is 4."; "The rest are placed at random."; "Your board is back as you left it."; "The board has a number once every square is filled."; "Board no. N of 15,511,210,043,330,985,984,000,000". The clock: "42s left. When time runs out you play the board you see." (in the orange text colour for the last 10 seconds); alone, "Take your time. You get 60 seconds once your friend joins."; the other player, "Bob is still building." or "Bob has used their board." and "They are away right now." A refusal from the room replaces the line about what was just done. After using the board: "This is your board", the board as it will be played, and "Waiting for Bob to use their board." (with the clock) or "Your board is ready. The game starts when your friend has joined and used theirs." When the clock played a board: "Time ran out, so you are playing the board you had on screen."
- **Motion** is short and says what happened: the two swapped squares pop for 0.4 seconds, a new board from the room is dealt in over about 0.5 seconds, and pressing a button moves it a pixel. With reduced motion asked for, nothing moves; the picked square is outlined instead of enlarged.
- **Time:** with a second left on the clock the board on the screen is sent as it stands, so "the board you see" is the board played. The room waits 2 seconds past the deadline the players see before it acts, so a board sent then still arrives; one that arrives after the room has acted is refused with "The game has already started.", which the match screen does not show. What the player is told afterwards is what the room did (`boardByClock`), tied to that round: "Time ran out, so you are playing the board you had on screen."; "Time ran out before your last changes reached the room, so you are playing the board it had for you."; "Time ran out, so the rest of your board was filled at random."; "Time ran out, so you are playing the board the room had for you." (the browser sent nothing). A half-filled board started from empty has the rest filled at random first.
- **Focus and announcements:** when "Use this board" replaces the builder, focus goes to the heading "This is your board"; when the last jumble turns the focused Jumble button off, focus goes to "Use this board" (or the first pattern when the board is not full), and the status line says "Jumbled. No jumbles left." A pattern pressed that is already the board the room gave puts that board back on screen without asking the room.
- **Against the computer** the same builder opens first, with the board dealt to you and **Play** in place of "Use this board". There is no setup clock, because nobody is waiting, and nobody is charged an abandon in a game against the computer. The computer uses the board it was dealt. Boards, jumbles and patterns are made in the browser under the same caps (20 jumbles a round); Play again comes back to the builder with a new board. The other player's line ("has used their board") is not shown.
- **The front page** puts the two ways in plain sight directly under "Play a friend": two pills, **Quick** (chosen by default) and **Build**, and one line for the chosen one (Quick: "Boards are dealt and the game starts at once."; Build: "Each of you builds your board first: jumble it, pick a pattern or swap squares. 60 seconds."). The choice is not remembered, like the other settings. The collapsed settings keep who goes first and the time for each turn. At 360 pixels the control and its line sit between the two big buttons, which moves "Play the computer" and the settings line down by about 80 pixels, and the join-with-a-code card just past the fold of a 740-pixel screen.

## Rules

- **Word:** 4 to 8 letters, A to Z. N is its length. The board is N×N and holds 1 to N². The app always uses BINGO for now, so N is 5; the rules and the room work with any N.
- **Filling the board:** **Quick** (the default: boards are dealt and the game starts at once) or **Build** (each player makes their own board first, see "The board builder"), chosen by whoever makes the room, for both players. Each player has their own board.
- **Who starts:** the player who made the room, the other player, or random. Chosen when the room is made.
- **A turn:** the player to move calls one number not yet called. It is marked on both boards.
- **Score:** the number of complete rows, columns and diagonals on your own board, recounted after every call.
- **Win:** your score reaches N, one line for every letter of the word.
- **Draw:** both players reach N on the same call.
- **Clock:** against a person, 15 seconds for each player's own first move; if it runs out the game is called off (no winner, not a game, and an abandon for the player whose move it was, when they began the round; nobody otherwise). After that, the turn lasts what was chosen when the room was made: 30 seconds, 1 minute or no limit (0 in the code). If it runs out, a number is called at random for that player; a second timeout in the same round forfeits the game, and calling a number yourself does not clear the count. Against the computer there is no first-move limit, and the turn is always 30 seconds. With no limit there is no clock, so no first-move limit, no timeouts and no pause; the room closes a day after its last move and the game is called off, an abandon for the player whose turn it was.
- **Nudge:** once the other player has used 15 seconds of their turn (7 of a first move), the player waiting can nudge them: 10 seconds apart for the first three in a turn, then once a minute. The room checks it, and refuses it while the other player is away or the game is paused. It changes nothing in the game.
- **Reactions (chat):** a fixed list of 16 (`shared/reactions.ts`), sent by id only and shown in a bubble by the sender for 4 seconds. One in 2 seconds from each sender, while both players are there, including after the result. Not stored, so not moderated or recorded; no typing. A player can mute the other in their own browser.
- **Pause:** once both players have moved, each may pause once a round, on either player's turn, for 2 minutes or until the player who paused resumes. The other player can give 2 more minutes, again and again. The turn goes on with the time it had left, at least 5 seconds. Nobody can call while it is paused.
- **Give up:** the other player wins; before both have moved the game is called off instead, an abandon for the player who stopped responding (the other player, only when they were connected, to move, and had had at least the first-move time; nobody when they have left or had less time; otherwise the caller). It works during a pause.
- **Abandoned games** are not games: no record, nothing in anyone's played, won, lost or drawn numbers. Each player has a count of the games they abandoned in the last 30 days, shown on their own numbers and on a full account's profile. Only the player who stopped responding is charged; when it cannot be told who, or nobody had joined or placed a board, nobody is. A Build room's setup clock running out is not an abandon: each board on screen is played and the game starts. Losing two turns to the clock and giving up after both have moved are not abandons.
- **Rematch:** when both players ask, a new round starts with the same settings and the other player goes first.
- **What you can see:** your own board, both scores and the called numbers. The other board is shown when the game ends.

## Decisions

**A Durable Object per room.** A game needs one place that both players talk to and that decides what happens. A Durable Object is exactly that: Cloudflare routes everyone using the same room code to the same instance, and it handles their messages one at a time, so there is no race over whose turn it is. The alternatives were a conventional server, which needs hosting and a database, or peer-to-peer play, where neither browser can be trusted as referee.

**The whole state after every change.** The room sends each player the full game from their seat, not a stream of small events. The message is tiny, the app cannot drift out of step, and reconnecting needs no special handling.

**The rules as plain functions.** `shared/` knows nothing about Cloudflare, sockets or time; the current time and the source of randomness are passed in. That makes every rule testable in a few lines, and lets the app reuse the same code to draw finished lines.

**A browser secret, plus an optional signed ticket from the CodeOni Passport.** A browser makes a random secret and keeps it. The room stores a fingerprint of it against a seat, which is enough to give a player their seat back with nothing to sign up for. A player who signs in also brings a signed ticket from the CodeOni Passport; the room checks it with a public key and never sees a sign-in secret.

**The room's own alarm as the clock.** A turn's deadline is enforced by the room, not by either browser, so closing the tab does not stop the clock, and a slow player cannot hold the game up.

**Rooms delete themselves.** A day after the last change a room erases everything it stored.

**One record per game, written once.** The room puts the record in the same write as the final state, then writes it to the database "unless already there", and clears it only when the database has it. A failed write is retried, so a record is neither lost nor doubled. A game's result never depends on it.

**Boards are logged by the game and written apart from records.** The pure game logs each board once per seat per round, and the room turns the log into batches when the round ends. A batch is written all or nothing, once, under the epoch the room was made under; a batch that cannot be written never holds up a move, the turn clock, a game record or the room, and is set aside after 12 tries. While the database is far behind (5 records or 200 board entries waiting) a rematch is refused until it catches up. Recording is best effort and bounded: the caps on boards logged, on rematches while the database is behind and on rooms made per network address keep one visitor from making the writes cost without bound.

**People who are gone stay as games, not as names.** When the CodeOni Passport tells the game an account is deleted or a guest lapsed, the games stay so that the other player's history and numbers do not change, but the names go and the opponent is shown as "Deleted player" or "Former guest". The Passport does not send this yet.

## Limits

Cloudflare's free plan allows 100,000 Durable Object requests and 100,000 stored-row writes a day; on the paid plan, which the account needs once sign-in email is switched on, use past the included allowance is billed rather than refused. Twenty incoming WebSocket messages count as one request, and a sleeping room is not billed for time. A 5×5 game is about 25 calls and a few connections: a handful of requests and a few dozen writes. A finished game adds one batch of writes to the database, and each page of history reads one player's games from an index. While the account is on the free plan, if a daily limit is passed new moves fail until midnight UTC and nothing stored is lost.

## How it is checked

- Unit tests for the rules and the game in `Source/shared/`, and tests of the database, the routes and the `Games` calls that run in a Workers runtime against a local D1 (`npm test` runs both).
- `Source/tests/room.live.mjs` plays as two players against a running copy: joining, a third visitor, a call out of turn, a dropped connection, the turn clock, a full game, a rematch, and the record each game leaves, including one whose database write fails and is retried.
- A game by hand in two browsers before a release.
