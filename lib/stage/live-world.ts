/* The wall's numbers from the backend: the city snapshot (its entries, counts and vote steps) and the day snapshot (the
   other nine), laid on the live times the stage row's city carries. Gives the same World the seeded lab draws, so every
   scene reads one shape whichever world is behind it. Pure. */

import { CITIES, EVENT } from '@/lib/day-data';
import type { Project } from '@/lib/data';
import { CODE } from '@/lib/places';
import { phaseAt, rankOrder, type CitySnap, type DaySnap, type SnapEntry, type SnapStep } from '@/lib/event/snapshot';
import { phaseOf, waitWords, type Other, type Ranked, type Series, type World } from './world';
import type { CityLive } from './types';
import type { RankBy } from './event';

/* an entry as the pictures and rows want it: the entry's number is its id on the wall */
function projectOf(e: SnapEntry): Project {
  return { id: e.no, name: e.name, pitch: e.pitch, handle: e.by ?? '', repo: e.repo ?? '', demo: e.url, image: e.picture ?? undefined, slug: e.slug,
    favicon: e.favicon ?? undefined, clip: e.clip ?? undefined, clipMs: e.clipMs ?? undefined, products: e.products, reacts: e.reacts };
}

/* each entry's votes (and scouts' share) at a moment, from the steps */
function votesAt(steps: SnapStep[], t: number): Map<number, { v: number; j: number; reached: number }> {
  const m = new Map<number, { v: number; j: number; reached: number }>();
  for (const [no, at, n, scout] of steps) {
    if (at > t) break;
    const x = m.get(no) ?? { v: 0, j: 0, reached: at };
    x.v += n; if (scout) x.j += n; if (n > 0) x.reached = at;
    m.set(no, x);
  }
  return m;
}

/* by: what the ranking counts (lib/stage/event.ts, from the place's event and the phase); Builder Day counts every vote */
/* the wall's clock steps on whole seconds (useSecond), so its moments are taken to the nearest one: a reveal or close at
   12:00:00.47 shows at 12:00:00, not at 12:00:01 */
export const sec = (v: number | null) => (v == null ? v : Math.round(v / 1000) * 1000);
/* The moments the wall changes on its own (ms): the start, the counts shown, building's end and the close. The ranking
   moves on the board tick, but crosses these the moment they pass, and the numbers are read again right after each,
   so the reveal and the close show on the second. */
