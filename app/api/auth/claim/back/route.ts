/* POST /api/auth/claim/back: signed in with the address a place is listed under, while another account of theirs holds
   it, the place moves to this account (lib/server/claim.ts takeBack) */
import { no, offline, ok } from '@/lib/server/http';
import { authUser } from '@/lib/server/supabase';
import { personByAuth } from '@/lib/server/people';
import { takeBack } from '@/lib/server/claim';
import { forget } from '@/lib/server/snapshot';
import { limited } from '@/lib/server/limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const u = await authUser();
  if (!u) return no('Sign in with your Supabase account first.', 401);
  const p = await personByAuth(u.id);
  if (!p) return no('Sign in with your Supabase account first.', 401);
  const lim = await limited(req, 'claim', { id: p.id }, { person: [20, 3600] }); if (lim) return lim;
  const r = await takeBack(p);
  if (!r.ok) return no(r.error, r.status);
  if (r.city) forget(r.city);
  return ok({ claimed: true, city: r.city, cityName: r.cityName, replaced: null, roles: null });
}
