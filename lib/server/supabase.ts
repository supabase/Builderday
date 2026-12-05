/* supabase.ts: the two ways the server talks to the database.
   - admin(): the service role. Bypasses row security, so every caller checks the role first (lib/server/roles.ts).
   - asUser(): the signed-in person, from the session cookies. Database functions (cast_vote, judge_vote, the clock)
     run as them, so the rules in the database hold whatever the route does.
   Sessions are Supabase Auth cookies, set and refreshed by @supabase/ssr in route handlers. */
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { need } from './env';
import { BASE } from '@/lib/routes';
import { RUN } from '@/lib/day-data';
import { isStaff } from '@/lib/signin';
import { SESSION_COOKIE } from '@/lib/session-cookie';
import { TEST_EVENT, isPersona } from '@/lib/test-run';

/* our cookies stay under our own path: on supabase.com/builderday they must not reach the rest of supabase.com */
export const COOKIE_PATH = BASE || '/';
/* a run-through lives under Builder Day's path (supabase.com/builderday/internal), so Builder Day's cookies reach it too:
   its own session cookie has its own name, so the two never read each other's */
export const COOKIE_OPTS = { path: COOKIE_PATH, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', name: SESSION_COOKIE };

let adminClient: SupabaseClient | null = null;
export function admin(): SupabaseClient {
  if (!adminClient) adminClient = createClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}

/* who a run-through lets in. The internal run: the Supabase team. The test run: the team, the test run's made-up people,
   and anyone given a role in it (a host or admin of Builder Day opens it from the desk: lib/server/test-run.ts). A
   role is read once a minute per email in each server. */
const testers = new Map<string, { at: number; yes: boolean }>();
export async function runLets(email: string): Promise<boolean> {
  if (!RUN || isStaff(email)) return true;
  if (RUN !== 'test') return false;
  if (isPersona(email)) return true;
  const e = email.toLowerCase(), k = testers.get(e);
  if (k && Date.now() - k.at < 60_000) return k.yes;
  const { data } = await admin().from('people').select('id, roles!roles_person_fkey(id)').eq('email', e).eq('roles.event', TEST_EVENT).maybeSingle();
  const yes = !!(data && Array.isArray(data.roles) && data.roles.length);
  if (testers.size > 2000) testers.clear();
  testers.set(e, { at: Date.now(), yes });
  return yes;
}
/* the server has just given this email a role in the test run */
export function letTester(email: string) { testers.set(email.toLowerCase(), { at: Date.now(), yes: true }); }

/* a client acting as whoever's cookies came with the request; in a route handler it can set refreshed cookies */
export async function asUser(): Promise<SupabaseClient> {
  const jar = await cookies();
  return createServerClient(need('NEXT_PUBLIC_SUPABASE_URL'), need('NEXT_PUBLIC_SUPABASE_ANON_KEY'), {
    cookieOptions: COOKIE_OPTS,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* a server component cannot set cookies; the next route call will */ } },
    },
  });
}

/* the same for the busy routes (a reaction a press, a thousand people at once): the token's signature is checked here against
   the project's published keys (no trip to the Auth server), and only a token that cannot be checked that way (a project
   still on a shared secret) is asked of the Auth server. A session ended on the site stays good here until its token
   runs out (an hour); use authUser where that matters. */
export async function authUserFast(): Promise<{ id: string; email: string } | null> {
  try {
    const { data } = await (await asUser()).auth.getClaims();
    const c = data?.claims;
    /* a token from before the user was marked falls through to the Auth server, which knows the mark */
    if (c?.sub && typeof c.email === 'string' && c.email && (c.app_metadata as { hd?: boolean } | undefined)?.hd) {
      if (RUN && !(await runLets(c.email))) return null;
      return { id: c.sub, email: c.email.toLowerCase() };
    }
  } catch { /* asked of the Auth server below */ }
  return authUser();
}

/* the Auth user behind the cookies, checked with the Auth server (never trusted from the cookie alone) */
export async function authUser(): Promise<{ id: string; email: string } | null> {
  const sb = await asUser();
  const { data } = await sb.auth.getUser();
  if (!data.user || !data.user.email) return null;
  /* only a user this site signed in (auth.ts marks them): Auth's own sign-up is open to the anon key and confirms by itself */
  if (!data.user.app_metadata?.hd) return null;
  /* a run-through is for the Supabase team: a session for anyone else (Auth's own sign-up is open to the anon key) counts for nothing */
  if (RUN && !(await runLets(data.user.email))) return null;
  return { id: data.user.id, email: data.user.email.toLowerCase() };
}
