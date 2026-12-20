// The board builder's rules, for a room whose boards are built by the players ("Build", `fill: 'manual'`).
// A seat starts from a board the server dealt (its draft) and may jumble it, start from a named pattern, or hand in a
// board it arranged itself. The server makes every board it labels and logs: a browser can only hand in a board, and the
// label is worked out here from what the server gave. Pure, like game.ts, which calls into it. Nothing here knows
// about the network, the clock or the database.
import { type BoardHow, findLogged, logBoard, ROOM_BOARD_CAP } from './board-log';
import type { Game, Seat } from './game';
import { patternBoard, patternOf } from './patterns';
import { type Board, isValidBoard, type Random, randomBoard } from './rules';

/** How long a Build room gives both players to use their board, once both are seated. */
export const SETUP_SECONDS = 60;
/**
 * The room acts on the setup clock this long after the deadline the players are shown, so a board sent in the last
 * second on a slow connection still arrives in time.
 */
export const SETUP_GRACE_MS = 2000;
/** The most times one seat can jumble in a round. */
export const JUMBLES_PER_ROUND = 20;

/** The board a seat is working from: the last one the server gave it, and how that board was made. */
export interface Draft {
  board: Board;
  how: BoardHow;
  pattern: string | null;
}

/** What a board handed in after the round began is told. The screen does not show it as a problem on the match screen. */
export const ALREADY_STARTED = 'The game has already started.';
export const NO_JUMBLES = 'No jumbles left. Swap cells or pick a pattern.';
export const ALL_DEALT = 'This game has dealt all its boards. Start a new game.';
export const NOT_A_BUILD_ROOM = 'This game deals the boards for you.';
export const NO_SUCH_PATTERN = 'That pattern is not offered for this board size.';

/** How many cells differ between two boards of the same size. */
export const cellsChanged = (from: Board, to: Board): number =>
  to.reduce((sum, number, index) => sum + (number === from[index] ? 0 : 1), 0);

function setDraft(game: Game, seat: Seat, draft: Draft | null): void {
  const drafts = (game.drafts ??= [null, null]);
  drafts[seat] = draft;
}

/** The seat's draft, or null: none given (a room saved before the builder) or already handed in. */
export const draftOf = (game: Game, seat: Seat): Draft | null => game.drafts?.[seat] ?? null;

/** A new round of a Build room: nothing carried over from the last one. */
export function resetBuild(game: Game): void {
  game.drafts = [null, null];
  game.jumbles = [0, 0];
  game.edits = [null, null];
  game.byClock = [false, false];
}

/** Deals a seat the board it starts from, and logs it. */
export function dealDraft(game: Game, seat: Seat, now: number, random?: Random): void {
  const board = randomBoard(game.n, random);
  logBoard(game, seat, board, 'dealt', null, now);
  setDraft(game, seat, { board, how: 'dealt', pattern: null });
}

/** Why the seat cannot work on its board now, or null. Changes nothing. */
function workRefusal(game: Game, seat: Seat): string | null {
  if (!game.players[seat] || game.fill !== 'manual') return NOT_A_BUILD_ROOM;
  if (game.phase !== 'waiting' && game.phase !== 'placing') return ALREADY_STARTED;
  if (game.players[seat]!.board) return 'Your board is already set.';
  return null;
}

/**
 * Why a jumble, or a pattern with this id, is refused, or null. Changes nothing, so the room can ask before it spends
 * a network limit. A pattern the seat has already tried this round costs nothing, so it is allowed even when the room
 * can log no more boards.
 */
export function buildRefusal(
  game: Game,
  seat: Seat,
  action: { jumble: true } | { pattern: unknown }
): string | null {
  const refused = workRefusal(game, seat);
  if (refused) return refused;
  if ('jumble' in action) {
    if ((game.jumbles?.[seat] ?? 0) >= JUMBLES_PER_ROUND) return NO_JUMBLES;
    return (game.boardsLogged ?? 0) >= ROOM_BOARD_CAP ? ALL_DEALT : null;
  }
  const board = typeof action.pattern === 'string' ? patternBoard(action.pattern, game.n) : null;
  if (!board) return NO_SUCH_PATTERN;
  return (game.boardsLogged ?? 0) >= ROOM_BOARD_CAP && !findLogged(game, seat, board)
    ? ALL_DEALT
    : null;
}

