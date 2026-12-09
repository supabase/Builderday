/* card.tsx: the project share card, drawn for the image renderer (next/og). A pure function of the look and the
   project: the same look, seed and project always give the same image. The pictures are characters from the same
   generators the site and the emails use (lib/email/art.ts: the text globe facing the city, the dot-matrix code),
   set as rows of Geist Mono. Server only: it reads the fonts and the logo from assets/og. */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { makeArt, type Art, type Ink } from '@/lib/email/art';
import { EMAIL_DEF, type EmailLook } from '@/lib/email/look';
import { EVENT } from '@/lib/day-data';
import { CARD_INK, clampCard, type CardInks, type CardLook } from './look';

export const CARD_SIZE = { width: 1200, height: 630 };

/* what the card says about the project. place: its rank once counts show; shot: the screenshot as a data URL */
export type CardData = {
  name: string; pitch?: string; handle?: string; city: string; cityName: string;
  place?: number | null; of?: number | null; votes?: number | null;
  /* the line under the place: "In the final", "Votes hidden till 19:00", "Anyone with the link can vote" */
  status?: string;
  shot?: string | null;
};

const file = (name: string) => readFileSync(join(process.cwd(), 'assets/og', name));
let fonts: { name: string; data: Buffer; weight: 400 | 500; style: 'normal' }[] | null = null;
const fontsOf = () => fonts || (fonts = [
  { name: 'Geist', data: file('geist-400.ttf'), weight: 400, style: 'normal' },
  { name: 'Geist Mono', data: file('geist-mono-400.ttf'), weight: 400, style: 'normal' },
  { name: 'Manrope', data: file('manrope-500.ttf'), weight: 500, style: 'normal' },
]);
let logo = '';
const logoOf = () => logo || (logo = 'data:image/svg+xml;base64,' + file('builder-logo.svg').toString('base64'));

const ord = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const MONTH = new Date(Date.UTC(EVENT.year, EVENT.month - 1, EVENT.day)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }).toUpperCase();

/* the art generator's look, from the card's: the code alone (mode pass, no globe) or the globe alone (mode globe) */
function artLook(l: CardLook, what: 'code' | 'globe', globeRows: number): EmailLook {
  return { ...EMAIL_DEF, mode: what === 'globe' ? 'globe' : 'pass', seed: l.seed, cols: 80, dotW: l.dotW, dotH: 1, hatch: l.hatch, shadow: l.shadow, grid: 0, globe: what === 'globe', globeRows, mark: true };
}
/* the art cropped to what is drawn: blank columns and rows round it go */
function trim(a: Art): Art {
  const used = (c: number) => a.rows.some((r) => r[c] && r[c] !== ' ');
  let lo = 0, hi = a.cols - 1; while (lo < hi && !used(lo)) lo++; while (hi > lo && !used(hi)) hi--;
  const keep = a.rows.map((r, i) => i).filter((i) => a.rows[i].slice(lo, hi + 1).trim());
  return { cols: hi - lo + 1, rows: keep.map((i) => a.rows[i].slice(lo, hi + 1)), inks: keep.map((i) => a.inks[i].slice(lo, hi + 1)) };
}
/* the character size that fits the art in a box, never over `max` */
const fit = (a: Art, w: number, h: number, max: number) => Math.max(5, Math.min(max, Math.floor(w / (a.cols * 0.6)), Math.floor(h / (a.rows.length * 1.2))));
/* the globe facing the city, fitted to a box, with the city's name under it: the one place the card says the city */
function GlobeCity({ d, l, ink, w, h, rows = l.globeRows, max = l.glyph + 6, label = 30 }: { d: CardData; l: CardLook; ink: CardInks; w: number; h: number; rows?: number; max?: number; label?: number }) {
  const art = trim(makeArt(artLook(l, 'globe', rows), { word: '', city: d.city }));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: Math.round(label * 0.5) }}>
      <Chars art={art} ink={ink} size={fit(art, w, h, max)} strength={Math.min(1, l.globeInk + 0.3)} bright />
      {d.cityName ? <span style={{ fontSize: label, lineHeight: 1, color: ink.ink }}>{d.cityName}</span> : null}
    </div>
  );
}

