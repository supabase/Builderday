/* capture.ts: after an entry is submitted, its demo page is read in a sandbox with a real browser (Vercel Sandbox,
   started from a ready snapshot with Chromium and ffmpeg in it, CAPTURE_SNAPSHOT): a screenshot, a clip of the page
   scrolled from top to bottom, its icon, and which Supabase products it called. The results go to our buckets and the
   entry's row; the pages pick them up at the next snapshot. The submit never waits for it (it runs after the answer)
   and never fails because of it: capture says queued, running, done or failed.
   The base snapshot is made by tools/capture-base.mjs. Without CAPTURE_SNAPSHOT nothing runs. */
import { Sandbox } from '@vercel/sandbox';
import { admin } from './supabase';
import { forget } from './snapshot';
import { PAGE_SCRIPT } from './capture-page';

/* the products, by the path the page called */
export const PRODUCTS = ['database', 'auth', 'realtime', 'storage', 'functions'] as const;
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

/* read one entry's demo page; safe to call again (a later run replaces the earlier results) */
export async function captureEntry(entryId: string): Promise<{ ok: boolean; why?: string }> {
  const snap = process.env.CAPTURE_SNAPSHOT; if (!snap) return { ok: false, why: 'off' };
  const db = admin();
  const { data: e } = await db.from('entries').select('id, city, url, repo, picture_from').eq('id', entryId).maybeSingle();
  if (!e) return { ok: false, why: 'gone' };
  const demo = e.url && e.url !== e.repo ? (e.url as string) : null;
  if (!demo) { await db.from('entries').update({ capture: null }).eq('id', e.id); return { ok: false, why: 'no demo' }; }
  await db.from('entries').update({ capture: 'running' }).eq('id', e.id);
  let sb: Sandbox | null = null;
  try {
    sb = await Sandbox.create({ source: { type: 'snapshot', snapshotId: snap }, timeout: 2 * 60 * 1000, resources: { vcpus: 2 } });
    await sb.writeFiles([{ path: 'page.mjs', content: Buffer.from(PAGE_SCRIPT) }]);
    const r = await sb.runCommand({ cmd: 'node', args: ['page.mjs', demo], env: ENV });
    if (r.exitCode) throw new Error('page ' + r.exitCode + ' ' + (await r.stderr()).slice(-400));
    const metaBuf = await sb.readFileToBuffer({ path: 'out/meta.json' });
    const meta = metaBuf ? (JSON.parse(metaBuf.toString('utf8')) as { frames?: number; supabase?: string[]; status?: number; key?: string; ref?: string }) : {};
    if (meta.frames) {
      const f = await sb.runCommand({ cmd: 'ffmpeg', args: ['-y', '-loglevel', 'error', '-framerate', '30', '-i', 'out/f/%04d.jpg', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', 'out/clip.mp4'] });
      if (f.exitCode) meta.frames = 0;
    }
    const [shot, icon, clip] = await Promise.all([sb.readFileToBuffer({ path: 'out/shot.jpg' }), sb.readFileToBuffer({ path: 'out/icon.png' }), meta.frames ? sb.readFileToBuffer({ path: 'out/clip.mp4' }) : Promise.resolve(null)]);
    const stamp = Date.now().toString(36), base = e.city + '/' + e.id + '-' + stamp;
    const [shotUrl, iconUrl, clipUrl] = await Promise.all([
      shot ? put('pictures', base + '-shot.jpg', shot, 'image/jpeg') : null,
      icon ? put('pictures', base + '-icon.png', icon, 'image/png') : null,
      clip ? put('clips', base + '.mp4', clip, 'video/mp4') : null,
    ]);
    const products = [...new Set((meta.supabase ?? []).map((k) => PRODUCT_OF[k]).filter(Boolean))].sort((a, b) => PRODUCTS.indexOf(a) - PRODUCTS.indexOf(b));
    /* the screenshot is the picture unless the person uploaded their own */
    const row: Record<string, unknown> = { favicon: iconUrl, clip: clipUrl, products, capture: 'done', captured_at: new Date().toISOString() };
    if (shotUrl && e.picture_from !== 'upload') { row.picture = shotUrl; row.picture_from = 'shot'; }
    await db.from('entries').update(row).eq('id', e.id);
    /* the project the page talks to, and when its key was issued (a note for the hosts) */
    const page = keyFacts(meta.key, meta.ref);
    if (page) {
      const { data: ck } = await db.from('entry_checks').select('page').eq('entry', e.id).maybeSingle();
      await db.from('entry_checks').upsert({ entry: e.id, page: { ...((ck?.page as object) || {}), ...page } }, { onConflict: 'entry' });
    }
    forget(e.city as string);
    return { ok: true };
  } catch (err) {
    await db.from('entries').update({ capture: 'failed' }).eq('id', e.id);
    console.error('capture', entryId, String(err).slice(0, 300));
    return { ok: false, why: 'failed' };
  } finally { await sb?.stop().catch(() => {}); }
}
