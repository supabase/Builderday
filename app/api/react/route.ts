/* GET /api/react?city=<id>: your own reactions in a city, { mine: { <entry no>: [kinds] } }.
   POST /api/react { city, entry (its number), kind, on }: press a reaction or take it back. Signed in only. */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { authUser } from '@/lib/server/supabase';
import { personByAuth, ensurePerson } from '@/lib/server/people';
import { mineIn, react } from '@/lib/server/reactions';
import { isReact } from '@/lib/reactions';

async function who() { const u = await authUser(); return u ? (await personByAuth(u.id)) || (await ensurePerson(u.email)) : null; }

export async function GET(req: Request) {
  const city = str(new URL(req.url).searchParams.get('city'), 40);
  if (!city) return ok({ mine: {} });
  const p = await who(); if (!p) return ok({ mine: {} });
  return ok({ mine: await mineIn(p, city) });
}

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const b = await body(req); const city = str(b?.city, 40), n = Number(b?.entry), kind = b?.kind, on = b?.on !== false;
  if (!isReact(kind)) return no('That reaction is not one of ours.');
  const p = await who(); if (!p) return no('Sign in to react.', 401);
  const r = await react(p, city, n, kind, on);
  return r.ok ? ok({ count: r.count }) : no(r.error, r.status);
}
