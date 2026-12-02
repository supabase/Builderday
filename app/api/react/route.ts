/* GET /api/react?city=<id>: your own reactions in a city, { mine: { <entry no>: [kinds] } }.
   POST /api/react { city, entry (its number), kind, on }: press a reaction or take it back. Signed in only. */
import { limited } from '@/lib/server/limit';
import { body, no, offline, ok, str } from '@/lib/server/http';
import { authUserFast } from '@/lib/server/supabase';
import { personByAuth } from '@/lib/server/people';
import { mineIn, react } from '@/lib/server/reactions';
import { isReact } from '@/lib/reactions';

async function who() { const u = await authUserFast(); return u ? await personByAuth(u.id) : null; }

export async function GET(req: Request) {
  const city = str(new URL(req.url).searchParams.get('city'), 40);
  const own = { headers: { 'Cache-Control': 'private, no-store' } };
  if (!city) return ok({ mine: {} }, own);
  const p = await who(); if (!p) return ok({ mine: {} }, own);
  return ok({ mine: await mineIn(p, city) }, own);
}

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const b = await body(req); const city = str(b?.city, 40), n = Number(b?.entry), kind = b?.kind, on = b?.on !== false;
  if (!isReact(kind)) return no('That reaction is not one of ours.');
  const p = await who(); if (!p) return no('Sign in to react.', 401);
  const lim = await limited(req, 'react', { id: p.id }, { person: [240, 600] }); if (lim) return lim;
  const r = await react(p, city, n, kind, on);
  return r.ok ? ok({ count: r.count }) : no(r.error, r.status);
}
