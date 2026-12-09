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
    await page.waitForLoadState('networkidle', { timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(250);
    const meta = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)?.getAttribute('content') || '';
      const icons = [...document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"],link[rel="apple-touch-icon-precomposed"]')].map((l) => ({ href: l.href, rel: l.rel, sizes: l.getAttribute('sizes') || '', type: l.type || '' }));
      return { title: document.title, description: q('meta[name="description"]') || q('meta[property="og:description"]'), icons, final: location.href };
    });
    await page.screenshot({ path: dir + '/shot.jpg', type: 'jpeg', quality: 82 });
    /* the icon, beside the clip: the best the page names (an SVG, then the largest PNG or touch icon, then the rest),
       else /favicon.ico; drawn here at 64 px and saved as a PNG, so what we keep is always a small picture */
    const size = (i) => (i.sizes === 'any' || /svg/.test(i.type) || /\.svg(\?|$)/.test(i.href) ? 1e4 : Math.max(0, ...i.sizes.split(/\s+/).map((x) => parseInt(x, 10) || 0)) || (/apple/.test(i.rel) ? 180 : 16));
    const tries = [...meta.icons].sort((a, b) => size(b) - size(a)).map((i) => i.href);
    try { tries.push(new URL('/favicon.ico', meta.final || url).href); } catch {}
    const iconP = (async () => {
      for (const src of tries.slice(0, 4)) {
        const ip = await ctx.newPage();
        try {
          await ip.setViewportSize({ width: 64, height: 64 });
          await ip.setContent('<html><body style="margin:0;background:transparent"><img id="i" style="width:64px;height:64px;object-fit:contain;display:block"></body></html>');
          const okIcon = await ip.evaluate((src) => new Promise((res) => { const i = document.getElementById('i'); i.onload = () => res(i.naturalWidth > 0); i.onerror = () => res(false); i.src = src; setTimeout(() => res(false), 4000); }), src);
          if (okIcon) { await ip.locator('#i').screenshot({ path: dir + '/icon.png', omitBackground: true }); return src; }
        } catch {} finally { await ip.close().catch(() => {}); }
      }
      return '';
    })();
    /* the clip: the page as a person would look through it. It holds on the first screen, scrolls at one reading pace
       (450 px a second: a fifth of the time to speed up, a fifth to slow down, an even speed between), and holds where
       it stops. The pace never changes with the page's length (owner, 2026-12-09: a long page squeezed into the time
       left went "super speed"): a page longer than twenty seconds of scrolling (about 7,200 px) shows its top part and
       eases to a stop there; a short one takes at least three seconds. Chrome
       records what it paints (its screencast, at the page's own 1280 px); the frames are laid at 60 a second (at 30 a 450 px/s scroll stepped 15 px a frame and read as grain on text), each slot the last
       frame painted by then, so the clip runs as the page really moved. The document scrolls, or the inner box that
       scrolls the most. */
    const plan = await page.evaluate(() => {
      const doc = document.scrollingElement || document.documentElement;
      let dist = doc.scrollHeight - innerHeight, box = null;
      if (dist < 40) { let best = 0; for (const e of document.querySelectorAll('*')) { const s = getComputedStyle(e); if (!/(auto|scroll)/.test(s.overflowY)) continue; const d = e.scrollHeight - e.clientHeight; if (d > best) { best = d; box = e; } } if (box) { box.setAttribute('data-cap-box', ''); dist = best; } }
      return { dist: Math.max(0, Math.min(dist, 12000)), box: !!box };
    });
    let n = 0;
    if (plan.dist >= 40) {
      /* 450 px a second is the even speed in the middle (owner, 2026-12-09: "a bit slower lets try 450"); with a fifth of
         the time easing in and a fifth easing out the average is 360 */
      const AVG = 0.45 * 0.8, MAX = 20000, go = Math.min(plan.dist, AVG * MAX), ms = Math.round(Math.max(3000, go / AVG)), HOLD = 900, TAIL = 700;
      const cdp = await ctx.newCDPSession(page), frames = [];
      cdp.on('Page.screencastFrame', (f) => { frames.push({ ts: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
      /* the page's own size (1280 by 800), sharp: the clip plays up to about 1,100 px wide on the wall, so 960 px at
         quality 72 looked soft (owner, 2026-12-09: "now pixelated") */
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
      await page.evaluate(({ dist, ms, HOLD, TAIL, box }) => new Promise((done) => {
        const el = box ? document.querySelector('[data-cap-box]') : (document.scrollingElement || document.documentElement);
        /* a page with scroll-behavior: smooth glides after every scroll set at its own pace (about 120 px a second on
           supabase.com), falls behind and snaps to the end at the last moment: smooth scrolling is turned off while the
           clip is made, so the page is exactly where the clip puts it, every frame */
        for (const n of [document.documentElement, document.body, el]) if (n) n.style.setProperty('scroll-behavior', 'auto', 'important');
        const A = 0.2, ease = (p) => (p < A ? (0.5 * p * p) / (A * (1 - A)) : p < 1 - A ? (p - A / 2) / (1 - A) : 1 - (0.5 * (1 - p) * (1 - p)) / (A * (1 - A)));
        let s = 0;
        const step = (now) => { if (!s) s = now; const p = Math.min(1, Math.max(0, (now - s - HOLD) / ms)); el.scrollTop = Math.round(dist * ease(p)); if (now - s < HOLD + ms + TAIL) requestAnimationFrame(step); else done(); };
        requestAnimationFrame(step);
        setTimeout(done, HOLD + ms + TAIL + 3000);
      }), { dist: go, ms, HOLD, TAIL, box: plan.box });
      await cdp.send('Page.stopScreencast').catch(() => {});
      if (frames.length) {
        const slots = Math.round(((HOLD + ms + TAIL) / 1000) * 60), base = frames[0].ts;
        for (let i = 0, j = 0; i < slots; i++) {
          while (j + 1 < frames.length && frames[j + 1].ts <= base + i / 60) j++;
          await writeFile(dir + '/f/' + String(i).padStart(4, '0') + '.jpg', Buffer.from(frames[j].data, 'base64'));
        }
        n = slots;
      }
    }
    const icon = await iconP;
    const out = { title: meta.title, description: meta.description, final: meta.final, status: resp?.status() ?? 0, frames: n, dist: plan.dist, supabase: [...hits], key, ref, icon, ms: Date.now() - t0 };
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
  const r = await fetch(SITE + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + SECRET, ...(BYPASS ? { 'x-vercel-protection-bypass': BYPASS } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
};
let browser = null;
const ensure = async () => { if (!browser || !browser.isConnected()) { browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); log('browser up'); } return browser; };
const ffmpeg = (dir) => new Promise((res) => {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '60', '-i', dir + '/f/%04d.jpg', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', dir + '/clip.mp4']);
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
    const meta = await Promise.race([read(b, job.url, dir), sleep(45000).then(() => { throw new Error('timed out reading the page'); })]);
    const clip = meta.frames ? await ffmpeg(dir) : false;
    const [shot, icon, clipUp] = await Promise.all([put(job.up.shot, dir + '/shot.jpg', 'image/jpeg'), put(job.up.icon, dir + '/icon.png', 'image/png'), clip ? put(job.up.clip, dir + '/clip.mp4', 'video/mp4') : false]);
    await api('/api/capture/done', { worker: ID, id: job.id, ok: true, meta: { ...meta, shot, iconUp: icon, clip: clipUp, paths: job.paths } });
    log('done', job.id, Date.now() - t0, 'ms');
  } catch (e) {
    log('failed', job.id, String(e).slice(0, 200));
    await api('/api/capture/done', { worker: ID, id: job.id, ok: false, error: String(e).slice(0, 300) }).catch(() => {});
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
let busy = 0, quiet = 0, asked = 0, stop = false;
await ensure();
for (;;) {
  const free = SLOTS - busy;
  /* every slot busy: still say it is alive every ten seconds (an ask for no pages), so the site keeps sending work here */
  if (free <= 0) {
    if (Date.now() - asked > 10000) { asked = Date.now(); api('/api/capture/claim', { worker: ID, n: 0 }).then((r) => { if (r.stop) stop = true; for (const job of r.jobs || []) { busy++; one(job).finally(() => { busy--; }); } }, () => {}); }
    if (stop) break;
    await sleep(200); continue;
  }
  asked = Date.now();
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
