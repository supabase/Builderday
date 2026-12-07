/* session.ts: who is signed in on this browser, kept by the site itself.

   People sign in with their supabase.com account (or a code from their inbox while that switch is on). They are not
   users of this project: once the server has checked the login, it writes one signed cookie naming the person (people.id),
   their email and when it ends. Nothing is kept in Supabase Auth. The database still knows who acts: asPerson(id) is the
   service role with the person named in a header, which public.me() reads (migration 20261208100000_own_sessions.sql).

   Two cookies, both under the site's path:
   - the session (httpOnly), signed with HACKDAY_KEY_SECRET;
   - a marker the page can see (lib/session-cookie.ts), so it knows at once whether to wait for /api/me. It proves nothing. */
import { cookies } from 'next/headers';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { seal, unseal } from './keys';
import { need } from './env';
import { COOKIE_PATH } from './supabase';
import { SESSION_COOKIE, SIGNED_IN_COOKIE } from '@/lib/session-cookie';

/* thirty days, then sign in again (on supabase.com that happens by itself while the supabase.com login lasts) */
export const SESSION_DAYS = 30;
type Note = { p: string; e: string; x: number };
export type Session = { id: string; email: string };

const base = () => ({ path: COOKIE_PATH, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', maxAge: SESSION_DAYS * 86400 });

/* the session a cookie value carries, if its signature holds and it has not run out */
export function readSession(value: string | undefined | null): Session | null {
  if (!value) return null;
  const n = unseal<Note>('session', value);
  if (!n || typeof n.p !== 'string' || typeof n.e !== 'string' || typeof n.x !== 'number' || n.x * 1000 < Date.now()) return null;
  return { id: n.p, email: n.e };
}

/* sign this browser in as the person (a route handler or server action: only they can set cookies) */
export async function startSession(person: string, email: string) {
  const jar = await cookies();
  const value = seal('session', { p: person, e: email.toLowerCase(), x: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 } satisfies Note);
  jar.set(SESSION_COOKIE, value, { ...base(), httpOnly: true });
  jar.set(SIGNED_IN_COOKIE, '1', { ...base(), httpOnly: false });
}

export async function endSession() {
  const jar = await cookies();
  jar.delete({ name: SESSION_COOKIE, path: COOKIE_PATH });
  jar.delete({ name: SIGNED_IN_COOKIE, path: COOKIE_PATH });
  /* Supabase Auth's cookies from before this site kept its own sessions: gone too */
  for (const c of jar.getAll()) if (/^sb-.*-auth-token(\.\d+)?$/.test(c.name)) jar.delete({ name: c.name, path: COOKIE_PATH });
}

/* the session on this request, from its cookie alone (no database read) */
export async function sessionOf(): Promise<Session | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/* the service role acting as this person: database functions see them as public.me(). The service role passes row
   security, so only call functions that check who is acting (cast_vote, scout_vote, the clock, settle_tie). */
export function asPerson(person: string): SupabaseClient {
  return createClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'x-hd-person': person } },
  });
}
