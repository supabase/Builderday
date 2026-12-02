/* GET /api/me: the person in this browser, or { signedIn: false }. Also refreshes the session cookies, so a page that
   asks once on load keeps the person signed in. Never cached. */
import { offline, ok } from '@/lib/server/http';
import { authUserFast } from '@/lib/server/supabase';
import { personByAuth, bootstrapSuper } from '@/lib/server/people';
import { meOf } from '@/lib/server/me';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const off = offline(); if (off) return off;
  const t = Date.now(), u = await authUserFast();
  /* a session no sign-in of ours linked to a person (Auth's own sign-up) counts as signed out */
  const p = u ? await personByAuth(u.id) : null;
  const timing = () => 'me;dur=' + (Date.now() - t) + ';desc="' + (process.env.VERCEL_REGION || 'local') + '"';
  if (!p) return ok({ signedIn: false }, { headers: { 'Cache-Control': 'no-store', 'Server-Timing': timing() } });
  await bootstrapSuper(p);
  const body = await meOf(p, req);
  return ok(body, { headers: { 'Cache-Control': 'no-store', 'Server-Timing': timing() } });
}
