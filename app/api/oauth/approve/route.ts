/* POST /api/oauth/approve: Allow or Cancel on the sign-in page. The person is the one signed in on the site (its
   session cookie); a run signs in the Supabase team only. Answers with where the browser goes next: the editor's
   redirect, with the code or the refusal. */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { authUser, runLets } from '@/lib/server/supabase';
import { personByAuth } from '@/lib/server/people';
import { answerAsk } from '@/lib/server/oauth';
import { RUN } from '@/lib/day-data';
import { STAFF_ONLY } from '@/lib/signin';

export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const b = await body(req); if (!b) return no('Send the sign-in again.');
  const sealed = str(b.ask, 4000), allow = b.allow === true;
  let person: string | null = null;
  if (allow) {
    const u = await authUser();
    if (!u) return no('Sign in first, then press Allow.', 401);
    if (RUN && !(await runLets(u.email))) return no(STAFF_ONLY, 403);
    const p = await personByAuth(u.id);
    if (!p) return no('Sign in first, then press Allow.', 401);
    person = p.id;
  }
  const r = answerAsk(sealed, person);
  return r.ok ? ok({ to: r.to }) : no(r.error);
}
