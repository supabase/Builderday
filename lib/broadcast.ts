/* broadcast.ts: what the home's live broadcast shows beside the wheel. Pure: built from each city's world at a minute
   (seeded or live), so the home and every city page agree on what came in and when.
   - justIn: the last entries across every city, newest first (the feed).
   - featured: the row of the project the director has on air, in the city on air. */
import type { CityWorld, Row } from './city';
import { CODE } from './places';

export type JustIn = { key: string; city: string; code: string; cityName: string; at: number; o: Row };

/* every entry that has come in by now, in every city, newest first; n at most. A tie on the minute goes to the city
   further east (its index), so the order never flickers between two reads */
export function justIn(worlds: readonly (CityWorld | null)[], n: number): JustIn[] {
  const out: JustIn[] = [];
  worlds.forEach((W) => {
    if (!W) return;
    for (const o of W.arrived) if (o.arrive <= W.now) out.push({ key: W.city.id + ':' + o.p.id, city: W.city.id, code: CODE[W.city.id] || W.city.id.slice(0, 3).toUpperCase(), cityName: W.city.name, at: o.arrive, o });
  });
  return out.sort((a, b) => b.at - a.at || a.key.localeCompare(b.key)).slice(0, n);
}

/* the on-air project's row: by name, as the director's event names it */
export function featured(W: CityWorld | null, who: string | undefined): Row | null {
  if (!W || !who) return null;
  return W.ranked.find((o) => o.p.name === who) ?? W.rows.find((o) => o.p.name === who) ?? null;
}

/* how long ago, as a broadcast says it: now, 4′, 1h 05′ */
export function ago(now: number, at: number): string {
  const m = Math.max(0, Math.floor(now - at));
  if (m < 1) return 'now';
  return m < 60 ? m + '′' : Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + '′';
}
