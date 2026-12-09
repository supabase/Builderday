/* capture.ts: after an entry is submitted, its demo page is read in a sandbox with a real browser (Vercel Sandbox,
   started from a ready snapshot with Chromium and ffmpeg in it, CAPTURE_SNAPSHOT): a screenshot, a clip of the page
   scrolled from top to bottom, its icon, and which Supabase products it called. The results go to our buckets and the
   entry's row; the pages pick them up at the next snapshot. The submit never waits for it (it runs after the answer)
   and never fails because of it: capture says queued, running, done or failed.
   The base snapshot is made by tools/capture-base.mjs. Without CAPTURE_SNAPSHOT nothing runs. */
import { Sandbox } from '@vercel/sandbox';
import { admin } from './supabase';
import { forget } from './snapshot';
import { PAGE_SCRIPT, WORKER_SCRIPT } from './capture-page';

/* the products, by the path the page called */
const PRODUCTS = ['database', 'auth', 'realtime', 'storage', 'functions'] as const;
export type Product = (typeof PRODUCTS)[number];
const PRODUCT_OF: Record<string, Product> = { rest: 'database', graphql: 'database', auth: 'auth', realtime: 'realtime', storage: 'storage', functions: 'functions' };

export const captureOn = () => !!process.env.CAPTURE_SNAPSHOT;
const ENV = { PLAYWRIGHT_BROWSERS_PATH: '/opt/pw' };

