// The games this browser has a seat in that are not over, kept as room codes so the first screen can
// offer a way back. Only this browser: another device does not see them. Storage that is missing or
// broken is the same as no games.
const KEY = 'bingo-games';
const MAX = 5;

function read(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(stored)
      ? stored
          .filter((code): code is string => typeof code === 'string' && /^[a-z0-9]{6}$/.test(code))
          .slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

function save(codes: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(codes));
  } catch {
    // nowhere to keep it
  }
}

/** The remembered room codes, newest first. */
export function myGames(): string[] {
  return read();
}

export function rememberGame(code: string): void {
  save([code, ...read().filter((other) => other !== code)].slice(0, MAX));
}

export function forgetGame(code: string): void {
  const codes = read();
  if (codes.includes(code)) save(codes.filter((other) => other !== code));
}
