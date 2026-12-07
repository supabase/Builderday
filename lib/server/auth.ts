/* auth.ts: proving who someone is, with no password here and no users in this project's Auth.
   - a supabase.com account (always): the browser sends the token of the login it shares with supabase.com, the
     server asks supabase.com whose it is (platform.ts) and keeps only the confirmed email, a name and the account's id;
   - a six-digit code by email: only while EMAIL_SIGNIN=on, an emergency switch (also how a different Luma email is
     claimed). The server makes the code, keeps only its hash for ten minutes and five tries, and sends it (mail.ts).
   Each ends with the site's own signed session cookie naming the person (session.ts). Being on a city's list comes from
   Luma (or a host); being in the room comes from a host at the door (room.ts). */
import { cookies } from 'next/headers';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { COOKIE_PATH, admin, runLets } from './supabase';
import { DESK_COOKIE, deskMark } from './keys';
import { send } from './mail';
import { bootstrapSuper, ensurePerson, norm, passOf, personBySupabaseId, type Person } from './people';
import { need, siteUrl } from './env';
import { RESEND_S } from '@/lib/forms';
import { lookUpOnLuma } from './registrations';
import { platformUser } from './platform';
import { startSession } from './session';
import { RUN } from '@/lib/day-data';
import { isPersona } from '@/lib/test-run';
import { STAFF_ONLY, STAND_IN } from '@/lib/signin';

/* a run-through signs in the Supabase team only (lib/signin.ts); the test run also its testers (supabase.ts runLets) */
const refused = async (email: string) => !!RUN && !(await runLets(email));

/* a Supabase account or the code proves the email at this moment: it may open the desk */
async function markDesk(person: string) {
  const jar = await cookies();
  jar.set(DESK_COOKIE, deskMark(person), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: COOKIE_PATH, maxAge: 60 * 60 * 24 * 14 });
}

/* after any sign-in this server checked: the person (made if new), how they signed in, the session cookie and the
   desk's mark; SUPER_ADMINS get their role. A supabase.com account once is for good; an account only ever signed in by
   an email code votes only with a place on a list (cast_vote), since anyone can make new addresses. */
async function afterSignIn(email: string, via: 'supabase' | 'code', lookUp = false, name?: string | null, supabaseId?: string | null): Promise<Person> {
  /* the supabase.com account is who they are (as the Launch Week site keys tickets by it): the person who signed in with
     it before, even if the account's email has changed since; else the person under this email */
  const p = (supabaseId && await personBySupabaseId(supabaseId)) || await ensurePerson(email, name), db = admin(), at = new Date().toISOString();
  const { error } = await db.from('people').update(via === 'supabase' ? { signed_in_via: 'supabase', signed_in_at: at } : { signed_in_at: at }).eq('id', p.id);
  if (error) throw new Error('could not mark the sign-in: ' + error.message);
  if (via === 'code') await db.from('people').update({ signed_in_via: 'code' }).eq('id', p.id).is('signed_in_via', null);
  /* the account's id, once; another person already holding it (an email changed on supabase.com) keeps it */
  if (supabaseId) await db.from('people').update({ supabase_id: supabaseId }).eq('id', p.id).is('supabase_id', null);
  p.signed_in_at = at;
  await Promise.all([startSession(p.id, p.email), markDesk(p.id)]);
  const [, pass] = await Promise.all([bootstrapSuper(p), lookUp ? passOf(p.id) : null]);
  /* no place yet: the webhook may not have arrived for someone who registered minutes ago, so ask Luma once */
  if (lookUp && !pass) { try { await lookUpOnLuma(p.email); } catch (e) { console.error('Luma look-up failed:', e instanceof Error ? e.message : e); } }
  return p;
}

