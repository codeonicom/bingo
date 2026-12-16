// Adds one to the public total of visits shown on codeoni.com. The request
// carries the name of the total and nothing else. Only the live copy reports;
// a copy running anywhere else sends nothing. (Finished games are counted by
// the room itself, see worker/room.ts; a game against the computer is reported below.)
import type { ComputerReport } from '../shared/messages';
import { getTicket, isBanned } from './account';

export { computerReportFor } from '../shared/computer-report';

const LIVE_HOST = 'bingo.codeoni.com';

export function reportVisit(host = window.location.hostname): void {
  if (host !== LIVE_HOST) return;
  void fetch('https://codeoni.com/api/counts', {
    method: 'POST',
    mode: 'no-cors',
    keepalive: true,
    body: JSON.stringify({ name: 'tool:bingo:visits' })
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
      body: JSON.stringify(report)
    });
  } catch {
    // never reported, never shown
  }
}
