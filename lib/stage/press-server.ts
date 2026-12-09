/* A press from the remote's copy of a tour slide goes straight to the wall over the stage's channel, not through the
   database, so it lands in a moment. The channel is public, so a press has to prove it came from a host:
   - the remote makes its own key pair in the browser (the private half never leaves it) and asks the server, once,
     for a pass: the server checks the person is a host of the city and signs (city, the remote's public key, an end);
   - each press is signed with the remote's private key; the wall checks the server's signature on the pass, then the
     remote's on the press, its time and that it has not been seen before.
   The server's key pair is made from HACKDAY_KEY_SECRET, so every instance has the same one. Server only. */
import { createECDH, createHmac, createPrivateKey, createPublicKey, sign, type KeyObject } from 'node:crypto';
import { need } from '@/lib/server/env';

const PASS_MS = 4 * 60 * 60 * 1000;

let keys: { priv: KeyObject; jwk: JsonWebKey } | null = null;
function serverKeys() {
  if (keys) return keys;
  const d = createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('stage-press-key').digest();
  const ecdh = createECDH('prime256v1'); ecdh.setPrivateKey(d);
  const pt = ecdh.getPublicKey();
  const b64 = (b: Buffer) => b.toString('base64url');
  const pub = { kty: 'EC', crv: 'P-256', x: b64(pt.subarray(1, 33)), y: b64(pt.subarray(33, 65)) };
  const priv = createPrivateKey({ key: { ...pub, d: b64(d) }, format: 'jwk' });
  keys = { priv, jwk: createPublicKey(priv).export({ format: 'jwk' }) as JsonWebKey };
  return keys;
}

export const pressPublicKey = (): JsonWebKey => serverKeys().jwk;

/* the pass for a host's remote: the signed text and its signature (ECDSA P-256, SHA-256, raw r|s as Web Crypto reads it) */
export function pressPass(city: string, key: { x: string; y: string }): { pass: string; sig: string } {
  const pass = JSON.stringify({ c: city, x: key.x, y: key.y, e: Date.now() + PASS_MS });
  const sig = sign('sha256', Buffer.from(pass), { key: serverKeys().priv, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return { pass, sig };
}