/* characters as rows of runs, one span per run of the same ink */
function Chars({ art, ink, size, strength = 1, bright = false }: { art: Art; ink: CardInks; size: number; strength?: number; bright?: boolean }) {
  const colour = (k: Ink) => (k === 4 ? ink.green : k === 1 ? (bright ? ink.ink : ink.art) : k === 0 ? 'transparent' : ink.dim);
  const lead = Math.round(size * 1.2);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', fontFamily: 'Geist Mono', fontSize: size, lineHeight: `${lead}px`, letterSpacing: 0 }}>
      {art.rows.map((row, r) => {
        const runs: { k: Ink; t: string }[] = [];
        for (let c = 0; c < row.length; c++) { const k = art.inks[r][c], last = runs[runs.length - 1]; if (last && last.k === k) last.t += row[c]; else runs.push({ k, t: row[c] }); }
        return (
          <div key={r} style={{ display: 'flex', height: lead, whiteSpace: 'pre' }}>
            {runs.map((u, i) => <span key={i} style={{ color: colour(u.k), opacity: u.k === 4 ? 1 : strength }}>{u.t}</span>)}
          </div>
        );
      })}
    </div>
  );
}

/* the print's hatched shadow: a block of `::|` behind a picture, offset down and right */
function Hatch({ w, h, ink, size, seed }: { w: number; h: number; ink: CardInks; size: number; seed: number }) {
  const cols = Math.ceil(w / (size * 0.6)) + 1, rows = Math.ceil(h / Math.round(size * 1.2)) + 1;
  const line = (r: number) => Array.from({ length: cols }, (_, c) => ((r + c + seed) % 3 === 0 ? '|' : ':')).join('');
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, overflow: 'hidden', display: 'flex', flexDirection: 'column', fontFamily: 'Geist Mono', fontSize: size, lineHeight: `${Math.round(size * 1.2)}px`, color: ink.dim }}>
      {Array.from({ length: rows }, (_, r) => <div key={r} style={{ display: 'flex', whiteSpace: 'pre' }}>{line(r)}</div>)}
    </div>
  );
}

/* a screenshot set as a print: hairline, hatched shadow `off` px down and right; without one, the pitch on the grid */
function Print({ d, w, h, off, ink, l }: { d: CardData; w: number; h: number; off: number; ink: CardInks; l: CardLook }) {
  return (
    <div style={{ position: 'relative', display: 'flex', width: w + off, height: h + off, flexShrink: 0 }}>
      {off ? <div style={{ position: 'absolute', left: off, top: off, width: w, height: h, display: 'flex' }}><Hatch w={w} h={h} ink={ink} size={11} seed={l.seed} /></div> : null}
      <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, display: 'flex', background: ink.card, border: `1px solid ${ink.line}`, overflow: 'hidden' }}>
        {d.shot
          // eslint-disable-next-line @next/next/no-img-element -- the image renderer takes plain img
          ? <img src={d.shot} alt="" width={w} height={h} style={{ width: w, height: h, objectFit: 'cover', objectPosition: 'top' }} />
          : <div style={{ display: 'flex', alignItems: 'center', padding: 32, fontSize: 30, lineHeight: 1.25, color: ink.ink2 }}>{d.pitch || d.name}</div>}
      </div>
    </div>
  );
}

/* no screenshot yet: the pitch in its place (the globe is already on the right) */
function Waiting({ d, ink, w, h }: { d: CardData; ink: CardInks; w: number; h: number }) {
  return <div style={{ display: 'flex', width: w, height: h, alignItems: 'center', padding: '0 44px', fontSize: 44, lineHeight: 1.2, letterSpacing: -1, color: ink.ink2 }}>{d.pitch || ''}</div>;
}

/* the mark and the event, as a header line */
function Mark({ ink, size = 26 }: { ink: CardInks; size?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(size * 0.4) }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the image renderer takes plain img */}
      <img src={logoOf()} width={size} height={size} alt="" />
      <span style={{ fontFamily: 'Manrope', fontSize: size, lineHeight: 1, letterSpacing: -0.5, color: ink.green }}>Builder Day</span>
    </div>
  );
}

/* the place, big and green, with what it is out of: only once the city's voting has closed (a card is cached by the
   sites that show it, so a place during the day would go out of date); before then nothing */
function Place({ d, ink, big = 96 }: { d: CardData; ink: CardInks; big?: number }) {
  if (!d.place) return <div style={{ display: 'flex' }} />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
        <span style={{ fontSize: big, lineHeight: 0.9, letterSpacing: -3, color: ink.green }}>{ord(d.place)}</span>
        {d.of ? <span style={{ fontFamily: 'Geist Mono', fontSize: 28, color: ink.ink3 }}>of {d.of}</span> : null}
      </div>
      {d.votes != null ? <span style={{ fontSize: 30, lineHeight: 1.2, color: ink.ink2 }}>{d.votes + (d.votes === 1 ? ' vote' : ' votes')}</span> : null}
      {/* the status on its own line, so it never breaks inside the vote count */}
      {d.status ? <span style={{ fontSize: 30, lineHeight: 1.2, color: ink.ink2 }}>{d.status}</span> : null}
    </div>
  );
}

