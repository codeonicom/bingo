// Adds one to the public total of visits shown on codeoni.com. The request
// carries the name of the total and nothing else. Only the live copy reports;
// a copy running anywhere else sends nothing. (Finished games are counted by
// the room itself, see worker/room.ts; a game against the computer is reported below.)
import type { ComputerReport } from '../shared/messages';
import { COUNTS_ADDRESS, LIVE_HOST } from '../shared/site';
import { getTicket, isBanned } from './account';

export { computerReportFor } from '../shared/computer-report';

export function reportVisit(host = window.location.hostname): void {
  if (host !== LIVE_HOST) return;
  void fetch(COUNTS_ADDRESS, {
    method: 'POST',
    mode: 'no-cors',
    keepalive: true,
    body: JSON.stringify({ name: 'tool:bingo:visits' }),
  }).catch(() => {});
}

/**
 * Tells the server about a finished game against the computer so it is counted. It asks for a ticket
 * that makes a guest when there is none: someone who has only ever played the computer gets one now,
 * when the game ends, not when the page opens. Fire and forget: no ticket, or any failure, and the
 * game simply is not counted. Nothing is shown either way.
 */
export async function reportComputerGame(report: ComputerReport, name: string): Promise<void> {
  try {
    const known = await getTicket(true, name);
    if (!known || isBanned(known) || !known.ticket) return;
    await fetch('/api/games/computer', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + known.ticket },
      body: JSON.stringify(report),
    });
  } catch {
    // never reported, never shown
  }
}

/**
 * A random version 4 id. `randomUUID` only exists on secure pages, so a phone testing over plain
 * http gets one built from `getRandomValues`, which works everywhere; the server accepts either.
 */
export function newGameId(
  source: { randomUUID?: () => string; getRandomValues: (bytes: Uint8Array) => Uint8Array } = crypto
): string {
  if (source.randomUUID) return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
