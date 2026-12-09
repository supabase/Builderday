/* Presses from the remote that go straight to the wall over the stage's channel (lib/stage/press-server.ts says why
   and how they are proved). The remote signs; the wall checks. Browser only. */
import { stagePressKey, stagePressPass } from '@/app/desk/[city]/remote/actions';

export type Signed = { pass: string; ps: string; m: string; ms: string };
const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const, SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;
const enc = new TextEncoder();
const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const s64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* the remote's side: one key pair per page (the private half cannot be exported), one pass from the server */
const signers = new Map<string, Promise<((m: Record<string, unknown>) => Promise<Signed>) | null>>();
export function signer(city: string) {
  let p = signers.get(city);
  if (!p) {
    p = (async () => {
      try {
        const k = await crypto.subtle.generateKey(ALG, false, ['sign', 'verify']);
        const pub = await crypto.subtle.exportKey('jwk', k.publicKey);
        const got = await stagePressPass(city, { x: pub.x!, y: pub.y! });
        if (!got) return null;
        return async (m: Record<string, unknown>) => {
          const text = JSON.stringify({ ...m, at: Date.now(), id: Math.random().toString(36).slice(2) });
          const sig = await crypto.subtle.sign(SIG, k.privateKey, enc.encode(text));
          return { pass: got.pass, ps: got.sig, m: text, ms: s64(sig) };
        };
      } catch { return null; }
    })();
    signers.set(city, p);
    /* a refused pass (signed out, not a host) is asked again on the next press */
    void p.then((f) => { if (!f) signers.delete(city); });
  }
  return p;
}

/* the wall's side: the server's key once, then each press checked. Null for anything that does not prove itself. */
let serverKey: Promise<CryptoKey | null> | null = null;
const seen = new Set<string>();
export async function verify(city: string, s: unknown, now = Date.now()): Promise<Record<string, unknown> | null> {
  try {
    const x = s as Signed;
    if (!x || typeof x.pass !== 'string' || typeof x.ps !== 'string' || typeof x.m !== 'string' || typeof x.ms !== 'string' || x.m.length > 2000) return null;
    serverKey ??= stagePressKey().then((j) => crypto.subtle.importKey('jwk', j, ALG, false, ['verify'])).catch(() => { serverKey = null; return null; });
    const sk = await serverKey;
    if (!sk || !(await crypto.subtle.verify(SIG, sk, b64(x.ps), enc.encode(x.pass)))) return null;
    const pass = JSON.parse(x.pass) as { c: string; x: string; y: string; e: number };
    if (pass.c !== city || !(pass.e > now)) return null;
    const rk = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: pass.x, y: pass.y }, ALG, false, ['verify']);
    if (!(await crypto.subtle.verify(SIG, rk, b64(x.ms), enc.encode(x.m)))) return null;
    const m = JSON.parse(x.m) as Record<string, unknown>;
    /* fresh (the two clocks may differ a little) and once */
    if (typeof m.at !== 'number' || Math.abs(now - m.at) > 30000 || typeof m.id !== 'string' || seen.has(m.id)) return null;
    seen.add(m.id);
    if (seen.size > 500) seen.clear();
    return m;
  } catch { return null; }
}