const nameSize = (name: string, room: number) => (name.length > 34 ? room * 0.6 : name.length > 22 ? room * 0.78 : room);
const Name = ({ d, ink, size, lines = 2 }: { d: CardData; ink: CardInks; size: number; lines?: number }) => (
  <div style={{ display: 'block', fontSize: size, lineHeight: 1.05, letterSpacing: -size * 0.025, color: ink.ink, overflow: 'hidden', maxHeight: size * 1.05 * lines + 4, lineClamp: lines, textOverflow: 'ellipsis' }}>{d.name}</div>
);
const By = ({ d, ink }: { d: CardData; ink: CardInks }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', fontFamily: 'Geist Mono', fontSize: 28, lineHeight: 1.3, color: ink.ink3, columnGap: 12 }}>
    {d.handle ? <span>@{d.handle}</span> : null}{d.handle ? <span>·</span> : null}<span>{MONTH} {EVENT.day}</span>
  </div>
);

export function cardTree(d: CardData, look: Partial<CardLook> | null | undefined) {
  const l = clampCard(look), ink = CARD_INK[l.ground];
  const W = CARD_SIZE.width, H = CARD_SIZE.height, shot = l.shot && d.shot ? d : { ...d, shot: null };
  /* a general card (owner, 2026-12-09): never a place or votes. Sites keep a card for days, so any number on it
     would go out of date; the page says the live ones */
  const stats = { ...d, place: null, votes: null, of: null };

  if (l.mode === 'globe') {
    /* the globe big on the right, cropped by the edge; its rows set the character size to fill the height */
    const pw = 384, ph = 202;
    return (
      <div style={{ width: W, height: H, display: 'flex', position: 'relative', background: ink.ground, color: ink.ink, fontFamily: 'Geist', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', right: 56, top: 48, width: 400, display: 'flex', justifyContent: 'center' }}><GlobeCity d={d} l={l} ink={ink} w={400} h={shot.shot ? 250 : 470} rows={Math.min(25, l.globeRows + 8)} max={20} /></div>
        <div style={{ position: 'absolute', left: 64, top: 56, bottom: 56, width: 560, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <Mark ink={ink} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Name d={d} ink={ink} size={nameSize(d.name, 84)} lines={3} />
            {l.by ? <By d={d} ink={ink} /> : null}
          </div>
          <Place d={stats} ink={ink} big={64} />
        </div>
        {shot.shot ? <div style={{ position: 'absolute', right: 56 + l.shadow * 10, bottom: 56, display: 'flex' }}><Print d={shot} w={pw} h={ph} off={l.shadow * 10} ink={ink} l={l} /></div> : null}
      </div>
    );
  }

  if (l.mode === 'print') {
    const pw = 680, ph = 383, off = l.shadow * 12, side = W - 56 - (56 + pw + off + 44);
    return (
      <div style={{ width: W, height: H, display: 'flex', position: 'relative', background: ink.ground, color: ink.ink, fontFamily: 'Geist', overflow: 'hidden' }}>
        {/* the dotted grid over the whole ground */}
        {l.grid ? <div style={{ position: 'absolute', inset: 0, display: 'flex', backgroundImage: `radial-gradient(circle, ${ink.dim} 1.2px, transparent 1.6px)`, backgroundSize: `${l.grid * 6}px ${l.grid * 6}px` }} /> : null}
        <div style={{ position: 'absolute', left: 56, top: 56, display: 'flex' }}><Mark ink={ink} /></div>
        <div style={{ position: 'absolute', left: 56, top: 128, display: 'flex' }}><Print d={shot} w={pw} h={ph} off={off} ink={ink} l={l} /></div>
        <div style={{ position: 'absolute', left: 56 + pw + off + 44, right: 56, top: 56, bottom: 56, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex' }}><GlobeCity d={d} l={l} ink={ink} w={side} h={150} label={26} /></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Name d={d} ink={ink} size={nameSize(d.name, 60)} lines={3} />
            {l.by ? <By d={d} ink={ink} /> : null}
          </div>
          <Place d={stats} ink={ink} big={52} />
        </div>
      </div>
    );
  }

  /* ticket: the body (the screenshot full bleed, the name under it) and the stub across the perforation */
  const m = 28, stubW = 330, perfX = W - m - stubW, notch = 20;
  const bodyW = perfX - m, shotH = 380;
  return (
    <div style={{ width: W, height: H, display: 'flex', position: 'relative', background: ink.ground, color: ink.ink, fontFamily: 'Geist', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: m, top: m, right: m, bottom: m, display: 'flex', background: ink.card, border: `1px solid ${ink.line}`, overflow: 'hidden' }}>
        {/* the body */}
        <div style={{ display: 'flex', flexDirection: 'column', width: bodyW - 1, height: '100%' }}>
          <div style={{ display: 'flex', width: bodyW - 1, height: shotH, borderBottom: `1px solid ${ink.line}`, overflow: 'hidden', position: 'relative' }}>
            {shot.shot
              // eslint-disable-next-line @next/next/no-img-element -- the image renderer takes plain img
              ? <img src={shot.shot} alt="" width={bodyW - 1} height={shotH} style={{ width: bodyW - 1, height: shotH, objectFit: 'cover', objectPosition: 'top' }} />
              : <Waiting d={d} ink={ink} w={bodyW - 1} h={shotH} />}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14, flex: 1, padding: '0 40px' }}>
            <Name d={d} ink={ink} size={nameSize(d.name, 72)} lines={2} />
            {l.by ? <By d={d} ink={ink} /> : null}
          </div>
        </div>
        {/* the perforation */}
        <div style={{ display: 'flex', width: 0, height: '100%', borderLeft: `2px dashed ${ink.line}` }} />
        {/* the stub */}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: stubW, padding: '32px 28px 32px 32px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 12 }}><GlobeCity d={d} l={l} ink={ink} w={stubW - 56} h={300} /></div>
          <div style={{ display: 'flex', justifyContent: 'center' }}><Mark ink={ink} size={30} /></div>
        </div>
      </div>
      {/* the notches cut into the perforation, top and bottom */}
      <div style={{ position: 'absolute', left: perfX - notch, top: m - notch, width: notch * 2, height: notch * 2, borderRadius: notch, background: ink.ground, border: `1px solid ${ink.line}` }} />
      <div style={{ position: 'absolute', left: perfX - notch, top: H - m - notch, width: notch * 2, height: notch * 2, borderRadius: notch, background: ink.ground, border: `1px solid ${ink.line}` }} />
      <div style={{ position: 'absolute', left: perfX - notch - 2, top: 0, width: notch * 2 + 4, height: m, background: ink.ground }} />
      <div style={{ position: 'absolute', left: perfX - notch - 2, top: H - m, width: notch * 2 + 4, height: m, background: ink.ground }} />
    </div>
  );
}

/* keep: the project was found, so the card's address (versioned by its picture) always draws the same image, and the
   edge keeps it a week. A card drawn before the project is shown is never kept */
export function cardImage(d: CardData, look: Partial<CardLook> | null | undefined, keep = false): ImageResponse {
  const headers = { 'Cache-Control': keep ? 'public, max-age=3600, s-maxage=604800, stale-while-revalidate=86400' : 'no-store' };
  return new ImageResponse(cardTree(d, look), { ...CARD_SIZE, fonts: fontsOf(), headers });
}

/* a picture as a data URL the renderer can draw: a full address (storage) or one of the site's own files (the test
   run's samples), in any format (an upload may be WebP, GIF or AVIF, which the renderer cannot draw), turned into a
   JPEG no wider than the card. Eight seconds and 15 MB at most; otherwise none, and the card sets the pitch */
const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
export async function fetchShot(url: string): Promise<string | null> {
  try {
    let bytes: Buffer;
    if (/^https:\/\//.test(url)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      const type = (r.headers.get('content-type') || '').split(';')[0].trim();
      if (!r.ok || !type.startsWith('image/') || Number(r.headers.get('content-length') || 0) > 15e6) return null;
      bytes = Buffer.from(await r.arrayBuffer());
    } else if (url.startsWith('/')) {
      const rel = (BASE && url.startsWith(BASE + '/') ? url.slice(BASE.length) : url).split(/[?#]/)[0];
      if (rel.includes('..')) return null;
      bytes = await readFile(join(process.cwd(), 'public', rel));
    } else return null;
    if (bytes.length > 15e6) return null;
    const sharp = (await import('sharp')).default;
    const out = await sharp(bytes, { animated: false, limitInputPixels: 80e6 }).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#1c1c1c' }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    return 'data:image/jpeg;base64,' + out.toString('base64');
  } catch { return null; }
}
