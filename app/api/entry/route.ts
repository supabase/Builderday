/* POST /api/entry (multipart: demo, repo, name, pitch, by, keep, page; video and picture still taken): submit or edit
   your entry. name and pitch come from the page when empty, and always with page=1 (read the page again).
   DELETE /api/entry: delete it, until building closes. The same submit as the editor's tool (lib/server/entries.ts). */
import { crossSite, no, offline, ok } from '@/lib/server/http';
import { limited } from '@/lib/server/limit';
import { authUser, authUserFast } from '@/lib/server/supabase';
import { personByAuth } from '@/lib/server/people';
import { deleteEntry, submitEntry, type Upload } from '@/lib/server/entries';
import { MAX_PIC, PIC_TYPES } from '@/lib/forms';

async function who() {
  const u = await authUser();
  return u ? await personByAuth(u.id) : null;
}

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  if (crossSite(req)) return no('Not allowed.', 403);
  const t0 = performance.now();
  /* the token is checked here, not with the Auth server: a thousand presses at once would queue there */
  const u = await authUserFast(); const p = u ? await personByAuth(u.id) : null;
  if (!p) return no('Sign in to submit.', 401);
  const t1 = performance.now();
  const lim = await limited(req, 'entry', { id: p.id }, { person: [25, 600] }); if (lim) return lim;
  const t2 = performance.now();
  let f: FormData; try { f = await req.formData(); } catch { return no('Send the entry as a form.'); }
  const s = (k: string) => { const v = f.get(k); return typeof v === 'string' ? v : ''; };
  let upload: Upload | null = null;
  const file = f.get('picture');
  if (file && typeof file !== 'string' && file.size) {
    if (PIC_TYPES.indexOf(file.type) < 0) return no('Use a JPEG, PNG or WebP picture.', 400, { field: 'picture' });
    if (file.size > MAX_PIC) return no('That picture is over 4 MB. Choose a smaller one.', 400, { field: 'picture' });
    upload = { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type };
  }
  const r = await submitEntry(p, { name: s('name'), pitch: s('pitch'), repo: s('repo'), demo: s('demo'), video: s('video'), by: s('by') }, { via: 'web', upload, keepPicture: s('keep') === '1', fromPage: s('page') === '1' });
  /* where the time went, for the browser's network panel */
  const timing = { 'server-timing': 'who;dur=' + Math.round(t1 - t0) + ', limit;dur=' + Math.round(t2 - t1) + ', submit;dur=' + Math.round(performance.now() - t2) };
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
