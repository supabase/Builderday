/* The page readers' side of the site (lib/server/capture-page.ts WORKER_SCRIPT): who may ask, what a job carries, and
   what comes back. A reader proves itself with CAPTURE_WORKER_SECRET and its own id, which must be a reader this site
   started and has not stopped. A job carries the page's address and signed links to put its three files in storage,
   nothing else. */
import { timingSafeEqual } from 'node:crypto';
import { admin } from './supabase';
import { workerSecret, capPaths, publicUrl, productsOf, keyFacts, clipLength, type CapOut } from './capture';

export function readerAllowed(req: Request): boolean {
  const s = workerSecret(); if (!s) return false;
  const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + s);
  return got.length === want.length && timingSafeEqual(got, want);
}

/* the reader is one of ours, and not told to stop */
export async function readerLive(id: string): Promise<boolean> {
  const { data } = await admin().from('capture_workers').select('stopped_at, until').eq('id', id).maybeSingle();
  return !!data && !data.stopped_at && new Date(data.until as string).getTime() > Date.now();
}

type Up = { url: string; apikey: string };
export type Job = { id: string; url: string; paths: { shot: string; icon: string; clip: string }; up: { shot: Up | null; icon: Up | null; clip: Up | null } };

export async function claim(worker: string, n: number): Promise<Job[]> {
  const db = admin();
  const { data, error } = await db.rpc('claim_captures', { w: worker, n: Math.max(0, Math.min(8, n)), lease_s: 150 });
  if (error) { console.error('claim', error.message); return []; }
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const sign = async (bucket: 'pictures' | 'clips', path: string): Promise<Up | null> => {
    const r = await db.storage.from(bucket).createSignedUploadUrl(path, { upsert: true });
    return r.data ? { url: r.data.signedUrl, apikey } : null;
  };
  return Promise.all(((data || []) as { id: string; url: string; city: string }[]).map(async (j) => {
    const paths = capPaths(j.city, 'sub-' + j.id);
    const [shot, icon, clip] = await Promise.all([sign('pictures', paths.shot), sign('pictures', paths.icon), sign('clips', paths.clip)]);
    return { id: j.id, url: j.url, paths, up: { shot, icon, clip } };
  }));
}

type Meta = { frames?: number; shot?: boolean; iconUp?: boolean; clip?: boolean; supabase?: string[]; key?: string; ref?: string; status?: number; paths?: { shot?: string; icon?: string; clip?: string } };
/* what a reader sent back, as a reading; the file paths must be the ones its job named */
export async function outOf(id: string, meta: Meta): Promise<CapOut> {
  const { data: s } = await admin().from('submissions').select('city').eq('id', id).maybeSingle();
  const pre = (s?.city as string) + '/sub-' + id + '-';
  const okPath = (p?: string) => (p && p.startsWith(pre) && !p.includes('..') ? p : null);
  const shot = meta.shot ? okPath(meta.paths?.shot) : null, icon = meta.iconUp ? okPath(meta.paths?.icon) : null, clip = meta.clip ? okPath(meta.paths?.clip) : null;
  return { shot: shot && publicUrl('pictures', shot), icon: icon && publicUrl('pictures', icon), clip: clip && publicUrl('clips', clip), clipMs: clip ? clipLength(Number(meta.frames)) : null, products: productsOf(meta.supabase), page: keyFacts(meta.key, meta.ref), status: Number(meta.status) || 0 };
}
