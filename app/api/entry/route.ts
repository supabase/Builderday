/* POST /api/entry (multipart: demo, repo, name, pitch, by, keep, page; video still taken): submit your entry, once.
   A picture sent with it is not read: the picture always comes from the page (the screenshot, or its share image). name and pitch come from the page when empty, and always with page=1 (read the page again).
   DELETE /api/entry: delete it, until building closes. The same submit as the editor's tool (lib/server/entries.ts). */
import { crossSite, no, offline, ok } from '@/lib/server/http';
import { authUser, authUserFast } from '@/lib/server/supabase';
import { personByAuth } from '@/lib/server/people';
import { deleteEntry, submitEntry } from '@/lib/server/entries';

async function who() {
  const u = await authUser();
  return u ? await personByAuth(u.id) : null;
}

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  if (crossSite(req)) return no('Not allowed.', 403);
  const t0 = performance.now();
  /* the sign-in token is checked here, not with the Auth server; the person, the allowance and the rest are one call
     to the database inside the submit */
  const u = await authUserFast(); if (!u) return no('Sign in to submit.', 401);
  const t1 = performance.now();
  let f: FormData; try { f = await req.formData(); } catch { return no('Send the entry as a form.'); }
  const s = (k: string) => { const v = f.get(k); return typeof v === 'string' ? v : ''; };
  const t2 = performance.now();
  const r = await submitEntry({ auth: u.id }, { name: s('name'), pitch: s('pitch'), repo: s('repo'), demo: s('demo'), video: s('video'), by: s('by') }, { via: 'web', keepPicture: s('keep') === '1', fromPage: s('page') === '1', rate: [25, 600] });
  /* where the time went, for the browser's network panel */
  const timing = { 'server-timing': 'who;dur=' + Math.round(t1 - t0) + ', form;dur=' + Math.round(t2 - t1) + ', submit;dur=' + Math.round(performance.now() - t2) };
  return r.ok ? ok({ entry: r.entry, submission: r.submission }, { headers: timing }) : no(r.error, r.status || 400, { field: r.field });
}

export async function DELETE() {
  const off = offline(); if (off) return off;
  const p = await who(); if (!p) return no('Sign in first.', 401);
  const r = await deleteEntry(p);
  return r.ok ? ok({ deleted: true }) : no(r.error, r.status || 400, r.field ? { field: r.field } : undefined);
}

/* the checks and the page capture run after the answer, inside this function: give them room */
export const maxDuration = 300;
