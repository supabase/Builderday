/* POST /api/desk/upload (form: city, kind = picture | logo, file): a file for the stage, by a host of the place (a
   picture for a slide) or an admin of its event (a partner's logo). Answers the file's public address; the desk then
   saves that address on the slide or the place as before. */
import { crossSite, no, offline, ok } from '@/lib/server/http';
import { allowed, deskUser } from '@/lib/server/roles';
import { storeStageFile } from '@/lib/server/uploads';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  if (crossSite(req)) return no('Upload from the desk itself.', 403);
  const d = await deskUser();
  if ('error' in d) return no(d.error, d.status);
  let f: FormData; try { f = await req.formData(); } catch { return no('Send the file as a form.'); }
  const city = String(f.get('city') || ''), kind = f.get('kind') === 'logo' ? 'logo' : 'picture', file = f.get('file');
  if (!city || !d.eventOf(city)) return no('That place was not found.', 404);
  if (!(file instanceof File) || !file.size) return no('Choose a file.');
  const ok_ = kind === 'logo' ? allowed(d, 'admin', d.eventOf(city), city) : allowed(d, 'host', d.eventOf(city), city);
  if (!ok_) return no(kind === 'logo' ? 'Only an admin of this event can do that.' : 'Only a host for this place can do that.', 403);
  const r = await storeStageFile(city, kind, file);
  return 'error' in r ? no(r.error) : ok(r);
}
