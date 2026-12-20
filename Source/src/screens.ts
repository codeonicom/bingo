// Which screen an address is. Room codes live only under /r/ and are six characters, so the
// short pages (/me, /u/HANDLE, /boards) can never be a room, and a room can never be one of them.

export type Screen =
  | { kind: 'home' }
  | { kind: 'room'; code: string }
  | { kind: 'solo' }
  | { kind: 'me' }
  | { kind: 'player'; handle: string }
  | { kind: 'boards'; rank: string | null };

const HANDLE = /^[a-z0-9_]{3,20}$/i;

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
  const room = pathname.match(/^\/r\/([a-z0-9]{6})\/?$/i);
  if (room) return { kind: 'room', code: room[1]!.toLowerCase() };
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
