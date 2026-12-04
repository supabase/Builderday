/* The page reader that runs inside a sandbox (Node with Playwright's Chromium). One function, read(browser, url, dir),
   writes into dir: shot.jpg (the first screen, 1280 by 800), f/0000.jpg... (the page moved top to bottom, a frame a
   step, eased, joined into a clip by ffmpeg afterwards), icon.png (the page's icon drawn at 64 px), and returns the
   facts (title, description, status, the Supabase paths the page called while it loaded and scrolled, its key).
   Two programs use it, kept as text so they ship with the app:
   - PAGE_SCRIPT (node page.mjs <url>): one page in a sandbox started for it, results in out/;
   - WORKER_SCRIPT (node worker.mjs): a reader that stays up and asks the site for pages to read, a few at once on one
     browser, sends the files straight to storage by signed links and tells the site what it found. It holds no
     database key: only the secret that lets it ask for work and hand it back. */
const READ = String.raw`
const W = 1280, H = 800;
async function read(browser, url, dir) {
  await mkdir(dir + '/f', { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  try {
    const page = await ctx.newPage();
    const t0 = Date.now(), hits = new Set();
    const seen = (raw) => { try { const u = new URL(raw); if (!/supabase\.(co|in|com)$/.test(u.hostname) && !/\/(rest|auth|realtime|storage|functions|graphql)\/v1\b/.test(u.pathname)) return; if (u.hostname.endsWith('.functions.supabase.co')) return hits.add('functions'); const m = u.pathname.match(/^\/(rest|auth|realtime|storage|functions|graphql)\/v1\b/); if (m) hits.add(m[1]); } catch {} };
    /* the project's key as the page sends it (the anon key is a JWT with the project ref and when it was issued) */
    let key = '', ref = '';
    page.on('request', (r) => { seen(r.url()); if (!key) { try { const h = new URL(r.url()).hostname; if (/\.supabase\.(co|in)$/.test(h)) { key = r.headers()['apikey'] || ''; ref = h.split('.')[0]; } } catch {} } });
    page.on('websocket', (w) => seen(w.url()));
    const resp = await page.goto(url, { waitUntil: 'load', timeout: 20000 }).catch(() => null);
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(800);
    const meta = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)?.getAttribute('content') || '';
      const icons = [...document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"],link[rel="apple-touch-icon-precomposed"]')].map((l) => ({ href: l.href, rel: l.rel, sizes: l.getAttribute('sizes') || '', type: l.type || '' }));
      return { title: document.title, description: q('meta[name="description"]') || q('meta[property="og:description"]'), icons, final: location.href };
    });
    await page.screenshot({ path: dir + '/shot.jpg', type: 'jpeg', quality: 82 });
    /* the icon: the best the page names (an SVG, then the largest PNG or touch icon, then the rest), else /favicon.ico;
       drawn here at 64 px and saved as a PNG, so what we keep is always a small picture */
    const size = (i) => (i.sizes === 'any' || /svg/.test(i.type) || /\.svg(\?|$)/.test(i.href) ? 1e4 : Math.max(0, ...i.sizes.split(/\s+/).map((x) => parseInt(x, 10) || 0)) || (/apple/.test(i.rel) ? 180 : 16));
    const tries = [...meta.icons].sort((a, b) => size(b) - size(a)).map((i) => i.href);
    try { tries.push(new URL('/favicon.ico', meta.final || url).href); } catch {}
    let icon = '';
    for (const src of tries.slice(0, 4)) {
      const ip = await ctx.newPage();
      try {
        await ip.setViewportSize({ width: 64, height: 64 });
        await ip.setContent('<html><body style="margin:0;background:transparent"><img id="i" style="width:64px;height:64px;object-fit:contain;display:block"></body></html>');
        const okIcon = await ip.evaluate((src) => new Promise((res) => { const i = document.getElementById('i'); i.onload = () => res(i.naturalWidth > 0); i.onerror = () => res(false); i.src = src; setTimeout(() => res(false), 4000); }), src);
        if (okIcon) { await ip.locator('#i').screenshot({ path: dir + '/icon.png', omitBackground: true }); icon = src; }
      } catch {} finally { await ip.close(); }
      if (icon) break;
    }
    /* the scroll, frame by frame: the page is moved to each frame's place (eased in and out), then shot; the frames are
       joined at 30 a second, so every clip runs top to bottom with nothing to time. The document scrolls, or the inner
       box that scrolls the most. */
    const plan = await page.evaluate(() => {
      const doc = document.scrollingElement || document.documentElement;
      let dist = doc.scrollHeight - innerHeight, box = null;
      if (dist < 40) { let best = 0; for (const e of document.querySelectorAll('*')) { const s = getComputedStyle(e); if (!/(auto|scroll)/.test(s.overflowY)) continue; const d = e.scrollHeight - e.clientHeight; if (d > best) { best = d; box = e; } } if (box) { box.setAttribute('data-cap-box', ''); dist = best; } }
      return { dist: Math.max(0, Math.min(dist, 12000)), box: !!box };
    });
    const cdp = await ctx.newCDPSession(page);
    const n = plan.dist < 40 ? 0 : Math.round(Math.min(240, Math.max(75, plan.dist / 22)));
    const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    const HOLD = 12;
    for (let i = 0; i < (n ? n + HOLD * 2 : 0); i++) {
      const p = Math.min(1, Math.max(0, (i - HOLD) / Math.max(1, n - 1))), y = Math.round(plan.dist * ease(p));
      await page.evaluate(({ y, box }) => { const el = box ? document.querySelector('[data-cap-box]') : (document.scrollingElement || document.documentElement); el.scrollTop = y; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, { y, box: plan.box });
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
      await writeFile(dir + '/f/' + String(i).padStart(4, '0') + '.jpg', Buffer.from(data, 'base64'));
    }
    const out = { title: meta.title, description: meta.description, final: meta.final, status: resp?.status() ?? 0, frames: n ? n + HOLD * 2 : 0, dist: plan.dist, supabase: [...hits], key, ref, icon, ms: Date.now() - t0 };
    await writeFile(dir + '/meta.json', JSON.stringify(out));
    return out;
  } finally { await ctx.close().catch(() => {}); }
}
`;

