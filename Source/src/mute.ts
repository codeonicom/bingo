// Whether this browser hides the other player's reactions and nudges in a game. Kept in sessionStorage per game
// code, so it lasts through refreshes and rematches and goes with the tab. The other player is not told.
// Quietly nothing when storage is missing or blocked.
const key = (code: string) => 'bingo-muted:' + code;

export function isMuted(code: string): boolean {
  try {
    return sessionStorage.getItem(key(code)) === '1';
  } catch {
    return false;
  }
}

export function setMuted(code: string, muted: boolean): void {
  try {
    if (muted) sessionStorage.setItem(key(code), '1');
    else sessionStorage.removeItem(key(code));
  } catch {
    // nowhere to keep it
  }
}
