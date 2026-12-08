/* POST /api/vote { city, entry (its number), on }: a public vote, or taking it back. The rules are the database's
   (cast_vote, take_back_vote): one per project per person, never your own, only while voting is open. While the city's
   counts are hidden the answer carries no count. */
import { body, no, offline, ok, said, str } from '@/lib/server/http';
import { signedIn } from '@/lib/server/supabase';
import { asPerson } from '@/lib/server/session';
import { entryIdOf } from '@/lib/server/entry-id';
import { ipOf } from '@/lib/server/env';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const b = await body(req); const city = str(b?.city, 40), n = Number(b?.entry), on = b?.on !== false;
  /* the session from the signed cookie (no database read); the vote function finds the person (public.me()) and refuses
     anyone it does not know. Read beside the project's id. */
  const [id, u] = await Promise.all([entryIdOf(city, n), signedIn()]);
  if (!id) return no('That project is not in the list.', 404);
  if (!u) return no('Sign in to vote.', 401);
  const sb = asPerson(u.id);
  const r = on ? await sb.rpc('cast_vote', { entry_id: id, from_ip: ipOf(req) }) : await sb.rpc('take_back_vote', { entry_id: id });
  if (r.error) return no(said(r.error), r.error.code === '28000' ? 401 : 409);
  /* the count after the press; null while the city's counts are hidden (the database leaves it out) */
  return ok({ votes: (r.data as { votes: number | null }).votes ?? null });
}