export const PAGE_SCRIPT = String.raw`import { chromium } from 'playwright';
import { writeFile, mkdir } from 'node:fs/promises';
${READ}
const browser = await chromium.launch();
try { const m = await read(browser, process.argv[2], 'out'); console.log(JSON.stringify({ frames: m.frames, ms: m.ms })); }
finally { await browser.close(); }
`;

/* the reader that stays up. Env: SITE (the site's address with its base path), SECRET, WORKER (its id), SLOTS (pages
   at once), BYPASS (Vercel's protection bypass for a protected preview, when set). It stops when the site says so, or
   when the sandbox ends. */
export const WORKER_SCRIPT = String.raw`import { chromium } from 'playwright';
import { writeFile, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
${READ}
const SITE = process.env.SITE, SECRET = process.env.SECRET, ID = process.env.WORKER, SLOTS = Number(process.env.SLOTS) || 2, BYPASS = process.env.BYPASS || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const api = async (path, body) => {
  const r = await fetch(SITE + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + SECRET, ...(BYPASS ? { 'x-vercel-protection-bypass': BYPASS } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
};
let browser = null;
const ensure = async () => { if (!browser || !browser.isConnected()) { browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); log('browser up'); } return browser; };
const ffmpeg = (dir) => new Promise((res) => {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', dir + '/f/%04d.jpg', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', dir + '/clip.mp4']);
  p.on('close', (code) => res(code === 0)); p.on('error', () => res(false));
});
const has = async (f) => { try { return (await stat(f)).size > 0; } catch { return false; } };
const put = async (to, file, type) => {
  if (!to || !(await has(file))) return false;
  const r = await fetch(to.url, { method: 'PUT', headers: { 'content-type': type, 'cache-control': 'max-age=31536000', 'x-upsert': 'true', ...(to.apikey ? { apikey: to.apikey } : {}) }, body: await readFile(file), signal: AbortSignal.timeout(30000) });
  return r.ok;
};
async function one(job) {
  const dir = '/tmp/j-' + job.id, t0 = Date.now();
  try {
    const b = await ensure();
    const meta = await Promise.race([read(b, job.url, dir), sleep(70000).then(() => { throw new Error('timed out reading the page'); })]);
    const clip = meta.frames ? await ffmpeg(dir) : false;
    const [shot, icon, clipUp] = await Promise.all([put(job.up.shot, dir + '/shot.jpg', 'image/jpeg'), put(job.up.icon, dir + '/icon.png', 'image/png'), clip ? put(job.up.clip, dir + '/clip.mp4', 'video/mp4') : false]);
    await api('/api/capture/done', { worker: ID, id: job.id, ok: true, meta: { ...meta, shot, iconUp: icon, clip: clipUp, paths: job.paths } });
    log('done', job.id, Date.now() - t0, 'ms');
  } catch (e) {
    log('failed', job.id, String(e).slice(0, 200));
    await api('/api/capture/done', { worker: ID, id: job.id, ok: false, error: String(e).slice(0, 300) }).catch(() => {});
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
let busy = 0, quiet = 0;
await ensure();
for (;;) {
  const free = SLOTS - busy;
  if (free <= 0) { await sleep(200); continue; }
  let r;
  try { r = await api('/api/capture/claim', { worker: ID, n: free }); }
  catch (e) { log('claim', String(e).slice(0, 120)); await sleep(2000); continue; }
  if (r.stop) { log('told to stop'); break; }
  for (const job of r.jobs || []) { busy++; one(job).finally(() => { busy--; }); }
  if (!(r.jobs || []).length) { quiet = Math.min(quiet + 1, 6); await sleep(300 * quiet); } else quiet = 0;
}
while (busy) await sleep(500);
await browser?.close().catch(() => {});
`;
