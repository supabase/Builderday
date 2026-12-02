/* POST /api/entry/picture: take your entry's picture again from the demo page's share image */
import { no, offline, ok } from '@/lib/server/http';
import { authUser } from '@/lib/server/supabase';
import { entryRowOf } from '@/lib/server/me';
import { personByAuth } from '@/lib/server/people';
import { refreshPicture } from '@/lib/server/entries';
import { mayBuild } from '@/lib/server/room';
import { limited } from '@/lib/server/limit';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const u = await authUser(); const p = u ? await personByAuth(u.id) : null;
  if (!p) return no('Sign in first.', 401);
  /* each take stores a new picture */
  const lim = await limited(req, 'picture', { id: p.id }, { person: [20, 600] }); if (lim) return lim;
  const e = await entryRowOf(p.id);
  if (!e) return no('You have no entry yet.', 404);
  const gate = await mayBuild(p, e.city as string);   // an edit like any other: on the list and in the room
  if (!gate.ok) return no(gate.error, gate.status, { field: gate.field });
  const r = await refreshPicture(e.id as string);
  return r.ok ? ok(r) : no(r.error, 422);
}
