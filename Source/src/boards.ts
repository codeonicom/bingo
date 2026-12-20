// What the board index page needs besides drawing: asking the server, picking a number, reading the last board
// this browser played, and going to another address without reloading.
import type { BoardsReply } from '../shared/boards-reply';
import { SHOWN_SIZE } from '../shared/boards-reply';
import { boardCount, rankOf } from '../shared/rank';
import { isValidBoard } from '../shared/rules';

/** Where the last board played is kept (written by the game, which is not part of this page). */
export const LAST_BOARD = 'bingo-last-board';

/** The index's reply, with a lookup when a key is given; null when it could not be had. */
export async function fetchBoards(key: string | null): Promise<BoardsReply | null> {
  try {
    const response = await fetch(`/api/boards?n=${SHOWN_SIZE}` + (key ? '&rank=' + key : ''));
    if (!response.ok) return null;
    const reply = (await response.json()) as BoardsReply;
    return typeof reply?.possible === 'string' && reply.server && reply.browser ? reply : null;
  } catch {
    return null;
  }
}

/** Goes to another address of the app, as a link inside it does. */
export function go(href: string): void {
  history.pushState(null, '', href);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** The address of one board. */
export const addressOfBoard = (rank: bigint | string): string => '/boards/' + rank.toString();

/** A number from 0 to the last board, every one as likely as any other: 84 random bits, tried again while they are past the end. */
export function randomRank(n = SHOWN_SIZE, source: Crypto = crypto): bigint {
  const total = boardCount(n);
  const bits = total.toString(2).length;
  const bytes = Math.ceil(bits / 8);
  for (;;) {
    let value = 0n;
    for (const byte of source.getRandomValues(new Uint8Array(bytes)))
      value = (value << 8n) | BigInt(byte);
    value >>= BigInt(bytes * 8 - bits);
    if (value < total) return value;
  }
}

/** The number of the last board this browser played, or null: none kept, or what is kept is not a board. */
export function lastBoardRank(
  read: () => string | null = () => localStorage.getItem(LAST_BOARD)
): bigint | null {
  try {
    const board: unknown = JSON.parse(read() ?? 'null');
    return isValidBoard(board, SHOWN_SIZE) ? rankOf(board) : null;
  } catch {
    return null;
  }
}

/**
 * Keeps the board this browser is playing, for the board index page's "your last board". Only a 5 by 5 board is kept,
 * which is all that page reads; a game of another size leaves the last 5 by 5 board where it was.
 */
export function rememberLastBoard(
  board: readonly number[],
  write: (text: string) => void = (text) => localStorage.setItem(LAST_BOARD, text)
): void {
  if (!isValidBoard([...board], SHOWN_SIZE)) return;
  try {
    write(JSON.stringify(board));
  } catch {
    // Storage is full or refused: the page then just has no last board to show.
  }
}

/** A UTC day, YYYY-MM-DD or in milliseconds, written for a person: 21 December 2026. */
export function dayLabel(day: string | number): string {
  return new Date(day).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** How many times, in words for the small numbers: once, twice, 3 times. */
export const timesText = (count: number): string =>
  count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`;
