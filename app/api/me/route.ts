/* GET /api/me: the person in this browser, or { signedIn: false }. Also refreshes the session cookies, so a page that
   asks once on load keeps the person signed in. Never cached. */
import { offline, ok } from '@/lib/server/http';
import { authUser } from '@/lib/server/supabase';
import { personByAuth, bootstrapSuper } from '@/lib/server/people';
import { meOf } from '@/lib/server/me';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const off = offline(); if (off) return off;
  const u = await authUser();
  /* a session no sign-in of ours linked to a person (Auth's own sign-up) counts as signed out */
  const p = u ? await personByAuth(u.id) : null;
  if (!p) return ok({ signedIn: false }, { headers: { 'Cache-Control': 'no-store' } });
  await bootstrapSuper(p);
  return ok(await meOf(p, req), { headers: { 'Cache-Control': 'no-store' } });
}
