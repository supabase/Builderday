/* supabase.ts: the two ways the server talks to the database.
   - admin(): the service role. Bypasses row security, so every caller checks the role first (lib/server/roles.ts).
   - asPerson(id) (session.ts): the service role acting as the signed-in person. Database functions (cast_vote,
     scout_vote, the clock) run as them, so the rules in the database hold whatever the route does.
   Sessions are the site's own signed cookie (session.ts); this project keeps no Auth users. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { need } from './env';
import { BASE } from '@/lib/routes';
import { RUN } from '@/lib/day-data';
import { isStaff } from '@/lib/signin';
import { sessionOf, type Session } from './session';
import { TEST_EVENT, isPersona } from '@/lib/test-run';

/* our cookies stay under our own path: on supabase.com/builderday they must not reach the rest of supabase.com */
export const COOKIE_PATH = BASE || '/';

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

/* the person signed in on this request (people.id and email), from the site's own signed session cookie (session.ts).
   A run-through counts only the people it lets in. */
export async function signedIn(): Promise<Session | null> {
  const s = await sessionOf();
  if (!s) return null;
  if (RUN && !(await runLets(s.email))) return null;
  return s;
}
