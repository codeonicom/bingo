// Test-only: signs tickets the way the Passport does, with the development key committed in tests/.
// Nothing in the Worker imports this file, so the deployed bundle never holds a private key.
import { base64UrlEncode, TICKET_ISSUER } from './ticket-verify';
import devKey from '../tests/dev-ticket-key.json';

export interface TestClaims {
  sub: string;
  kind: 'guest' | 'full';
  name: string;
  handle?: string | null;
  merged_from?: string;
}

const encodeText = (value: unknown) =>
  base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));

export async function signTicket(
  claims: TestClaims,
  options: { aud?: string; expiresIn?: number; issuedAt?: number } = {}
): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', devKey.privateKey, { name: 'Ed25519' }, false, [
    'sign',
  ]);
  const iat = options.issuedAt ?? Math.floor(Date.now() / 1000);
  const payload: Record<string, unknown> = {
    iss: TICKET_ISSUER,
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
  return signed + '.' + base64UrlEncode(new Uint8Array(signature));
}
