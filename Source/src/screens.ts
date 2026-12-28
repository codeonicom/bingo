// Which screen an address is. Room codes live only under /r/ and are six characters, so the
// short pages (/me, /u/HANDLE, /boards) can never be a room, and a room can never be one of them.

import { CODE_LENGTH } from '../shared/game';

export type Screen =
  | { kind: 'home' }
  | { kind: 'room'; code: string }
  // A game link whose code cannot be one.
  | { kind: 'nogame' }
  | { kind: 'solo' }
  | { kind: 'me' }
  | { kind: 'player'; handle: string }
  | { kind: 'boards'; rank: string | null };

const HANDLE = /^[a-z0-9_]{3,20}$/i;
const CODE = `[a-z0-9]{${CODE_LENGTH}}`;
const ROOM = new RegExp(`^/r/(${CODE})/?$`, 'i');
// The code alone, or at the end of an invite link.
const ENTERED = new RegExp(`(?:^|/r/)(${CODE})/?(?:[?#]\\S*)?$`, 'i');

/** The code in what was typed or pasted into the box for joining: the code itself, or the one in an invite link. Null when it is neither. */
export function codeIn(entry: string): string | null {
  return entry.trim().match(ENTERED)?.[1]!.toLowerCase() ?? null;
}

/** The text of an address part: what it says once percent signs are read, or as it is when they do not read. */
function textOf(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function screenFor(pathname: string): Screen {
  if (/^\/solo\/?$/.test(pathname)) return { kind: 'solo' };
  if (/^\/me\/?$/.test(pathname)) return { kind: 'me' };
  if (/^\/boards\/?$/.test(pathname)) return { kind: 'boards', rank: null };
  const board = pathname.match(/^\/boards\/([^/]+)\/?$/);
  if (board) return { kind: 'boards', rank: textOf(board[1]!) };
  const room = pathname.match(ROOM);
  if (room) return { kind: 'room', code: room[1]!.toLowerCase() };
  if (pathname.startsWith('/r/')) return { kind: 'nogame' };
  const player = pathname.match(/^\/u\/([^/]+)\/?$/);
  if (player && HANDLE.test(player[1]!))
    return { kind: 'player', handle: player[1]!.toLowerCase() };
  return { kind: 'home' };
}

/** The address a screen is shown at. */
export function addressOf(screen: Screen): string {
  switch (screen.kind) {
    case 'solo':
      return '/solo';
    case 'room':
      return '/r/' + screen.code;
    case 'me':
      return '/me';
    case 'player':
      return '/u/' + screen.handle;
    case 'boards':
      return screen.rank === null ? '/boards' : '/boards/' + encodeURIComponent(screen.rank);
    default:
      return '/';
  }
}
