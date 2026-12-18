// Makes a room on the server and gives back its code.
import type { Fill, Starts, TurnSeconds } from '../shared/game';

const FALLBACK = 'Could not start a game. Please try again.';

/** The code of a new room. Throws an Error whose message is fit to show: the server's own, or a plain one. */
export async function startRoom(settings: {
  fill: Fill;
  starts: Starts;
  turnSeconds: TurnSeconds;
}): Promise<string> {
  let response: Response;
  let reply: { code?: string; error?: string };
  try {
    response = await fetch('/api/rooms', { method: 'POST', body: JSON.stringify(settings) });
    reply = (await response.json()) as { code?: string; error?: string };
  } catch {
    // The browser's own message ("Failed to fetch", a JSON parse error) means nothing to a player.
    throw new Error(FALLBACK);
  }
  if (!response.ok || !reply.code) throw new Error(reply.error || FALLBACK);
  return reply.code;
}
