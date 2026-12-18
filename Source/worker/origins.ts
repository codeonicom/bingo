// Which pages may talk to the game. A browser sends cookies along with a
// WebSocket handshake from any page, so without this check a hostile page could
// open a socket that a later phase would treat as signed in.
//
// Allowed: no Origin at all (not a browser, which could forge the header anyway),
// the game's own address, or a local page talking to a local server while developing.
/** The host names of a local run. Also what keeps the development signing key and the test-only routes off the live game. */
export const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function originAllowed(origin: string | null, requestUrl: string): boolean {
  if (origin === null) return true;

  let page: URL;
  let server: URL;
  try {
    page = new URL(origin);
    server = new URL(requestUrl);
  } catch {
    return false; // includes the literal "null" a sandboxed page sends
  }

  if (page.origin === server.origin) return true;
  return LOCAL_HOSTS.has(page.hostname) && LOCAL_HOSTS.has(server.hostname);
}