/* ---------------- the six-digit code ---------------- */
/* a code lasts ten minutes and five wrong tries; the link in the same email works once within the ten minutes */
const CODE_MS = 10 * 60_000, CODE_TRIES = 5;
const codeHash = (email: string, code: string) => createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('code:' + email + ':' + code).digest('base64url');
const linkHash = (token: string) => createHash('sha256').update(token).digest('base64url');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export type CodeResult = { ok: true; wait: number } | { ok: false; error: string; wait?: number; status?: number };
export async function sendCode(email: string, req: Request, next?: string): Promise<CodeResult> {
  const e = norm(email), db = admin();
  if (await refused(e)) return { ok: false, status: 403, error: STAFF_ONLY };
  /* one code each RESEND_S seconds per address, counted from the outbox */
  const since = new Date(Date.now() - RESEND_S * 1000).toISOString();
  const { data: recent } = await db.from('outbox').select('created_at').eq('to_email', e).eq('template', 'code').gte('created_at', since).order('created_at', { ascending: false }).limit(1);
  if (recent && recent.length) {
    const wait = Math.ceil((new Date(recent[0].created_at).getTime() + RESEND_S * 1000 - Date.now()) / 1000);
    return { ok: false, error: 'We just sent a code. Send a new one in ' + wait + ' s.', wait };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0'), token = randomBytes(24).toString('base64url');
  /* a new code replaces the last one for this address, tries back to none */
  const { error } = await db.from('sign_in_codes').upsert({ email: e, code_hash: codeHash(e, code), link_hash: linkHash(token), made_at: new Date().toISOString(), tries: 0 });
  if (error) { console.error('code: not kept:', error.message); return { ok: false, error: 'We could not make a code. Try again in a minute.' }; }
  const link = siteUrl(req) + '/in/confirm?th=' + encodeURIComponent(token) + (next ? '&next=' + encodeURIComponent(next) : '');
  const s = await send(e, 'code', { code, link });
  if (s.status === 'failed') { console.error('code: mail failed:', s.error); return { ok: false, error: 'The email did not go out. Try again in a minute.' }; }
  return { ok: true, wait: RESEND_S };
}

const WRONG = 'That code does not match. Check the email and try again, or send a new code.';
export async function verifyCode(email: string, code: string): Promise<{ ok: true; person: Person } | { ok: false; error: string }> {
  const e = norm(email), db = admin();
  if (await refused(e)) return { ok: false, error: STAFF_ONLY };
  if (!/^\d{6}$/.test(code)) return { ok: false, error: 'Enter all six digits from the email.' };
  const { data: row } = await db.from('sign_in_codes').select('code_hash, made_at, tries').eq('email', e).maybeSingle();
  if (!row || Date.parse(row.made_at) < Date.now() - CODE_MS) return { ok: false, error: 'That code has run out. Send a new one.' };
  if (row.tries >= CODE_TRIES) return { ok: false, error: 'Too many tries. Send a new code.' };
  if (!same(codeHash(e, code), row.code_hash)) {
    await db.from('sign_in_codes').update({ tries: row.tries + 1 }).eq('email', e).eq('code_hash', row.code_hash);
    return { ok: false, error: WRONG };
  }
  /* used once: a second press with the same code finds nothing */
  const { data: used } = await db.from('sign_in_codes').delete().eq('email', e).eq('code_hash', row.code_hash).select('email');
  if (!used || !used.length) return { ok: false, error: WRONG };
  return { ok: true, person: await afterSignIn(e, 'code', true) };
}

/* the link in the code email, after the person presses the button on /in/confirm (so a mail scanner opening the
   link uses nothing up) */
export async function confirmToken(token: string): Promise<{ ok: true; person: Person } | { ok: false; error: string }> {
  const gone = { ok: false as const, error: 'That link has been used or has run out. Ask for a new code.' };
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return gone;
  const since = new Date(Date.now() - CODE_MS).toISOString();
  const { data } = await admin().from('sign_in_codes').delete().eq('link_hash', linkHash(token)).gte('made_at', since).select('email');
  const email = data?.[0]?.email as string | undefined;
  if (!email) return gone;
  if (await refused(email)) return { ok: false, error: STAFF_ONLY };
  return { ok: true, person: await afterSignIn(email, 'code', true) };
}

/* ---------------- the stand-in (previews) ---------------- */
/* A preview signs in to a stand-in project (lib/signin.ts), whose accounts prove nothing about who someone is, and
   previews use the real database. So there a stand-in account is a test person of its own, never a real one: its email
   becomes <name>.<domain>@standin.test (no staff domain, no Luma place, no one else's roles), and it counts as a code
   sign-in (it votes only with a place on a list). A role for it is given by hand on the desk. Off on the local database
   (unless STAND_IN_GUARD=on, to test this) and on the staging branch a preview uses (next.config.ts sets it off). */
const localDb = () => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(process.env.NEXT_PUBLIC_SUPABASE_URL || '');
export const standInGuarded = () => {
  if (!STAND_IN) return false;
  const g = (process.env.STAND_IN_GUARD || '').trim().toLowerCase();
  /* off only where next.config.ts says the database is staging; on for a real one, and on the local one when asked */
  return g === 'on' || (g !== 'off' && !localDb());
};
export const STAND_IN_DOMAIN = 'standin.test';
export function standInEmail(email: string): string {
  const e = norm(email), at = e.lastIndexOf('@');
  const clean = (x: string) => x.replace(/[^a-z0-9.-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '').slice(0, 40) || 'x';
  return clean(e.slice(0, at)) + '.' + clean(e.slice(at + 1)) + '@' + STAND_IN_DOMAIN;
}

/* ---------------- a supabase.com account ---------------- */
/* the token of the supabase.com login: its confirmed email signs in here and may open the desk (it proves the inbox
   as well as a code does). The token is not kept. */
export async function supabaseSignIn(token: string): Promise<{ ok: true; person: Person } | { ok: false; error: string; status: number }> {
  const u = await platformUser(token);
  if (!u.ok) return u;
  if (await refused(u.user.email)) return { ok: false, status: 403, error: STAFF_ONLY };
  let person: Person;
  const guarded = standInGuarded();
  try { person = guarded ? await afterSignIn(standInEmail(u.user.email), 'code', false, u.user.name) : await afterSignIn(u.user.email, 'supabase', true, u.user.name, u.user.id); }
  catch (e) { console.error('sign-in failed:', e instanceof Error ? e.message : e); return { ok: false, status: 502, error: 'Signing in didn’t go through.' }; }
  if (!guarded && u.user.createdAt && Number.isFinite(Date.parse(u.user.createdAt))) await admin().from('people').update({ account_created_at: u.user.createdAt }).eq('id', person.id);
  return { ok: true, person };
}

/* ---------------- the test run ---------------- */
/* sign this browser in as a person the server has already vouched for: a tester arriving with the desk's ticket, or one
   of the test run's made-up people (lib/server/test-run.ts). Only the test run's deploy calls it. */
export async function signInPerson(email: string, name?: string | null): Promise<{ ok: true; person: Person } | { ok: false; error: string }> {
  if (RUN !== 'test') return { ok: false, error: 'Only in the test run.' };
  /* a made-up person counts as a supabase.com sign-in (so it votes); a real tester keeps how they signed in before */
  try { return { ok: true, person: await afterSignIn(email, isPersona(email) ? 'supabase' : 'code', false, name) }; }
  catch (e) { console.error('sign-in failed:', e instanceof Error ? e.message : e); return { ok: false, error: 'Signing in didn’t go through.' }; }
}