export function stageMarks(city: CityLive, snap: CitySnap | null): number[] {
  if (city.build_start == null) return [];
  const s = city.build_start, be = city.build_end ?? s + city.build_min * 60000, end = city.vote_end ?? be + city.vote_after * 60000;
  const showAt = snap?.city.showAt, show = snap?.hidden?.until ?? (showAt == null ? null : s + showAt * 60000);
  return [...new Set([s, be, end, ...(show != null ? [Math.min(show, end)] : [])].map((v) => sec(v)!))].sort((a, b) => a - b);
}
export function worldFromSnap(o: { snap: CitySnap | null; day: DaySnap | null; city: CityLive; now: number; rows: number; arrivals: number; by?: (done: boolean) => RankBy }): World {
  const { now } = o, city = { ...o.city, build_start: sec(o.city.build_start), build_end: sec(o.city.build_end), vote_end: sec(o.city.vote_end) }, phase = phaseOf(city, now), by = o.by ? o.by(phase === 'done') : 'votes';
  /* the public snapshot is frozen while the counts are hidden; the wall then prints no count and nothing moves */
  /* and by the clock the wall already has: just after a Start the numbers read before it carry no hidden stretch yet, and
     must not show their counts for the moment until the next read */
  const showAt = o.snap?.city.showAt, s0 = city.build_start, close = city.vote_end ?? Infinity;
  /* a snapshot read while hidden has no counts in it, even once the hidden stretch is over: it stays hidden until a read
     after the reveal brings them (a moment later: stage-live reads right after the reveal), rather than show zeros */
  const hidden = (!!o.snap?.hidden && (now < sec(o.snap.hidden.until)! || o.snap.at < o.snap.hidden.until)) || (showAt != null && s0 != null && now >= s0 && now < s0 + showAt * 60000 && now < close);
  const entries = (o.snap?.entries ?? []).filter((e) => e.created <= now || phase === 'done');
  /* the steps that count: all of them, the public ones (the people's choice), or the scouts' */
  const all = o.snap?.steps ?? [], steps = by === 'public' ? all.filter((x) => !x[3]) : by === 'scout' ? all.filter((x) => x[3]) : all;
  const val = (e: SnapEntry) => (by === 'public' ? e.votes - e.scout : by === 'scout' ? e.scout : e.votes);
  const left = phase === 'build' ? (city.build_end! - now) / 1000 : phase === 'vote' ? (city.vote_end! - now) / 1000 : phase === 'before' ? city.build_min * 60 : 0;
  const total = entries.length, inNow = phase === 'before' ? 0 : total;
  const arrivals = phase === 'before' ? [] : entries.slice().sort((a, b) => b.created - a.created).slice(0, o.arrivals).map((e) => ({ p: projectOf(e), at: e.created }));
  /* the ranking now (the snapshot's own counts) and ten minutes ago (from the steps), for the rows' "was" */
  /* none: no order at all (the scouts decide, and nothing of theirs is on the wall while it runs) */
  const order = by === 'none' ? [] : by === 'votes' ? entries.slice().sort(rankOrder) : entries.slice().sort((a, b) => val(b) - val(a) || a.reached - b.reached || a.created - b.created);
  const ago = votesAt(steps, now - 10 * 60000);
  const agoOrder = entries.slice().sort((a, b) => (ago.get(b.no)?.v ?? 0) - (ago.get(a.no)?.v ?? 0) || (ago.get(a.no)?.reached ?? a.created) - (ago.get(b.no)?.reached ?? b.created) || a.created - b.created);
  const wasOf = new Map((hidden ? order : agoOrder).map((e, i) => [e.no, i + 1]));
  const ranking: Ranked[] = order.slice(0, o.rows).map((e, i) => ({
    p: projectOf(e), v: val(e), j: by === 'votes' ? e.scout : 0, place: i + 1, was: wasOf.get(e.no) ?? null, tie: false, at: e.created,
    /* the seeded world's entry record is not on the live wall: the row reads p, v, j, place, tie and at */
    r: null as unknown as Ranked['r'],
  }));
  let tieNote: string | null = null;
  const third = order[EVENT.finalists - 1], fourth = order[EVENT.finalists];
  if (!hidden && third && fourth && val(third) === val(fourth) && val(third) > 0) {
    if (ranking[2]) ranking[2].tie = true;
    if (ranking[3]) ranking[3].tie = true;
    tieNote = 'Level on ' + val(third) + '. ' + (third.tie != null ? 'The host settled it.' : '3rd reached it first.');
  }
  /* the chart: the top ten, each as its count over time, one point a minute from the start of building */
  const start = city.build_start ?? now, end = Math.min(now, city.vote_end ?? now), span = Math.max(1, (end - start) / 60000);
  const stepM = Math.max(1, Math.round(span / 120));
  const series: Series[] = ranking.slice(0, 10).map((r) => {
    const mine = steps.filter((s) => s[0] === r.p.id), e = entries.find((x) => x.no === r.p.id)!, pts: [number, number][] = [];
    let v = 0, k = 0;
    for (let m = Math.max(0, Math.floor((e.created - start) / 60000)); m <= span; m += stepM) {
      const t = start + m * 60000;
      while (k < mine.length && mine[k][1] <= t) { v += mine[k][2]; k++; }
      pts.push([m, v]);
    }
    pts.push([span, r.v]);
    return { p: r.p, place: r.place, pts };
  });
  const max = Math.max(1, ...ranking.map((r) => r.v));
  /* the other nine, from the day snapshot */
  /* a place outside Builder Day's cities has no other nine on its wall */
  const ours = CITIES.some((x) => x.id === city.id);
  const others: Other[] = (ours ? o.day?.cities ?? [] : []).filter((c) => c.city.id !== city.id).map((c) => {
    const st = phaseAt(c.city, now), name = c.city.name;
    const state: Other['state'] = st === 'next' ? 'next' : st;
    const word = st === 'next' ? name + ' starts in ' + waitWords(Math.max(0, (c.city.planned - now) / 60000)) : st === 'build' ? name + ' is building' : st === 'vote' ? name + ' is voting' : name + ' has its top 3';
    const top = st === 'done' ? c.entries.slice().sort(rankOrder).slice(0, EVENT.finalists).map((e) => ({ p: projectOf(e), v: e.votes })) : [];
    return { id: c.city.id, code: CODE[c.city.id] ?? c.city.id.slice(0, 3).toUpperCase(), name, word, state, top };
  }).sort((a, b) => CITIES.findIndex((x) => x.id === a.id) - CITIES.findIndex((x) => x.id === b.id));
  const oldest = phase === 'before' ? [] : entries.slice().sort((a, b) => a.created - b.created || a.no - b.no);
  const every = oldest.map(projectOf), times = oldest.map((e) => e.created);
  return { phase, now, left, total, inNow, arrivals, ranking, chart: { series, span, max }, tieNote, others, all: every, times, hidden };
}
