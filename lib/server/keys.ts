/* keys.ts: a person's personal key, the one in their link (/in/<key>) and in their editor's install line.

   The key is the pass id and a signature over it, its purpose and the pass's key_version, with HACKDAY_KEY_SECRET.
   Nothing secret is stored, so the desk can copy a person's link again at any time; bumping key_version ends every
   key that pass had. Keys open their city until the day after it closes (see stillValid in people.ts).

   Two purposes, so a link pasted into an editor cannot sign a browser in, and an install line cannot open the desk:
   'in' for the link, 'mcp' for the editor. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { need } from './env';
import { RUN } from '@/lib/day-data';

export type KeyUse = 'in' | 'mcp';
const b64 = (b: Buffer) => b.toString('base64url');
const uuidBytes = (id: string) => Buffer.from(id.replace(/-/g, ''), 'hex');
const uuidOf = (b: Buffer) => { const h = b.toString('hex'); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20); };
function mac(use: KeyUse, pass: string, version: number): Buffer {
  return createHmac('sha256', need('HACKDAY_KEY_SECRET')).update(use + ':' + pass + ':' + version).digest().subarray(0, 18);
}

export function makeKey(use: KeyUse, pass: string, version: number): string {
  return b64(uuidBytes(pass)) + b64(mac(use, pass, version));
}

/* the pass a key names, if the signature is right for that version; the caller then checks the pass still exists */
export function readKey(use: KeyUse, key: string): { pass: string; check: (version: number) => boolean } | null {
  if (!/^[A-Za-z0-9_-]{46}$/.test(key)) return null;
  const idPart = Buffer.from(key.slice(0, 22), 'base64url'), sig = Buffer.from(key.slice(22), 'base64url');
  if (idPart.length !== 16 || sig.length !== 18) return null;
  const pass = uuidOf(idPart);
  return { pass, check: (version) => { const want = mac(use, pass, version); return timingSafeEqual(want, sig); } };
}

/* the desk's mark: set when a person signs in with their Supabase account (or the six-digit code while that switch is
   on), bound to their Auth user, so only a session that proved the email opens the desk */
export const DESK_COOKIE = RUN ? 'hd_desk_' + RUN : 'hd_desk';   /* a run's own, as its session's (supabase.ts) */
export function deskMark(authUser: string): string { return createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('desk:' + authUser).digest('base64url'); }
export function deskMarkOk(authUser: string, mark: string | undefined): boolean {
  if (!mark) return false;
  const a = Buffer.from(deskMark(authUser)), b = Buffer.from(mark);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ---------------- an editor signed in through the browser (OAuth) ----------------
   The token an editor gets after its sign-in page: the account (people.id), when it ends, and a signature over both and
   the account's editor_version. Nothing is stored; bumping editor_version (sign_out, or Sign out on the site) ends every
   editor token that account had. "bd_" sets it apart from a place's 46-character key. */
const ACCT = 'bd_';
export function makeEditorToken(person: string, version: number, endsAt: number): string {
  const exp = Buffer.alloc(4); exp.writeUInt32BE(Math.floor(endsAt / 1000));
  const sig = createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('acct:' + person + ':' + version + ':' + exp.readUInt32BE()).digest().subarray(0, 18);
  return ACCT + b64(uuidBytes(person)) + b64(exp) + b64(sig);
}
export const isEditorToken = (t: string) => t.startsWith(ACCT);
/* the account a token names and when it ends, if its signature holds for that version */
export function readEditorToken(t: string): { person: string; endsAt: number; check: (version: number) => boolean } | null {
  if (!/^bd_[A-Za-z0-9_-]{52}$/.test(t)) return null;
  const raw = t.slice(ACCT.length), id = Buffer.from(raw.slice(0, 22), 'base64url'), exp = Buffer.from(raw.slice(22, 28), 'base64url'), sig = Buffer.from(raw.slice(28), 'base64url');
  if (id.length !== 16 || exp.length !== 4 || sig.length !== 18) return null;
  const person = uuidOf(id), secs = exp.readUInt32BE();
  return { person, endsAt: secs * 1000, check: (version) => timingSafeEqual(createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('acct:' + person + ':' + version + ':' + secs).digest().subarray(0, 18), sig) };
}

/* a small signed note for the OAuth steps (a registered client, a one-time code): the JSON and a signature, so the
   server keeps no table of either. kind keeps one kind of note from standing in for another. */
export function seal(kind: string, data: Record<string, unknown>): string {
  const body = b64(Buffer.from(JSON.stringify(data)));
  return body + '.' + b64(createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('seal:' + kind + ':' + body).digest().subarray(0, 18));
}
export function unseal<T = Record<string, unknown>>(kind: string, s: string): T | null {
  const dot = s.lastIndexOf('.'); if (dot < 1) return null;
  const body = s.slice(0, dot), sig = Buffer.from(s.slice(dot + 1), 'base64url');
  const want = createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('seal:' + kind + ':' + body).digest().subarray(0, 18);
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T; } catch { return null; }
}