/** The seat's draft becomes a board of this label, or the label of the entry the log already has for it. */
function setLogged(
  game: Game,
  seat: Seat,
  board: Board,
  how: BoardHow,
  pattern: string | null,
  now: number
): string | null {
  const entry = logBoard(game, seat, board, how, pattern, now);
  if (!entry) return ALL_DEALT;
  setDraft(game, seat, { board: [...board], how: entry.how, pattern: entry.pattern });
  return null;
}

/** A seat asks for a new random board. At most 20 a round, and each is logged. */
export function jumble(game: Game, seat: Seat, now: number, random?: Random): string | null {
  const refused = buildRefusal(game, seat, { jumble: true });
  if (refused) return refused;
  const problem = setLogged(game, seat, randomBoard(game.n, random), 'jumbled', null, now);
  if (problem) return problem;
  (game.jumbles ??= [0, 0])[seat] += 1;
  return null;
}

/** A seat asks to start from a named pattern. Each pattern is logged once a round; asking again costs nothing. */
export function choosePattern(game: Game, seat: Seat, id: unknown, now: number): string | null {
  const refused = buildRefusal(game, seat, { pattern: id });
  if (refused) return refused;
  return setLogged(game, seat, patternBoard(id as string, game.n)!, 'pattern', id as string, now);
}

/**
 * A seat hands in its board. The label is the server's: a board the seat was given, or one it was given earlier this
 * round, keeps the label it was logged with; any other board is `edited` from the draft, or `placed` when the browser
 * says it started from an empty board or the seat had no draft. A browser can only make a label less special, never
 * claim a deal or a pattern it did not get. The pattern carried is the one the board IS (`patternOf`), never the one it
 * started from, so the public index's pattern counts mean what they say. Returns an error message, or null.
 */
export function takeBoard(
  game: Game,
  seat: Seat,
  board: unknown,
  fromEmpty: boolean,
  now: number
): string | null {
  if (!isValidBoard(board, game.n))
    return 'A board needs every number from 1 to ' + game.n * game.n + ', each once.';
  const draft = draftOf(game, seat);
  if (!findLogged(game, seat, board)) {
    const edited = draft && !fromEmpty;
    logBoard(game, seat, board, edited ? 'edited' : 'placed', patternOf(board), now);
  }
  game.players[seat]!.board = board;
  (game.edits ??= [null, null])[seat] = draft ? cellsChanged(draft.board, board) : null;
  setDraft(game, seat, null);
  return null;
}

/** When the setup clock runs out: null for a room that has none (Quick, no turn limit, or seats that were never given a board to work on). */
export function setupDeadline(game: Game, now: number): number | null {
  const clock =
    game.fill === 'manual' &&
    !game.solo &&
    (game.turnSeconds ?? 30) !== 0 &&
    game.players.every((player, seat) => player && (player.board || draftOf(game, seat as Seat)));
  return clock ? now + SETUP_SECONDS * 1000 : null;
}

/**
 * The setup clock ran out: each seat that has not handed in a board plays its draft, which is already logged. The
 * caller then starts the round with nobody as `startedBy`: the clock began it, so nothing that follows (a first move
 * that never comes) is charged to anyone.
 */
export function playDrafts(game: Game, now: number, random?: Random): void {
  for (const seat of [0, 1] as const) {
    const player = game.players[seat];
    if (!player || player.board) continue;
    const draft = draftOf(game, seat);
    if (!draft) dealDraft(game, seat, now, random); // never given one: cannot happen with a clock, but a board is needed
    const board = [...draftOf(game, seat)!.board];
    takeBoard(game, seat, board, false, now); // equal to the draft, so its entry is reused and nothing is logged
    (game.byClock ??= [false, false])[seat] = true;
  }
}
