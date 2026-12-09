import saved from '@/saved/fold.config.json';
import wheel from '@/saved/wheel.config.json';
import { clampWheel } from '@/components/wheel/config';
import { ourWheel } from '@/components/preview/facts';
import type { FoldCfg } from '@/components/preview/fold/config';
import { FoldPreview } from '@/components/preview/fold/preview-page';
import { BACK_SCRIPT } from '@/components/preview/fold/arrive';
import { pageMeta } from '@/lib/meta';
import { EVENT, CITIES, CITY_WORD, CITY_WORD_CAP, USUAL_START, cityStartLocal, CITY_NOUN } from '@/lib/day-data';
import { backendOn } from '@/lib/server/env';
import { signups } from '@/lib/server/signups';
import { headers } from 'next/headers';
import type { Metadata, Viewport } from 'next';
import { SITE_URL } from '@/lib/site';
import { cityCardOf, cityStart } from '@/lib/card/city-card';
import { previewLd } from '@/lib/structured';
import { FormsProvider } from '@/components/forms/forms-provider';

const TITLE = `${EVENT.name}: ${CITY_WORD} ${CITY_NOUN}, one day`;
const DESCRIPTION = `${CITY_WORD_CAP} ${CITY_NOUN}, east to west on ${EVENT.date}. Most build for 90 minutes from ${cityStartLocal({ start: USUAL_START })} local time. The top 3 in each city win prizes and go to the global final, for a MacBook Pro, a Mac mini or a MacBook Neo.`;
/* one address for every ?city= and ?at= variant (the site's own, with no trailing slash: that one redirects); the share
   image is opengraph-image.tsx beside this file */
const meta = pageMeta(TITLE, DESCRIPTION);
const base: Metadata = { ...meta, alternates: { canonical: SITE_URL }, openGraph: { ...meta.openGraph, url: SITE_URL } };
/* a link to one city (/?city=<i>, where every city page leads before the day) shares that city's card and name */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }): Promise<Metadata> {
  const raw = (await searchParams).city, i = raw ? Number(raw) : NaN, c = Number.isInteger(i) ? CITIES.find((x) => x.i === i) : undefined;
  if (!c) return base;
  const start = await cityStart(c.id), title = c.name + ' · ' + EVENT.name;
  const m = pageMeta(title, EVENT.name + ' in ' + c.name + ' on ' + EVENT.date + (start ? ', from ' + start + ' local time' : '') + '. Build for 90 minutes; the top 3 win prizes and go to the global final.', cityCardOf(c.id, c.name, start));
  return { ...m, alternates: { canonical: SITE_URL }, openGraph: { ...m.openGraph, url: SITE_URL + '?city=' + c.i } };
}
/* the status bar takes the page's own paper (fold.tsx PaperStyle: rgb(p, p+1, p+1)), not the site-wide ground */
const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const P = clampWheel(wheel).paper;
export const viewport: Viewport = { themeColor: '#' + hex(P) + hex(P + 1) + hex(P + 1) };
const LD = previewLd({ url: SITE_URL, description: DESCRIPTION });

/* The preview home, until the day: the wheel, then the day under the fold (saved/fold.config.json). ?city= opens on a city by its place in the list (from 0), ?gl=0 draws without WebGL, ?mark= and ?globe= try the wheel's others, ?admin shows the page's knobs. */
/* the time of the request: the end board is drawn at it */
function requestTime() { return Date.now(); }

/* ?mark= and ?globe= try the wheel's other marks and globes without saving (the admin panel holds them too) */
const pick = (q: Record<string, string | undefined>) => ({ ...(q.mark ? { mark: q.mark } : {}), ...(q.globe ? { globe: q.globe } : {}) });

/* where the visitor is: the host's IP lookup (Vercel sends the position as headers), or ?at=lat,lon to try one. With
   neither, the nearest city is found by time zone. */
function whereFrom(h: Headers, at?: string) {
  const [a, b] = at ? at.split(',').map(Number) : [Number(h.get('x-vercel-ip-latitude')), Number(h.get('x-vercel-ip-longitude'))];
  return h.get('x-vercel-ip-latitude') || at ? (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lon: b } : null) : null;
}

export default async function PreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams, here = whereFrom(await headers(), q.at), { cities, date, buildMin, regOpen } = ourWheel(backendOn() ? await signups() : undefined), ours = { cities, date, buildMin, regOpen };
  /* the line before the first paint that marks a return in the same tab, so the first screen plays its quiet arrival */
  return <FormsProvider live={backendOn()} signin={saved.signin === 'on'}><script dangerouslySetInnerHTML={{ __html: BACK_SCRIPT }} /><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: LD }} /><FoldPreview saved={saved as Partial<FoldCfg>} wheel={clampWheel({ ...wheel, ...pick(q) })} ours={ours} here={here} q={q} nowMs={requestTime()} /></FormsProvider>;
}
