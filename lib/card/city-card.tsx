/* city-card.tsx: a city's share image, from the general card (app/preview/opengraph-image): the same frame, ground,
   guide and type, with the text globe turned to face the city (the study's frame whose middle is nearest it), the
   city's green cross on the centre guide in the clear band above the name, the city's name beside the logo, and the
   day, the city's own start and the name of the event in the cells. Server only. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { EVENT } from '@/lib/day-data';
import { PLACE, localTime } from '@/lib/places';
import { cityById } from '@/lib/day-data';
import { signups } from '@/lib/server/signups';
import { backendOn } from '@/lib/server/env';
import { STUDY, cellOf, gridOf } from '@/components/wheel/text-globe';
import { SITE_URL } from '@/lib/site';
import type { Card } from '@/lib/meta';

export const CITY_CARD_SIZE = { width: 1200, height: 630 };
const S = CITY_CARD_SIZE.height / 1080, X = (CITY_CARD_SIZE.width - 1920 * S) / 2;
const px = (n: number) => n * S;
const C = { ground: '#151515', visual: '#6b6b6b', accent: '#3ecf8e', fg: '#fafafa', muted: '#8f8f8f', line: '#4a4a4a' };
const MONTH = new Date(Date.UTC(EVENT.year, EVENT.month - 1, EVENT.day)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });

const file = (name: string) => readFileSync(join(process.cwd(), 'assets/og', name));
const svg = (name: string) => 'data:image/svg+xml;base64,' + file(name).toString('base64');
let frames: string[] | null = null;
const framesOf = () => frames || (frames = readFileSync(join(process.cwd(), 'public/wheel/ascii-globe.txt'), 'utf8').split('\n'));

/* the frame that faces the city, the frame's rows, and the city's cross: four cells round the frame's light nearest
   the city's own cell (the general card's rule for London) */
function globe(lat: number, lon: number): { rows: string[]; marks: Set<string>; row: number } {
  const g = gridOf(STUDY.rows);
  let best = 0, off = Infinity, at: [number, number] | null = null;
  for (let f = 0; f < STUDY.frames; f++) {
    const c = cellOf(g, STUDY.first + STUDY.step * f, lat, lon);
    if (c && Math.abs(c[1] - STUDY.cx) < off) { off = Math.abs(c[1] - STUDY.cx); best = f; at = c; }
  }
  const line = framesOf()[best] ?? '';
  const rows = Array.from({ length: STUDY.rows }, (_, r) => line.slice(r * STUDY.cols, (r + 1) * STUDY.cols).padEnd(STUDY.cols));
  const marks = new Set<string>();
  if (!at) return { rows, marks, row: STUDY.cy };
  let pick = at, d = Infinity;
  rows.forEach((row, r) => [...row].forEach((ch, c) => { const e = Math.abs(r - at![0]) * 2 + Math.abs(c - at![1]); if (ch === 'o' && e < d && e <= 6) { d = e; pick = [r, c]; } }));
  const [r, c] = pick;
  [[r - 1, c], [r, c - 1], [r, c + 1], [r + 1, c]].forEach(([a, b]) => marks.add(a + ',' + b));
  return { rows, marks, row: r };
}

/* the card's address, versioned by what it draws (X keeps an image by its address) */
export function cityCardOf(id: string, name: string, start: string | null): Card {
  return { url: SITE_URL + '/city/' + id + '/opengraph-image?v=' + (start ? start.replace(':', '') : 'x'), width: 1200, height: 630, alt: EVENT.name + ' in ' + name + ', ' + MONTH + ' ' + EVENT.day + '. Hosted by Supabase.' };
}

