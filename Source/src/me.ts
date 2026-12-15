// What this browser remembers about its player: a name to show, and a secret
// that lets them back into their seat after a refresh. Both stay in the
// browser; the room only ever stores a fingerprint of the secret.
const NAME = 'bingo-name';
const SECRET = 'bingo-secret';

export function myName(): string {
  return localStorage.getItem(NAME) ?? '';
}

export function rememberName(name: string): void {
  localStorage.setItem(NAME, name);
}

export function mySecret(): string {
  let secret = localStorage.getItem(SECRET);
  if (!secret) {
    secret = crypto.randomUUID() + crypto.randomUUID();
    localStorage.setItem(SECRET, secret);
  }
  return secret;
}
