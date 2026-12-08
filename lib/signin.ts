/* signin.ts: how people sign in, shared by the browser and the server.
   Builder Day signs people in with their supabase.com account. supabase.com and its dashboard keep that login in the
   browser's local storage on supabase.com (key below, the same as Supabase's own packages/common/gotrue.ts), so a page
   served from supabase.com/builderday reads it and a person already signed in there is signed in here too.
   - SIGNIN_HOSTS: where that shared login exists (supabase.com once it serves /builderday). Anywhere else the sheet
     says so, unless one of the two switches below is on.
   - Email fallback (NEXT_PUBLIC_EMAIL_SIGNIN=on, and EMAIL_SIGNIN=on on the server): the old email and six-digit code,
     only for an emergency, such as the address on supabase.com not being ready on the day.
   - Stand-in sign-in (STAND_IN below): on a dev server and a preview, where supabase.com's login cannot reach, the
     button goes to our own sign-in page (/dev/sign-in), which signs in for real to another Supabase project's Auth;
     the server then checks that project's token the way it checks supabase.com's. The Launch Week site does the same.
     Set STAND_IN_AUTH_URL (its /auth/v1) and STAND_IN_AUTH_KEY (its publishable key); next.config.ts passes them on
     only where they are allowed (never production, never a run).
   - Typed stand-in (NEXT_PUBLIC_FAKE_SUPABASE=1, and HACKDAY_FAKE_SUPABASE=1 on the server, never in production): a
     pretend account typed as an email, for the test scripts and a dev server with no stand-in project. */

export const PLATFORM = {
  auth: process.env.NEXT_PUBLIC_SUPABASE_PLATFORM_AUTH || 'https://auth.supabase.io/auth/v1',
  key: 'supabase.dashboard.auth.token',
  signIn: 'https://supabase.com/dashboard/sign-in',
  signUp: 'https://supabase.com/dashboard/sign-up',
};

export const SIGNIN_HOSTS = (process.env.NEXT_PUBLIC_SIGNIN_HOSTS || 'supabase.com,www.supabase.com').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
export const EMAIL_FALLBACK = process.env.NEXT_PUBLIC_EMAIL_SIGNIN === 'on';
export const FAKE_SUPABASE = process.env.NEXT_PUBLIC_FAKE_SUPABASE === '1' && process.env.NODE_ENV !== 'production';
export const STAND_IN: { auth: string; key: string } | null = process.env.NEXT_PUBLIC_STAND_IN_AUTH && process.env.NEXT_PUBLIC_STAND_IN_KEY
  ? { auth: process.env.NEXT_PUBLIC_STAND_IN_AUTH.replace(/\/+$/, ''), key: process.env.NEXT_PUBLIC_STAND_IN_KEY } : null;

/* A run-through is for the Supabase team only: every page waits behind a sign-in (proxy.ts, app/team) and the server
   signs in nobody else (lib/server/auth.ts). The team is whoever signs in with an email on these domains. */
export const STAFF_DOMAINS = (process.env.NEXT_PUBLIC_STAFF_DOMAINS || 'supabase.io,supabase.com').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
export const isStaff = (email: string | null | undefined): boolean => {
  const e = String(email || '').trim().toLowerCase(), at = e.lastIndexOf('@');
  return at > 0 && STAFF_DOMAINS.indexOf(e.slice(at + 1)) >= 0;
};
export const STAFF_ONLY = 'Internal Builder Day is for the Supabase team. Sign in with your @' + (STAFF_DOMAINS[0] || 'supabase.io') + ' account.';

/* a stand-in token carries the email it pretends to be */
export const FAKE_PREFIX = 'fake.';

/* the words, in one place */
export const SIGNIN_WITH = 'Sign in with Supabase';
export const SIGNIN_WHY = 'Use your supabase.com account. No new password.';
export const SIGNIN_ELSEWHERE = 'Signing in only works on supabase.com/builderday.';

/* Coming back from supabase.com's sign-in in the same tab. The dashboard sends a sign-in on to returnTo, and its page at
   /dashboard/builderday loads /builderday with the query kept; it goes no deeper than /builderday, and the dashboard's
   check (validateReturnTo, RETURN_SAFE below) allows only letters, digits, -, _, = and & after the ?. So the page to
   come back to travels as plain values, and proxy.ts turns them back into it:
     back=<city id> or back=desk, p=<project slug>, city=<wheel index>, signin=1 (the test switch).
   Same tab only while NEXT_PUBLIC_SIGNIN_RETURN=on, once that dashboard page is live; until then supabase.com opens in
   a new tab and the page waits for the login to appear. */
/* a run-through (lib/day-data.ts RUN) lives at another path, which the dashboard does not send people back to: new tab */
export const SIGNIN_RETURN = process.env.NEXT_PUBLIC_SIGNIN_RETURN === 'on' && !process.env.NEXT_PUBLIC_RUN;
export const SIGNIN_BACK = 'You sign in on supabase.com and come straight back here.';
/* the dashboard's own rule for returnTo, copied so the stand-in on a dev server refuses what supabase.com refuses */
export const RETURN_SAFE = /^\/[a-zA-Z0-9/\-_]*(?:\?[a-zA-Z0-9\-_=&]*)?$/;
const VALUE = /^[a-z0-9-]{1,60}$/;
const CITY_AT = /^\/city\/([^/?#]+)(?:\/p\/([^/?#]+))?\/?$/;

/* the values for a page: path without the base path, search as in location.search */
function returnValues(path: string, search: string, test: boolean): string {
  const q = new URLSearchParams(search), out = new URLSearchParams();
  const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return ''; } };
  const m = CITY_AT.exec(path);
  if (m && VALUE.test(dec(m[1]))) { out.set('back', dec(m[1])); if (m[2] && VALUE.test(dec(m[2]))) out.set('p', dec(m[2])); }
  else if (/^\/desk(?:\/|$)/.test(path)) out.set('back', 'desk');
  else { const c = q.get('city'); if (c && /^\d{1,2}$/.test(c)) out.set('city', c); }
  if (test || q.get('signin') === '1') out.set('signin', '1');
  return out.toString();
}
/* returnTo for supabase.com's sign-in: the site's root with the values, or the bare root if the dashboard would refuse it */
export function returnTo(base: string, path: string, search: string, test: boolean): string {
  const root = base || '/', v = returnValues(path, search, test), rt = v ? root + '?' + v : root;
  return RETURN_SAFE.test(rt) ? rt : root;
}
/* proxy.ts: the page the values name, or null to stay on the root (the values then dropped) */
export function backTo(q: URLSearchParams, cities: readonly string[]): { path: string; search: string } {
  const back = q.get('back') || '', p = q.get('p') || '', keep = new URLSearchParams();
  if (q.get('signin') === '1') keep.set('signin', '1');
  const search = keep.toString() ? '?' + keep.toString() : '';
  if (cities.indexOf(back) >= 0) return { path: '/city/' + back + (VALUE.test(p) ? '/p/' + p : ''), search };
  if (back === 'desk') return { path: '/desk', search };
  return { path: '/', search };
}
