// Adds one to the public total of visits shown on codeoni.com. The request
// carries the name of the total and nothing else. Only the live copy reports;
// a copy running anywhere else sends nothing. (Finished games are counted by
// the room itself, see worker/room.ts.)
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
