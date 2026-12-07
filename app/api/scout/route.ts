/* POST /api/scout { city, entry (its number), delta }: a scout's press, several votes at once or some taken back.
   The budget and the rest are the database's (scout_vote). */
import { body, no, offline, ok, said, str } from '@/lib/server/http';
import { signedIn } from '@/lib/server/supabase';
import { asPerson } from '@/lib/server/session';
import { entryIdOf } from '@/lib/server/entry-id';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const b = await body(req); const city = str(b?.city, 40), n = Number(b?.entry), delta = Math.trunc(Number(b?.delta));
  /* the session from the signed cookie; the database finds the person (public.me()) inside the vote function */
  const [id, u] = await Promise.all([entryIdOf(city, n), signedIn()]);
  if (!id) return no('That project is not in the list.', 404);
  if (!u) return no('Sign in to vote.', 401);
  const sb = asPerson(u.id);
  const r = await sb.rpc('scout_vote', { entry_id: id, delta });
  if (r.error) return no(said(r.error), r.error.code === '28000' ? 401 : r.error.code === '42501' ? 403 : 409);
  const m = await sb.rpc('my_scouting', { c: city });
  return ok({ votes: (r.data as { votes: number }).votes, scouting: Array.isArray(m.data) ? m.data[0] : m.data });
}
