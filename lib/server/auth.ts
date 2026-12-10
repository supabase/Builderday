/* auth.ts: proving who someone is, with no password here.
   - a supabase.com account (always): the browser sends the token of the login it shares with supabase.com, the
     server asks supabase.com whose it is (platform.ts) and signs in that confirmed email;
   - a six-digit code by email: only while EMAIL_SIGNIN=on, an emergency switch. Supabase Auth makes it with
     generateLink, we send it (mail.ts).
   Each ends with our own Supabase Auth session in the browser's cookies: generateLink gives a one-use hashed token for
   the email, and verifyOtp on the cookie client turns it into a session. Auth sends no mail of its own.
   Being on a city's list comes from Luma (or a host); being in the room comes from a host at the door (room.ts). */
import { cookies } from 'next/headers';
import { COOKIE_PATH, admin, asUser, runLets } from './supabase';
import { DESK_COOKIE, deskMark } from './keys';
import { send } from './mail';
import { bootstrapSuper, ensurePerson, norm, passOf, type Person } from './people';
import { siteUrl } from './env';
import { RESEND_S } from '@/lib/forms';
import { lookUpOnLuma } from './registrations';
import { after } from 'next/server';
import { platformUser } from './platform';
import { RUN } from '@/lib/day-data';
import { isPersona } from '@/lib/test-run';
import { STAFF_ONLY } from '@/lib/signin';

/* a run-through signs in the Supabase team only (lib/signin.ts); the test run also its testers (supabase.ts runLets) */
const refused = async (email: string) => !!RUN && !(await runLets(email));

/* A one-use link for this email from Auth, making the user if new. Users this server made carry hd=true in their app
   metadata (only the service role can set it). One without it, made before this call, came from Auth's own sign-up
   (open to the public anon key): it is deleted, with its password and sessions, and made again here, so nobody can
   set up an account for someone else's address and wait for them to sign in. */
type Link = NonNullable<Awaited<ReturnType<ReturnType<typeof admin>['auth']['admin']['generateLink']>>['data']>;
async function ownLink(email: string): Promise<{ ok: true; link: Link } | { ok: false; error: string }> {
  const db = admin(), e = norm(email), t0 = Date.now();
  let r = await db.auth.admin.generateLink({ type: 'magiclink', email: e });
  if (r.error || !r.data?.user) return { ok: false, error: r.error?.message || 'no user' };
  const u = r.data.user;
  if (u.app_metadata?.hd) return { ok: true, link: r.data };
  /* made by this call: no sign-in yet and only just created. Auth's sign-up signs in at once (it confirms by itself) */
  if (u.last_sign_in_at || Date.parse(u.created_at) < t0 - 5000) {
    const d = await db.auth.admin.deleteUser(u.id);
    if (d.error) return { ok: false, error: d.error.message };
    console.warn('sign-in: replaced an Auth user made outside the site');
    r = await db.auth.admin.generateLink({ type: 'magiclink', email: e });
    if (r.error || !r.data?.user) return { ok: false, error: r.error?.message || 'no user' };
  }
  const m = await db.auth.admin.updateUserById(r.data.user.id, { app_metadata: { hd: true } });
  if (m.error) return { ok: false, error: m.error.message };
  return { ok: true, link: r.data };
}

/* A room arriving at once (doors open in several cities) is a burst of sign-ins, and Auth answers a burst with
   "Database error" once its connections run out. Each instance lets a few through at a time; the rest wait their turn. */
const AUTH_AT_ONCE = 8;
let inAuth = 0;
const authQueue: (() => void)[] = [];
async function authTurn<T>(f: () => Promise<T>): Promise<T> {
  if (inAuth >= AUTH_AT_ONCE) await new Promise<void>((r) => authQueue.push(r));
  inAuth++;
  try { return await f(); } finally { inAuth--; authQueue.shift()?.(); }
}

/* make (if new) the Auth user for this email and put its session in the cookies. Auth keeps one token per user, so
   two sign-ins for one email in the same instant (one person, two devices) can spend each other's token; and Auth under
   a burst fails now and then: three tries, further apart each time. */
async function signInAs(email: string): Promise<{ ok: true; user: string } | { ok: false; error: string }> {
  let last = '';
  for (let k = 0; k < 3; k++) {
    if (k) await new Promise((r) => setTimeout(r, 300 * 2 ** k * (0.5 + Math.random())));   // spread out when Auth is busy
    const r = await authTurn(async (): Promise<{ user: string } | { error: string }> => {
      const l = await ownLink(email);
      if (!l.ok || !l.link.properties?.hashed_token) return { error: l.ok ? 'no token' : l.error };
      const sb = await asUser();
      const v = await sb.auth.verifyOtp({ type: 'email', token_hash: l.link.properties.hashed_token });
      if (!v.error && v.data.user) return { user: v.data.user.id };
      return { error: v.error?.message || 'no user' };
    });
    if ('user' in r) { await clearDesk(); return { ok: true, user: r.user }; }
    last = r.error;
  }
  console.error('sign-in failed:', last);
  return { ok: false, error: 'Signing in didn’t go through.' };
}

/* a Supabase account or the code proves the email at this moment: it may open the desk */
async function markDesk(authUser: string) {
  const jar = await cookies();
  jar.set(DESK_COOKIE, deskMark(authUser), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: COOKIE_PATH, maxAge: 60 * 60 * 24 * 14 });
}
async function clearDesk() { (await cookies()).delete({ name: DESK_COOKIE, path: COOKIE_PATH }); }

