/* The page reader that runs inside the sandbox (Node with Playwright's Chromium): node page.mjs <url>. It writes into
   out/: shot.jpg (the first screen, 1280 by 800), f/0000.jpg... (the page moved top to bottom, a frame a step, eased,
   joined into a clip by ffmpeg afterwards), icon.png (the page's icon drawn at 64 px), meta.json (title, description,
   status, the Supabase paths the page called while it loaded and scrolled). Kept as text so it ships with the app. */
export const PAGE_SCRIPT = String.raw`import { chromium } from 'playwright';
import { writeFile, mkdir } from 'node:fs/promises';
const url = process.argv[2], W = 1280, H = 800, MAX = 9000;
await mkdir('out', { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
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
  return { title: document.title, description: q('meta[name="description"]') || q('meta[property="og:description"]'), icons, manifest: document.querySelector('link[rel="manifest"]')?.href || '', final: location.href };
});
await page.screenshot({ path: 'out/shot.jpg', type: 'jpeg', quality: 82 });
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
    if (okIcon) { await ip.locator('#i').screenshot({ path: 'out/icon.png', omitBackground: true }); icon = src; }
  } catch {} finally { await ip.close(); }
  if (icon) break;
}
/* the scroll, frame by frame: the page is moved to each frame's place (eased in and out), then shot; the frames are joined
   at 30 a second, so every clip runs top to bottom with nothing to time. The document scrolls, or the inner box that
   scrolls the most. */
await mkdir('out/f', { recursive: true });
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
for (let i = 0; i < n + HOLD * 2; i++) {
  const p = Math.min(1, Math.max(0, (i - HOLD) / Math.max(1, n - 1))), y = Math.round(plan.dist * ease(p));
  await page.evaluate(({ y, box }) => { const el = box ? document.querySelector('[data-cap-box]') : (document.scrollingElement || document.documentElement); el.scrollTop = y; return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, { y, box: plan.box });
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
  await writeFile('out/f/' + String(i).padStart(4, '0') + '.jpg', Buffer.from(data, 'base64'));
}
await browser.close();
await writeFile('out/meta.json', JSON.stringify({ ...meta, status: resp?.status() ?? 0, frames: n ? n + HOLD * 2 : 0, dist: plan.dist, supabase: [...hits], key, ref, icon, ms: Date.now() - t0 }));
console.log(JSON.stringify({ frames: n ? n + HOLD * 2 : 0, ms: Date.now() - t0 }));
`;
