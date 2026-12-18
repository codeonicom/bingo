// Makes signed tickets for the live test, the way the CodeOni Passport does, using the development
// key that is committed here (its private half is public, so only a local copy ever trusts it).
import { readFileSync } from 'node:fs';

const { privateKey } = JSON.parse(
  readFileSync(new URL('./dev-ticket-key.json', import.meta.url), 'utf8')
);

const encode = (bytes) => Buffer.from(bytes).toString('base64url');
const encodeText = (value) => encode(new TextEncoder().encode(JSON.stringify(value)));

export async function signTestTicket(claims, options = {}) {
  const key = await crypto.subtle.importKey('jwk', privateKey, { name: 'Ed25519' }, false, [
    'sign',
  ]);
  const iat = Math.floor(Date.now() / 1000);
  // The claims go in the pinned order; merged_from only when given.
  const payload = {
    iss: 'https://passport.codeoni.com',
    aud: options.aud ?? 'bingo',
    sub: claims.sub,
    kind: claims.kind,
    name: claims.name,
    handle: claims.handle ?? null,
    iat,
    exp: iat + (options.expiresIn ?? 600),
  };
  if (claims.merged_from !== undefined) payload.merged_from = claims.merged_from;
  const signed = encodeText({ alg: 'EdDSA', typ: 'JWT' }) + '.' + encodeText(payload);
  const signature = await crypto.subtle.sign(
    { name: 'Ed25519' },
    key,
    new TextEncoder().encode(signed)
  );
  return signed + '.' + encode(new Uint8Array(signature));
}
