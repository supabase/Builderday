/* GET /api/me: the person in this browser, or { signedIn: false }. Also refreshes the session cookies, so a page that
   asks once on load keeps the person signed in. Never cached. */
import { offline, ok } from '@/lib/server/http';
import { signedIn } from '@/lib/server/supabase';
import { personById, bootstrapSuper } from '@/lib/server/people';
import { meOf } from '@/lib/server/me';
import { endSession } from '@/lib/server/session';
import { cookies } from 'next/headers';
import { SIGNED_IN_COOKIE } from '@/lib/session-cookie';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const off = offline(); if (off) return off;
  const t = Date.now(), u = await signedIn();
  /* a session whose person has since been removed counts as signed out */
  const p = u ? await personById(u.id) : null;
  const timing = () => 'me;dur=' + (Date.now() - t) + ';desc="' + (process.env.VERCEL_REGION || 'local') + '"';
  /* the page's marker without a session behind it (run out, or from before): cleared, so the next load does not wait */
  if (!p && (await cookies()).has(SIGNED_IN_COOKIE)) await endSession();
  if (!p) return ok({ signedIn: false }, { headers: { 'Cache-Control': 'no-store', 'Server-Timing': timing() } });
  await bootstrapSuper(p);
  const body = await meOf(p, req);
  return ok(body, { headers: { 'Cache-Control': 'no-store', 'Server-Timing': timing() } });
}
