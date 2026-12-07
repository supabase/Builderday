/* platform.ts: who a supabase.com access token belongs to.
   The browser sends the token of the supabase.com login it shares with the dashboard (lib/signin.ts). We ask
   supabase.com's auth server (GET /user, the same server the dashboard uses) and keep only the confirmed email, a
   name, the account's id and when it was made. The token is never stored, logged or used for anything else. */
import { PLATFORM, FAKE_PREFIX, STAND_IN } from '@/lib/signin';
import { emailOK } from '@/lib/forms';
import { fakeSupabase } from './env';

/* createdAt: when the supabase.com account was made (votes from accounts made that day are a sign for the hosts) */
type PlatformUser = { email: string; name: string | null; createdAt?: string | null; id?: string | null };
export type PlatformResult = { ok: true; user: PlatformUser } | { ok: false; status: number; error: string };

const RAN_OUT = 'Your Supabase sign-in has run out. Sign in on supabase.com again, then come back.';

export async function platformUser(token: string): Promise<PlatformResult> {
  const t = String(token || '').trim();
  if (fakeSupabase() && t.startsWith(FAKE_PREFIX)) {
    const email = t.slice(FAKE_PREFIX.length).toLowerCase();
    return emailOK(email) ? { ok: true, user: { email, name: null } } : { ok: false, status: 400, error: 'Check the email. It needs an @ and a domain.' };
  }
  if (!/^[A-Za-z0-9._-]{20,8192}$/.test(t)) return { ok: false, status: 401, error: RAN_OUT };
  let r: Response;
  /* a dev server or a preview with the stand-in (lib/signin.ts): its project's Auth vouches instead of supabase.com's */
  const server = STAND_IN ? STAND_IN.auth : PLATFORM.auth, extra: Record<string, string> = STAND_IN ? { apikey: STAND_IN.key } : {};
  try { r = await fetch(server + '/user', { headers: { Authorization: 'Bearer ' + t, ...extra }, cache: 'no-store', signal: AbortSignal.timeout(8000) }); }
  catch { return { ok: false, status: 502, error: 'supabase.com did not answer. Try again in a moment.' }; }
  if (r.status === 401 || r.status === 403) return { ok: false, status: 401, error: RAN_OUT };
  if (!r.ok) return { ok: false, status: 502, error: 'supabase.com did not answer. Try again in a moment.' };
  const u = await r.json().catch(() => null) as { id?: string; email?: string; email_confirmed_at?: string | null; confirmed_at?: string | null; created_at?: string | null; user_metadata?: Record<string, unknown> } | null;
  const email = String(u?.email || '').trim().toLowerCase();
  if (!u || !emailOK(email)) return { ok: false, status: 403, error: 'Your Supabase account has no email we can use. Add one on supabase.com.' };
  if (!u.email_confirmed_at && !u.confirmed_at) return { ok: false, status: 403, error: 'Confirm your email on supabase.com first, then come back.' };
  const m = u.user_metadata || {}, pick = (k: string) => (typeof m[k] === 'string' && (m[k] as string).trim() ? (m[k] as string).trim().slice(0, 60) : null);
  return { ok: true, user: { email, name: pick('full_name') || pick('name') || pick('user_name'), createdAt: typeof u.created_at === 'string' ? u.created_at : null, id: !STAND_IN && typeof u.id === 'string' && /^[0-9a-f-]{36}$/i.test(u.id) ? u.id : null } };   /* a stand-in account's id is not a supabase.com account */
}
