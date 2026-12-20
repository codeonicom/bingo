# A livelier Bingo: look, motion, themes and layouts

Mockup: `docs/mockups/livelier.html`. Open it in a browser; the dark bar at the top switches screens and is not part of the game.

## The idea

The game is two people with a pen each, so the pens become the stars: you see them come in, cross out a number, strike a line and cross out the word. Each theme then hands the two players a different pair of tools (chalks, needles, daubers, pegs, drawing instruments) and everything on the board follows from that.

Two rules hold everywhere. Your mark and theirs differ in shape as well as colour (cross and loop on paper). Nothing that moves ever blocks the next click.

## The screens

- **Home.** The headline is "First to cross out BINGO wins", and its BINGO is crossed out live by a game playing beside it on two boards. A caption says what each call does, which teaches the rules. A line is finished within the first second. One main button, Play a friend; the computer and the code box sit right under it; settings are one folded line. Tapping a number on the example starts a game against the computer. A pause button stops the example.
- **Home for a returning player.** Same places, but the rules go and the last ten games appear as a row of crosses and loops.
- **Game.** The turn bar is solid orange and says "Your turn", or outlined and says "Robin's turn" with moving dots. The active player's panel lights up and their tool lifts; the board straightens for you and leans away for them. A call takes about half a second. A finished line is struck, then a drop of ink flies to the letter it crosses out. All of it is over in just over a second.
- **Win.** Your pen crosses out the five letters one by one, and fireworks are drawn in the theme's own marks.
- **Loss.** Their pen takes the word, yours drops and rolls to a stop, and the number you needed is circled on your board.
- **Draw.** The deciding number is shown large with both marks on it, between two crossed-out words.

## The themes

| Theme                     | Surface and numbers                    | Your call / their call             | A finished line                      | Light or dark |
| ------------------------- | -------------------------------------- | ---------------------------------- | ------------------------------------ | ------------- |
| Paper (today's, improved) | Taped sheet, handwriting               | Cross / loop                       | One hard pen stroke                  | Both          |
| Chalkboard                | Slate in a wooden frame, chalk figures | Chalk cross / double loop          | The side of the stick, shedding dust | Dark only     |
| Cross-stitch              | Linen on gingham, sewn figures         | Two long stitches / a stitched box | A running stitch                     | Both          |
| Bingo hall                | Printed ticket, slab figures           | Round blot / flower blot           | One long ring round the line         | Light only    |
| Pegboard                  | Wood with holes, number beside each    | Round peg / square peg             | A string pulled tight, which twangs  | Both          |
| Blueprint                 | Grid paper, ruled figures              | Hatched square / compass circle    | A centre line with arrows            | Both          |

## The layouts

- **Stacked:** players, turn bar, board, calls. The phone at 375 px always uses this one.
- **Face to face:** you on the left, them on the right, the board between. Default from 900 px wide.
- **Open book:** board on one page; turn, players and calls in two columns on the other.

Each player has room for a reaction bubble in all three. The header has a sound button, and the settings have a marked gap for the clock. Their rules are planned separately.

**Board size (owner, 17 December):** moderate on a desktop, at most about 520 px, however big the window is. On a phone or tablet it is as big as fits the screen. A touch screen is told apart by `pointer: coarse`, so a tablet on its side also gets the big board.

## How themes are stored and applied

- A new `Source/src/look.ts` keeps `{ theme, mode, layout }` in this browser's `localStorage` under `bingo-look`. Nothing goes to the room, so the other player never sees your choice. An unknown or missing value means Paper, matching the device.
- It sets `data-theme` and `data-mode` on `<html>`. A few lines in `index.html` do the same before the first paint, so the page does not flash.
- `styles.css` already draws everything from variables. Each theme sets the same list of names (`--paper`, `--card`, `--ink`, `--mine`, `--mine-text` and so on) in `Source/src/themes/themes.css`. `--mine` is for marks and fills; `--mine-text` is the darker or lighter version for words, because today's orange is too pale for small text on paper.
- `Board.tsx` keeps its buttons, sizes and rules. What it draws comes from a theme object with five small functions: `grid`, `number`, `mark`, `line`, `tool`. Paper's are today's `stroke` code moved out.
- No new packages, no pictures. Chalk, linen and wood grain are small SVG filters or gradients. Patrick Hand (24 KB) is already there; other lettering is drawn or a system font.
- Only transforms, opacity and the drawing of strokes are animated. With reduced motion every mark is simply there and the example game is a finished picture.

## The work, in pull requests that can each go live alone

**1. The new home page** (most noticeable)

- [ ] Move the drawing out of `Board.tsx` into `themes/paper.tsx`; add loops for the other player and numbers on top of marks.
- [ ] `Word.tsx`: the word with crossed-out letters, used by home and game. `Demo.tsx`: the scripted game with pause.
- [ ] Rework `Home.tsx` and `styles.css`; last ten games from the existing `/api/me/games` for players with an account. Redraw `public/icon.svg` to match.
- Check: existing tests; a test that the scripted game is legal and ends in a win; 375, 1280 and 2000 px; keyboard only; reduced motion; start, join and computer game still work.

**2. The game comes alive**

- [ ] `RoomScreen.tsx`: turn bar, player panels, the travelling tool (`Tool.tsx`), the ink drop. `Board.tsx`: arrow keys and one tab stop.
- [ ] Keep the ticking clock out of the spoken status, so a screen reader hears turns and not every second.
- Check: a full game in two browsers; click during an animation and see the call go through; refresh mid-game and see no old call replayed.

**3. The three endings**

- [ ] `Result.tsx` out of `RoomScreen.tsx`; `Fireworks.tsx` replaced by the drawn ones; a `oneAway` function in `shared/rules.ts` for the circled number.
- Check: unit tests for `oneAway`; win, loss, draw and a loss on the clock (which shows the plain loss, with no circled number).

**4. Theme picker, with Chalkboard and Bingo hall**

- [ ] `look.ts`, the lines in `index.html`, `themes/themes.css`, `ThemePicker.tsx`, `themes/chalk.tsx`, `themes/hall.tsx`; tiles on the home page.
- Check: unit tests for `look.ts` with missing and broken values; a test that works out the contrast of every theme's colours; two browsers with different themes in one game; `/me` boards follow the theme.

**5. Cross-stitch, Pegboard and Blueprint**

- [ ] One file each in `themes/`, plus their colours. Can be split further, one theme at a time.
- Check: the contrast test; every screen at 375 and 1280 px; the chalk and wood filters stay smooth on an older phone.

**6. Layouts for wide screens**

- [ ] Grid areas in `styles.css`, a three-way switch in `RoomScreen.tsx`, the choice kept in `look.ts`. `.page` loses its 560 px limit on home and game only.
- Check: 900, 1280 and 2000 px, and short windows; no sideways scroll; phones never see the switch.

If sounds and reactions are built at the same time, do 2 first: both change `RoomScreen.tsx`.

## Left out

- Rules and settings for reactions, taunts, nudges, sounds and the clock.
- Themes that follow your account to another device, themes to earn or buy, and choosing your own colours.
- A special layout for a phone on its side, and a new look for the number-placing screen, `/me` and profiles (they pick up theme colours only).
- The mockup draws BINGO only. Another word would need more drawn letters for Chalkboard, Cross-stitch and Blueprint.

## Decided by the owner, 17 December

1. The other player's calls become loops; yours stay crosses.
2. Face to face is the default on wide screens, with the switch in plain sight.
3. The picker launches with Chalkboard and Bingo hall; the rest follow one by one.
4. The board is a moderate size on a desktop, and as big as fits on a phone or tablet.
