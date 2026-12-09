import { notFound, redirect } from 'next/navigation';
import saved from '@/saved/day-city.config.json';
import fold from '@/saved/fold.config.json';
import parts from '@/saved/parts.config.json';
import { CITY_IDS, cityById, cityStartLocal, type City } from '@/lib/day-data';
import { pageMeta } from '@/lib/meta';
import { cityCardOf, cityStart } from '@/lib/card/city-card';
import { flatQuery as flat } from '@/components/day/day';
import type { PartsCfg } from '@/components/board/config';
import { FormsProvider } from '@/components/forms/forms-provider';
import { backendOn } from '@/lib/server/env';
import { pageSnaps } from '@/lib/server/snapshot';
import { DayCity, type DayCityCfg } from '@/components/day/day-city';
import { EVENT } from '@/lib/day-data';
import { demoRobots, isDemo } from '@/lib/demo';

const DESCRIPTION = (c: City) => 'Build for 90 minutes from ' + cityStartLocal(c) + ' local time. The votes are shown from minute 60, and the top 3 by votes go to the global final.';

/* The ten cities are known, so any other id is a 404 */
export const dynamicParams = false;
export function generateStaticParams() { return CITY_IDS.map((city) => ({ city })); }

type Q = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ city: string }>; searchParams: Promise<Q> };
export async function generateMetadata({ params, searchParams }: Props) {
  const c = cityById((await params).city);
  if (!c) return {};
  const m = pageMeta(c.name + ' · ' + EVENT.name, DESCRIPTION(c), cityCardOf(c.id, c.name, await cityStart(c.id)));
  return isDemo(await searchParams) ? { ...m, robots: demoRobots } : m;
}

/* Dynamic: the first frame is drawn at the real time of the request (or the moment the URL asks for: ?moment=, ?m=),
   so the page arrives finished. ?still=1 stops the clock; ?admin shows the panel. */
function requestTime() { return Date.now(); }

export default async function City({ params, searchParams }: Props) {
  const { city } = await params;
  if (!cityById(city)) notFound();
  const q = flat(await searchParams);
  /* the old project address (?p=<slug>) moved to /city/<city>/p/<slug> */
  if (q.p) {
    const rest = new URLSearchParams(); Object.entries(q).forEach(([k, v]) => { if (k !== 'p' && v != null) rest.set(k, v); });
    redirect('/city/' + city + '/p/' + encodeURIComponent(q.p) + (rest.size ? '?' + rest : ''));
  }
  /* with a backend, the page arrives with the city's real numbers (lib/source.ts); ?demo keeps the seeded day */
  const on = backendOn() && !isDemo(q);
  const live = on ? await pageSnaps(city) : undefined;
  return (
    <>
      <FormsProvider live={on} signin={fold.signin === 'on'}><DayCity saved={saved as Partial<DayCityCfg>} parts={parts as Partial<PartsCfg>} q={q} page={{ nowMs: requestTime(), city }} live={live} /></FormsProvider>
      <noscript><p className="m-0 p-8 text-lg text-ink-2">This page needs JavaScript to follow the clock and to vote.</p></noscript>
    </>
  );
}