/* after any sign-in this server checked: the person (made if new) is linked to this Auth user, the only way a session
   becomes a person; SUPER_ADMINS get their role. How they signed in is kept: a supabase.com account once is for good;
   an account only ever signed in by an email code votes only with a place on a list (cast_vote), since anyone can make
   new addresses. */
async function afterSignIn(email: string, authId: string, via: 'supabase' | 'code', lookUp = false, name?: string | null): Promise<Person> {
  const p = await ensurePerson(email, name), db = admin();
  const { error } = await db.from('people').update(via === 'supabase' ? { auth_user: authId, signed_in_via: 'supabase' } : { auth_user: authId }).eq('id', p.id);
  if (error) throw new Error('could not link the account: ' + error.message);
  if (via === 'code') await db.from('people').update({ signed_in_via: 'code' }).eq('id', p.id).is('signed_in_via', null);
  p.auth_user = authId;
  const [, pass] = await Promise.all([bootstrapSuper(p), lookUp ? passOf(p.id) : null]);
  /* no place yet: the webhook may not have arrived for someone who registered minutes ago, so ask Luma once */
  /* after the answer: Luma is rate limited (one key for the whole calendar), so sign-in never waits on it */
  if (lookUp && !pass) {
    const look = () => lookUpOnLuma(p.email).then(() => undefined, (e) => { console.error('Luma look-up failed:', e instanceof Error ? e.message : e); });
    try { after(look); } catch { void look(); }
  }
  return p;
}

/* ---------------- the six-digit code ---------------- */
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
  const l = await ownLink(e);
  if (!l.ok || !l.link.properties?.email_otp) { console.error('code: no link:', l.ok ? 'no code' : l.error); return { ok: false, error: 'We could not make a code. Try again in a minute.' }; }
  const data = l.link;
  const link = siteUrl(req) + '/in/confirm?th=' + encodeURIComponent(data.properties.hashed_token) + (next ? '&next=' + encodeURIComponent(next) : '');
  const s = await send(e, 'code', { code: data.properties.email_otp, link });
  if (s.status === 'failed') { console.error('code: mail failed:', s.error); return { ok: false, error: 'The email did not go out. Try again in a minute.' }; }
  return { ok: true, wait: RESEND_S };
}

export async function verifyCode(email: string, code: string): Promise<{ ok: true; person: Person } | { ok: false; error: string }> {
  if (await refused(email)) return { ok: false, error: STAFF_ONLY };
  if (!/^\d{6}$/.test(code)) return { ok: false, error: 'Enter all six digits from the email.' };
  const sb = await asUser();
  const v = await sb.auth.verifyOtp({ type: 'email', email: norm(email), token: code });
  if (v.error || !v.data.user) return { ok: false, error: 'That code does not match. Check the email and try again, or send a new code.' };
  await markDesk(v.data.user.id);
  return { ok: true, person: await afterSignIn(email, v.data.user.id, 'code', true) };
}

/* the link in the code email, after the person presses the button on /in/confirm (so a mail scanner opening the
   link uses nothing up) */
export async function confirmToken(tokenHash: string): Promise<{ ok: true; person: Person } | { ok: false; error: string }> {
  const sb = await asUser();
  const v = await sb.auth.verifyOtp({ type: 'email', token_hash: tokenHash });
  if (v.error || !v.data.user?.email) return { ok: false, error: 'That link has been used or has run out. Ask for a new code.' };
  if (await refused(v.data.user.email)) { await sb.auth.signOut(); return { ok: false, error: STAFF_ONLY }; }
  await markDesk(v.data.user.id);
  return { ok: true, person: await afterSignIn(v.data.user.email, v.data.user.id, 'code', true) };
}

/* ---------------- a supabase.com account ---------------- */
/* the token of the supabase.com login: its confirmed email signs in here and may open the desk (it proves the inbox
   as well as a code does) */
export async function supabaseSignIn(token: string): Promise<{ ok: true; person: Person } | { ok: false; error: string; status: number }> {
  const u = await platformUser(token);
  if (!u.ok) return u;
  if (await refused(u.user.email)) return { ok: false, status: 403, error: STAFF_ONLY };
  const s = await signInAs(u.user.email);
  if (!s.ok) return { ok: false, status: 502, error: s.error };
  await markDesk(s.user);
  const person = await afterSignIn(u.user.email, s.user, 'supabase', true, u.user.name);
  if (u.user.createdAt && Number.isFinite(Date.parse(u.user.createdAt))) await admin().from('people').update({ account_created_at: u.user.createdAt }).eq('id', person.id);
  return { ok: true, person };
}

/* ---------------- the test run ---------------- */
/* sign this browser in as a person the server has already vouched for: a tester arriving with the desk's ticket, or one
   of the test run's made-up people (lib/server/test-run.ts). Only the test run's deploy calls it. */
export async function signInPerson(email: string, name?: string | null): Promise<{ ok: true; person: Person } | { ok: false; error: string }> {
  if (RUN !== 'test') return { ok: false, error: 'Only in the test run.' };
  const s = await signInAs(email);
  if (!s.ok) return s;
  await markDesk(s.user);
  /* a made-up person counts as a supabase.com sign-in (so it votes); a real tester keeps how they signed in before */
  return { ok: true, person: await afterSignIn(email, s.user, isPersona(email) ? 'supabase' : 'code', false, name) };
}
