import { expect, it } from 'vitest';
import vector from './ticket-vector.json';
import { DEV_TICKET_KEY_X, base64UrlEncode, verifyTicket } from './ticket-verify';

// These run in Node here; the codeoni-passport repo runs the same vector in the Workers runtime, so the two agree.
const NOW = vector.now;
const key = () => JSON.stringify(vector.publicKey);

it('uses the development key published in the code', () =>
  expect(vector.publicKey.x).toBe(DEV_TICKET_KEY_X));
it('accepts the shared test vector', async () =>
  expect(await verifyTicket(vector.ticket, key(), 'bingo', NOW)).toEqual(vector.claims));
it('refuses another game, an expired ticket, one from the future, and a tampered one', async () => {
  expect(await verifyTicket(vector.ticket, key(), 'dink', NOW)).toBeNull();
  expect(await verifyTicket(vector.ticket, key(), 'bingo', 1800000600000)).toBeNull();
  expect(await verifyTicket(vector.ticket, key(), 'bingo', 1800000000000 - 61000)).toBeNull();
  const [h, , s] = vector.ticket.split('.');
  const forged = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ ...vector.claims, sub: 'someone-else' }))
  );
  expect(await verifyTicket([h, forged, s].join('.'), key(), 'bingo', NOW)).toBeNull();
});
it('refuses junk without throwing', async () => {
  for (const junk of [undefined, null, 42, '', 'a.b', 'a.b.c', 'x'.repeat(5000)])
    expect(await verifyTicket(junk, key(), 'bingo', NOW)).toBeNull();
  expect(await verifyTicket(vector.ticket, '', 'bingo', NOW)).toBeNull();
  expect(await verifyTicket(vector.ticket, undefined, 'bingo', NOW)).toBeNull();
});
