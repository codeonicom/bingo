import { DEV_TICKET_KEY_X } from './ticket-verify';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// The development key's private half is public, so anyone could forge tickets with it.
// Its public half is therefore trusted only on a local run; anywhere else it counts as "no key",
// and every seat falls back to the browser secret.
export function ticketKeyFor(
  env: { TICKET_PUBLIC_KEY?: string },
  requestUrl: string
): string | undefined {
  const key = env.TICKET_PUBLIC_KEY;
  if (typeof key !== 'string' || key === '') return undefined;
  let x: unknown;
  try {
    x = JSON.parse(key)?.x;
  } catch {
    return undefined;
  }
  if (x !== DEV_TICKET_KEY_X) return key;
  let host: string;
  try {
    host = new URL(requestUrl).hostname;
  } catch {
    return undefined;
  }
  return LOCAL_HOSTS.includes(host) ? key : undefined;
}
