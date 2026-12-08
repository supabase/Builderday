/* env.ts: what the server is configured with. The backend is on when the Supabase address and both keys are set;
   otherwise every page draws the seeded world and sign-in stays in the browser. Names are listed in env.example.
   Server only (nothing under lib/server is imported by a client component): the service key and the key secret
   never reach a browser. */
import { BASE } from '@/lib/routes';
import { RUN } from '@/lib/day-data';

/* Which database, decided here at runtime and nowhere else. A variable read by a name made at runtime is never baked into
   the build, so what the host sets now is what counts. A pull request's preview (a preview that is not a run) with the
   three STAGING_* settings uses the database's staging branch; everything else, the runs included, the real one. */
const env = (k: string) => (process.env[k] || '').trim();
export function onStaging(): boolean {
  return env('VERCEL' + '_ENV') === 'preview' && !RUN
    && !!(env('STAGING_SUPABASE_URL') && env('STAGING_SUPABASE_ANON_KEY') && env('STAGING_SUPABASE_SERVICE_ROLE_KEY'));
}
export const dbUrl = () => env(onStaging() ? 'STAGING_SUPABASE_URL' : 'NEXT_PUBLIC_' + 'SUPABASE_URL');
export const dbAnonKey = () => env(onStaging() ? 'STAGING_SUPABASE_ANON_KEY' : 'NEXT_PUBLIC_' + 'SUPABASE_ANON_KEY');
export const dbServiceKey = () => env(onStaging() ? 'STAGING_SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_' + 'SERVICE_ROLE_KEY');
/* the local stack (a dev server): nothing in it is real */
export const onLocalDb = () => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(dbUrl());

export function backendOn(): boolean {
  return !!(dbUrl() && dbAnonKey() && dbServiceKey());
}

export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(name + ' is not set. See env.example.');
  return v;
}

/* the site's own address for links in emails and the install line, base path included: SITE_URL (which carries the
   base, e.g. https://supabase.com/builderday), else the request's origin and the base */
export function siteUrl(req?: Request): string {
  const s = process.env.SITE_URL;
  if (s) return s.replace(/\/+$/, '');
  if (req) { const u = new URL(req.url); return u.origin + BASE; }
  return 'http://localhost:4320' + BASE;
}

export const devMail = () => process.env.NODE_ENV !== 'production' && process.env.HACKDAY_DEV_MAIL === '1';

/* signing in (lib/signin.ts): a supabase.com account always; the email and six-digit code only while EMAIL_SIGNIN=on
   (an emergency switch); a stand-in Supabase account only on a dev server with HACKDAY_FAKE_SUPABASE=1 */
export const emailSignIn = () => (process.env.EMAIL_SIGNIN || '').trim().toLowerCase() === 'on';
export const fakeSupabase = () => process.env.NODE_ENV !== 'production' && process.env.HACKDAY_FAKE_SUPABASE === '1';

export function superAdmins(): string[] {
  return (process.env.SUPER_ADMINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}
/* every account on these domains is a super admin too (the Supabase team); SUPER_ADMIN_DOMAINS replaces the list,
   and "none" turns it off. The address is always one a sign-in proved (a supabase.com account or a code). */
export function superDomains(): string[] {
  const v = (process.env.SUPER_ADMIN_DOMAINS || 'supabase.io,supabase.com').trim().toLowerCase();
  return v === 'none' ? [] : v.split(',').map((s) => s.trim().replace(/^@/, '')).filter(Boolean);
}
export function isSuperAdmin(email: string | null | undefined): boolean {
  const e = (email || '').trim().toLowerCase(), at = e.lastIndexOf('@');
  return at > 0 && (superAdmins().indexOf(e) >= 0 || superDomains().indexOf(e.slice(at + 1)) >= 0);
}

/* the caller's address, for the stuffing flags; behind the host's proxy it is the first forwarded one */
export function ipOf(req: Request): string | null {
  const f = req.headers.get('x-forwarded-for');
  const ip = (f ? f.split(',')[0] : req.headers.get('x-real-ip') || '').trim();
  return /^[0-9a-f.:]+$/i.test(ip) ? ip : null;
}

