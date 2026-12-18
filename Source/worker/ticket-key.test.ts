import { describe, expect, it } from 'vitest';
import devKey from '../tests/dev-ticket-key.json';
import { ticketKeyFor } from './ticket-key';

const dev = JSON.stringify(devKey.publicKey);
const live = JSON.stringify({
  ...devKey.publicKey,
  x: 'some-other-public-key-x-value-0000000000000',
});

describe('ticketKeyFor', () => {
  it('returns no key when none is set', () => {
    expect(ticketKeyFor({}, 'https://bingo.codeoni.com/api')).toBeUndefined();
    expect(
      ticketKeyFor({ TICKET_PUBLIC_KEY: '' }, 'https://bingo.codeoni.com/api')
    ).toBeUndefined();
  });
  it('returns any other key on any host', () => {
    expect(ticketKeyFor({ TICKET_PUBLIC_KEY: live }, 'https://bingo.codeoni.com/api')).toBe(live);
    expect(ticketKeyFor({ TICKET_PUBLIC_KEY: live }, 'http://127.0.0.1:8787/api')).toBe(live);
  });
  it('trusts the development key on a local host only', () => {
    for (const url of ['http://localhost:8787/x', 'http://127.0.0.1:8787/x', 'http://[::1]:8787/x'])
      expect(ticketKeyFor({ TICKET_PUBLIC_KEY: dev }, url)).toBe(dev);
    for (const url of [
      'https://bingo.codeoni.com/x',
      'https://abc-bingo.me.workers.dev/x',
      'https://localhost.evil.example/x',
      'https://127.0.0.1.evil.example/x',
      'not a url',
    ])
      expect(ticketKeyFor({ TICKET_PUBLIC_KEY: dev }, url)).toBeUndefined();
  });
  it('ignores a key that is not valid JSON', () =>
    expect(ticketKeyFor({ TICKET_PUBLIC_KEY: 'nope' }, 'http://localhost/x')).toBeUndefined());
});