async function put(bucket: 'pictures' | 'clips', path: string, body: Buffer, type: string): Promise<string | null> {
  const db = admin(), { error } = await db.storage.from(bucket).upload(path, body, { contentType: type, upsert: true, cacheControl: '31536000' });
  return error ? null : db.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/* the anon key is a JWT: its ref and iat (issued at) say which project and from when; a publishable key says neither */
export function keyFacts(key?: string, ref?: string): { ref?: string; keyIat?: number } | null {
  const out: { ref?: string; keyIat?: number } = {};
  if (ref && /^[a-z0-9]{8,40}$/.test(ref)) out.ref = ref;
  const parts = (key || '').split('.');
  if (parts.length === 3) {
    try {
      const p = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as { ref?: string; iat?: number };
      if (typeof p.iat === 'number') out.keyIat = p.iat;
      if (!out.ref && typeof p.ref === 'string') out.ref = p.ref;
    } catch {}
  }
  return out.ref || out.keyIat ? out : null;
}

/* Vercel starts sandboxes at a rate that ramps up (an idle team gets a few hundred vCPUs in the first minute, then 500
   more each minute): a room submitting at once is told to wait (429), not refused. So a start is tried again, further
   apart each time with some spread, until `until`; past it the entry stays queued and the sweep reads it later. */
class Busy extends Error {}
const busy = (err: unknown) => /\b429\b|allocation limit|rate limit|too many/i.test(String(err));
async function startSandbox(snap: string, until: number): Promise<Sandbox> {
  for (let k = 0; ; k++) {
    try { return await Sandbox.create({ source: { type: 'snapshot', snapshotId: snap }, timeout: 2 * 60 * 1000, resources: { vcpus: 2 } }); }
    catch (err) {
      if (!busy(err)) throw err;
      const pause = Math.min(10_000, 1000 * 2 ** Math.min(k, 4)) * (0.5 + Math.random());
      if (Date.now() + pause > until) throw new Busy(String(err));
      await new Promise((r) => setTimeout(r, pause));
    }
  }
}

/* what one reading of a page gives: the files in storage and the facts */
export type CapOut = { shot: string | null; icon: string | null; clip: string | null; clipMs: number | null; products: Product[]; page: { ref?: string; keyIat?: number } | null; status: number };
export type PageMeta = { frames?: number; supabase?: string[]; status?: number; key?: string; ref?: string };
export const productsOf = (hits: string[] | undefined): Product[] => [...new Set((hits ?? []).map((k) => PRODUCT_OF[k]).filter(Boolean))].sort((a, b) => PRODUCTS.indexOf(a) - PRODUCTS.indexOf(b));
/* where the files of one reading go: under the place, named by what was read (an entry or a submission) and when */
export const capPaths = (city: string, key: string) => { const base = city + '/' + key + '-' + Date.now().toString(36); return { shot: base + '-shot.jpg', icon: base + '-icon.png', clip: base + '.mp4' }; };
/* a clip's length in ms: its frames are laid at 60 a second */
export const clipLength = (frames?: number) => (frames && frames > 0 ? Math.round((frames * 1000) / 60) : null);
export const publicUrl = (bucket: 'pictures' | 'clips', path: string) => admin().storage.from(bucket).getPublicUrl(path).data.publicUrl;

/* read one page in a sandbox started for it (when no page readers are up, and for a host's Check again). Throws Busy
   when Vercel would not start a sandbox before `until` */
export async function readOnce(url: string, city: string, key: string, until: number): Promise<CapOut> {
  const snap = process.env.CAPTURE_SNAPSHOT; if (!snap) throw new Error('capture off');
  let sb: Sandbox | null = null;
  try {
    sb = await startSandbox(snap, until);
    await sb.writeFiles([{ path: 'page.mjs', content: Buffer.from(PAGE_SCRIPT) }]);
    const r = await sb.runCommand({ cmd: 'node', args: ['page.mjs', url], env: ENV });
    if (r.exitCode) throw new Error('page ' + r.exitCode + ' ' + (await r.stderr()).slice(-400));
    const metaBuf = await sb.readFileToBuffer({ path: 'out/meta.json' });
    const meta: PageMeta = metaBuf ? JSON.parse(metaBuf.toString('utf8')) : {};
    if (meta.frames) {
      const f = await sb.runCommand({ cmd: 'ffmpeg', args: ['-y', '-loglevel', 'error', '-framerate', '60', '-i', 'out/f/%04d.jpg', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', 'out/clip.mp4'] });
      if (f.exitCode) meta.frames = 0;
    }
    const [shot, icon, clip] = await Promise.all([sb.readFileToBuffer({ path: 'out/shot.jpg' }), sb.readFileToBuffer({ path: 'out/icon.png' }), meta.frames ? sb.readFileToBuffer({ path: 'out/clip.mp4' }) : Promise.resolve(null)]);
    const to = capPaths(city, key);
    const [shotUrl, iconUrl, clipUrl] = await Promise.all([
      shot ? put('pictures', to.shot, shot, 'image/jpeg') : null,
      icon ? put('pictures', to.icon, icon, 'image/png') : null,
      clip ? put('clips', to.clip, clip, 'video/mp4') : null,
    ]);
    return { shot: shotUrl, icon: iconUrl, clip: clipUrl, clipMs: clipUrl ? clipLength(meta.frames) : null, products: productsOf(meta.supabase), page: keyFacts(meta.key, meta.ref), status: meta.status || 0 };
  } finally { await sb?.stop().catch(() => {}); }
}
export { Busy };

/* read one entry's demo page into the entry itself (a host's Check again, the sweep); safe to call again. `wait`: how
   long a sandbox may take to start when Vercel says busy */
export async function captureEntry(entryId: string, o: { wait?: number } = {}): Promise<{ ok: boolean; why?: string }> {
  if (!captureOn()) return { ok: false, why: 'off' };
  const db = admin();
  const { data: e } = await db.from('entries').select('id, city, url, repo, picture_from').eq('id', entryId).maybeSingle();
  if (!e) return { ok: false, why: 'gone' };
  const demo = e.url && e.url !== e.repo ? (e.url as string) : null;
  if (!demo) { await db.from('entries').update({ capture: null }).eq('id', e.id); return { ok: false, why: 'no demo' }; }
  await db.from('entries').update({ capture: 'running' }).eq('id', e.id);
  try {
    const out = await readOnce(demo, e.city as string, e.id as string, Date.now() + (o.wait ?? 60_000));
    /* the screenshot is the picture unless the person uploaded their own */
    const row: Record<string, unknown> = { favicon: out.icon, clip: out.clip, clip_ms: out.clipMs, products: out.products, capture: 'done', captured_at: new Date().toISOString() };
    if (out.shot && e.picture_from !== 'upload') { row.picture = out.shot; row.picture_from = 'shot'; }
    await db.from('entries').update(row).eq('id', e.id);
    if (out.page) await mergePage(e.id as string, out.page);
    forget(e.city as string);
    return { ok: true };
  } catch (err) {
    /* Vercel still busy: queued again, so the sweep reads the page later; anything else is the page's own failure */
    if (err instanceof Busy) { await db.from('entries').update({ capture: 'queued' }).eq('id', e.id); return { ok: false, why: 'busy' }; }
    await db.from('entries').update({ capture: 'failed' }).eq('id', e.id);
    console.error('capture', entryId, String(err).slice(0, 300));
    return { ok: false, why: 'failed' };
  }
}

/* the project the page talks to, and when its key was issued (a note for the hosts), kept with the entry's checks */
export async function mergePage(entry: string, page: { ref?: string; keyIat?: number }) {
  const db = admin();
  const { data: ck } = await db.from('entry_checks').select('page').eq('entry', entry).maybeSingle();
  await db.from('entry_checks').upsert({ entry, page: { ...((ck?.page as object) || {}), ...page } }, { onConflict: 'entry' });
}

/* ---- the page readers that stay up ----
   Each is a sandbox running WORKER_SCRIPT, started here and listed in capture_workers. A reader asks /api/capture/claim
   for work every moment it has a free slot (which also says it is alive), and hands each page back to
   /api/capture/done. A submit waits for a reader only while one has been heard from in the last 30 seconds; otherwise
   it reads its page in a sandbox of its own, as before. */
export const workerSecret = () => process.env.CAPTURE_WORKER_SECRET || '';
/* the same, kept for ten seconds on this server: the press asks it every time and a room presses at once */
let up: { at: number; n: Promise<number> } | null = null;
export function readersUp(): Promise<number> {
  if (!up || Date.now() - up.at > 10_000) up = { at: Date.now(), n: workersAlive().catch(() => 0) };
  return up.n;
}
export async function workersAlive(): Promise<number> {
  const { count } = await admin().from('capture_workers').select('id', { count: 'exact', head: true }).is('stopped_at', null).gt('seen_at', new Date(Date.now() - 30_000).toISOString()).gt('until', new Date().toISOString());
  return count || 0;
}

/* start n readers (each with `slots` pages at once) for `minutes`; site: this site's address with its base path, as the
   readers reach it */
export async function startWorkers(n: number, o: { minutes: number; slots: number; vcpus: number; site: string }): Promise<{ started: string[]; failed: number }> {
  const snap = process.env.CAPTURE_SNAPSHOT, secret = workerSecret();
  if (!snap || !secret) throw new Error('CAPTURE_SNAPSHOT and CAPTURE_WORKER_SECRET are needed');
  const db = admin(), until = Date.now() + o.minutes * 60_000;
  const one = async (): Promise<string | null> => {
    let sb: Sandbox | null = null;
    try {
      /* Vercel hands out vCPUs at a rate that grows minute by minute: a refusal (429) waits and asks again */
      for (let tryN = 0; ; tryN++) {
        try { sb = await Sandbox.create({ source: { type: 'snapshot', snapshotId: snap }, timeout: o.minutes * 60_000, resources: { vcpus: o.vcpus } }); break; }
        catch (err) { if (tryN >= 10 || !/429/.test(String(err))) throw err; await new Promise((r) => setTimeout(r, 6000 + Math.random() * 6000)); }
      }
      await db.from('capture_workers').insert({ id: sb.name, slots: o.slots, until: new Date(until).toISOString() });
      await sb.writeFiles([{ path: 'worker.mjs', content: Buffer.from(WORKER_SCRIPT) }]);
      await sb.runCommand({ cmd: 'node', args: ['worker.mjs'], env: { ...ENV, SITE: o.site, SECRET: secret, WORKER: sb.name, SLOTS: String(o.slots), BYPASS: process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '' }, detached: true });
      return sb.name;
    } catch (err) {
      console.error('worker start', String(err).slice(0, 300));
      await sb?.stop().catch(() => {});
      return null;
    }
  };
  const ids: (string | null)[] = [];
  for (let k = 0; k < n; k += 25) ids.push(...(await Promise.all(Array.from({ length: Math.min(25, n - k) }, one))));
  const started = ids.filter((x): x is string => !!x);
  return { started, failed: n - started.length };
}

/* stop every reader: told at its next ask, and its sandbox stopped */
export async function stopWorkers(): Promise<number> {
  const db = admin();
  const { data } = await db.from('capture_workers').update({ stopped_at: new Date().toISOString() }).is('stopped_at', null).select('id');
  await Promise.all((data || []).map(async (w) => { try { const sb = await Sandbox.get({ name: w.id as string }); await sb.stop(); } catch { /* already gone */ } }));
  return (data || []).length;
}