export function cityCard(id: string, name: string, start: string | null): ImageResponse {
  const [lat, lon] = PLACE[id] ?? [0, 0];
  const { rows, marks, row } = globe(lat, lon);
  const glyph = px(47.424), lead = px(60.8), gw = px(2816.256), gh = lead * STUDY.rows;
  /* the cross lands on the guide at 190 of the frame's 1080, above the name, whatever the city's latitude */
  const top = px(190) - (row + 0.5) * lead;
  const big = name.length > 11 ? 140 : 168;
  const cells = [EVENT.short, `${MONTH} ${EVENT.day}`, start ? `${start} local` : '90 minutes'];
  const cell = { display: 'flex', alignItems: 'center', padding: `${px(20)}px ${px(28)}px`, border: `${px(2)}px solid ${C.line}`, background: C.ground } as const;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: C.ground, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: X + px(960.13) - gw / 2, top, width: gw, height: gh, display: 'flex', flexDirection: 'column', opacity: 0.5, fontFamily: 'Geist Mono', fontSize: glyph, lineHeight: `${lead}px`, letterSpacing: -px(0.2838), color: C.visual }}>
          {rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', height: lead, whiteSpace: 'pre' }}>
              {[...r].map((ch, c) => (marks.has(i + ',' + c) ? <span key={c} style={{ color: C.accent }}>+</span> : <span key={c}>{ch}</span>))}
            </div>
          ))}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- the image renderer takes plain img */}
        <img src={svg('guide.svg')} width={Math.max(1, px(1.5))} height={CITY_CARD_SIZE.height} alt="" style={{ position: 'absolute', left: X + px(960), top: 0 }} />
        <div style={{ position: 'absolute', left: 0, top: px(389.23) + px((168 - big) / 2), width: CITY_CARD_SIZE.width, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: px(40.8) }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the image renderer takes plain img */}
          <img src={svg('builder-logo.svg')} width={px(big * 1.08)} height={px(big * 1.08)} alt="" />
          <span style={{ fontFamily: 'Manrope', fontSize: px(big), lineHeight: 1, letterSpacing: -px(big * 0.02), color: C.accent }}>{name}</span>
        </div>
        <div style={{ position: 'absolute', left: 0, top: px(638.77), width: CITY_CARD_SIZE.width, display: 'flex', justifyContent: 'center' }}>
          {cells.map((t, i) => (
            <div key={t} style={{ ...cell, marginRight: i === cells.length - 1 ? 0 : -px(2) }}>
              <span style={{ fontFamily: 'Geist Mono', fontSize: px(28), lineHeight: 1, color: C.fg }}>{t}</span>
            </div>
          ))}
        </div>
        <div style={{ position: 'absolute', left: 0, top: px(982), width: CITY_CARD_SIZE.width, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: px(14) }}>
          <span style={{ fontFamily: 'Geist', fontSize: px(28), lineHeight: 1.4, color: C.muted }}>Hosted by</span>
          <div style={{ display: 'flex', position: 'relative', width: px(207.272), height: px(40) }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the image renderer takes plain img */}
            <img src={svg('supabase-bolt.svg')} width={px(207.272 * 0.1882)} height={px(40)} alt="" style={{ position: 'absolute', left: 0, top: 0 }} />
            {/* eslint-disable-next-line @next/next/no-img-element -- the image renderer takes plain img */}
            <img src={svg('supabase-word.svg')} width={px(207.272 * 0.7397)} height={px(40 * 0.8168)} alt="" style={{ position: 'absolute', left: px(207.272 * 0.2603), top: px(40 * 0.07) }} />
          </div>
        </div>
      </div>
    ),
    {
      ...CITY_CARD_SIZE,
      headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400' },
      fonts: [
        { name: 'Geist', data: file('geist-400.ttf'), weight: 400, style: 'normal' },
        { name: 'Geist Mono', data: file('geist-mono-400.ttf'), weight: 400, style: 'normal' },
        { name: 'Manrope', data: file('manrope-500.ttf'), weight: 500, style: 'normal' },
      ],
    },
  );
}

/* the city's start, local: Luma's (as the pages follow it), else the table's */
export async function cityStart(id: string): Promise<string | null> {
  if (backendOn()) {
    try { const s = (await signups())?.[id]?.startsAt; if (s) return localTime(id, s); } catch { /* the table's */ }
  }
  const c = cityById(id);
  return c ? String(Math.floor(c.start / 60)).padStart(2, '0') + ':' + String(c.start % 60).padStart(2, '0') : null;
}
