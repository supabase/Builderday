/* POST /api/entry/note { note }: the builder's word to the host while their entry is being checked ("I started from the
   Supabase Next.js template"). Only for their own entry, and only while it is on the hosts' list or after. */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { authUser, admin } from '@/lib/server/supabase';
import { ensurePerson, personByAuth } from '@/lib/server/people';
import { entryRowOf } from '@/lib/server/me';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const u = await authUser(); if (!u) return no('Sign in first.', 401);
  const p = (await personByAuth(u.id)) || (await ensurePerson(u.email));
  const e = await entryRowOf(p.id, undefined, 'id, entry_checks(entry)');
  if (!e) return no('You have no entry.', 404);
  if (!e.entry_checks || (Array.isArray(e.entry_checks) && !e.entry_checks.length)) return no('Your entry is not being checked.', 409);
  const note = str((await body(req))?.note, 500).trim();
  const w = await admin().from('entry_checks').update({ builder_note: note || null, builder_note_at: note ? new Date().toISOString() : null }).eq('entry', e.id as string);
  if (w.error) return no('Your note was not saved. Try again.', 500);
  return ok({ note });
}
