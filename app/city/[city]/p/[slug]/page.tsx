import { notFound } from 'next/navigation';
import saved from '@/saved/day-city.config.json';
import fold from '@/saved/fold.config.json';
import parts from '@/saved/parts.config.json';
import { EVENT, cityById } from '@/lib/day-data';
import { pageMeta } from '@/lib/meta';
import type { PartsCfg } from '@/components/board/config';
import { FormsProvider } from '@/components/forms/forms-provider';
import { backendOn } from '@/lib/server/env';
import { pageSnaps, publicCity } from '@/lib/server/snapshot';
import { DayCity, type DayCityCfg } from '@/components/day/day-city';
import { flatQuery as flat, projectOnDay } from '@/components/day/day';
import { demoRobots, isDemo } from '@/lib/demo';
import { SITE_URL } from '@/lib/site';
import type { Card } from '@/lib/meta';

/* A project's own address: its city's page, drawn with the project open over it. It is the page a shared link opens,
   so it has its own title, description and share image. */
type Q = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ city: string; slug: string }>; searchParams: Promise<Q> };

/* the project's share card (opengraph-image.tsx beside this page), its address versioned by the picture it draws */
function projectCard(city: string, slug: string, picture: string): Card {
  let h = 0; for (const ch of picture || 'none') h = (h * 31 + ch.charCodeAt(0)) | 0;
  return { url: SITE_URL + '/city/' + city + '/p/' + encodeURIComponent(slug) + '/opengraph-image?v=' + (h >>> 0).toString(36), width: 1200, height: 630, alt: 'The share card for this project at ' + EVENT.name };
}

export async function generateMetadata({ params, searchParams }: Props) {
  const { city, slug } = await params, c = cityById(city), sq = await searchParams, demo = isDemo(sq);
  if (!c) return {};
  if (backendOn() && !demo) {
    /* live: the entry from the city's snapshot */
    const snap = await publicCity(city), s = decodeURIComponent(slug);
    const e = (snap?.entries || []).find((x) => x.slug === s);
    if (!e) return {};
    const pitch = !e.pitch ? '' : /[.!?…]$/.test(e.pitch) ? e.pitch : e.pitch + '.';
    /* no place or votes: sites keep a link's text for days (the card says none either) */
    return pageMeta(e.name + ' · ' + c.name + ' · ' + EVENT.name, (pitch ? pitch + ' ' : '') + 'Built in ' + c.name + ' at ' + EVENT.name + '.', projectCard(city, s, e.picture || ''));
  }
  const { row } = projectOnDay(city, decodeURIComponent(slug), flat(sq), Date.now());
  if (!row) return {};
  const pitch = /[.!?…]$/.test(row.p.pitch) ? row.p.pitch : row.p.pitch + '.';
  const m = pageMeta(row.p.name + ' · ' + c.name + ' · ' + EVENT.name, pitch + ' Built in ' + c.name + ' at ' + EVENT.name + '.', projectCard(city, decodeURIComponent(slug), ''));
  return demo ? { ...m, robots: demoRobots } : m;
}

function requestTime() { return Date.now(); }

export default async function Project({ params, searchParams }: Props) {
  const { city, slug } = await params;
  if (!cityById(city)) notFound();
  const q = flat(await searchParams), nowMs = requestTime(), s = decodeURIComponent(slug);
  /* ?demo: the seeded day, with nothing read from or sent to the backend */
  const on = backendOn() && !isDemo(q);
  const live = on ? await pageSnaps(city) : undefined;
  const has = (c: { entries: { slug: string }[] } | null | undefined) => !!c?.entries.some((e) => e.slug === s);
  /* the kept snapshot can be up to a minute old: a project sent since then is read fresh before it counts as missing,
     so a link opened or shared right after submitting never says not found */
  if (live && !has(live.city)) live.city = await publicCity(city, nowMs);
  if (live ? !has(live.city) : !projectOnDay(city, s, q, nowMs).row) notFound();
  return (
    <>
      <FormsProvider live={on} signin={fold.signin === 'on'}><DayCity saved={saved as Partial<DayCityCfg>} parts={parts as Partial<PartsCfg>} q={q} page={{ nowMs, city, slug: s }} live={live} /></FormsProvider>
      <noscript><p className="m-0 p-8 text-lg text-ink-2">This page needs JavaScript to follow the clock and to vote.</p></noscript>
    </>
  );
}
