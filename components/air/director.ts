import { all, arriveAt, leader, showMin, type CitySched } from '@/lib/day-data';
import type { HomeCity, HomeWorld } from '@/lib/home';

/* The director: what the home's broadcast has on air. A pure function of the day at a minute and the second on the
   broadcast's clock, so a moment of the sample day always plays the same.
   - The day's events so far, one list: a city opens, an entry comes in, the counts are shown (minute 60 of that
     city), the lead changes (only once its counts are shown, so a hidden count never leaves here), a city closes, the
     pick.
   - One event on air at a time, each held `hold` seconds (rule B1). The broadcast stays on one city for `stay` holds
     (its newest events within the last `recent` minutes, oldest first, the newest repeated if it has fewer), then
     turns to the next city with news, round again: with two cities live the wheel turns once a segment, not every
     hold. A backlog never queues up: only each city's newest `stay` events count.
   - Nothing recent: it rests on the next city to open (the page counts it down), or on the final once every city has
     closed. */

export type AirKind = 'open' | 'entry' | 'counts' | 'lead' | 'close' | 'next' | 'final' | 'pick';
export type AirEvent = { kind: AirKind; i: number; at: number; text: string; who?: string };

export type DirectorCfg = { hold: number; recent: number; stay: number };
export const DIRECTOR_DEF: DirectorCfg = { hold: 4, recent: 12, stay: 3 };
export const DIRECTOR_BOUNDS: Record<keyof DirectorCfg, [number, number, number]> = { hold: [2, 8, 0.5], recent: [4, 30, 1], stay: [1, 6, 1] };
export function clampDirector(p: Partial<DirectorCfg> | undefined): DirectorCfg {
  const c = { ...DIRECTOR_DEF, ...(p ?? {}) };
  for (const k of Object.keys(DIRECTOR_BOUNDS) as (keyof DirectorCfg)[]) { const [lo, hi] = DIRECTOR_BOUNDS[k]; const v = Number(c[k]); c[k] = isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DIRECTOR_DEF[k]; }
  return c;
}

/* one city's events up to minute now, oldest first. x: the city's schedule (W.S.cs[i]) */
function cityEvents(c: HomeCity, x: CitySched, now: number): AirEvent[] {
  const ev: AirEvent[] = [];
  if (now < x.start) return ev;
  const name = c.name;
  ev.push({ kind: 'open', i: c.i, at: x.start, text: `${name} is open: building and voting start now.` });
  all(c.sd).forEach((r) => { const a = arriveAt(r, x); if (a <= now && a < x.end) ev.push({ kind: 'entry', i: c.i, at: a, text: `${r.p.name} was just entered in ${name}.`, who: r.p.name }); });
  const show = showMin(x), upto = Math.min(now, x.end);
  if (show != null && show <= upto && show < x.end) {
    const l = leader(c.sd, x, show);
    ev.push({ kind: 'counts', i: c.i, at: show, text: l ? `The counts are in: ${l.p.name} leads ${name} with ${l.v}.` : `The counts are in, in ${name}.`, who: l?.p.name });
    /* a new leader, minute by minute from the reveal to now (never before it: hidden counts stay hidden) */
    let was = l?.p.id ?? null;
    for (let m = Math.floor(show) + 1; m <= Math.floor(upto - 1e-6); m++) {
      const b = leader(c.sd, x, m);
      if (b && b.p.id !== was) { ev.push({ kind: 'lead', i: c.i, at: m, text: `${b.p.name} takes the lead in ${name}, with ${b.v}.`, who: b.p.name }); was = b.p.id; }
    }
  } else if (show == null && now >= x.start) {
    /* a city that never hides: leads from the start */
    let was: number | null = null;
    for (let m = Math.floor(x.start) + 1; m <= Math.floor(upto - 1e-6); m++) {
      const b = leader(c.sd, x, m);
      if (b && b.v > 0 && b.p.id !== was) { ev.push({ kind: 'lead', i: c.i, at: m, text: `${b.p.name} takes the lead in ${name}, with ${b.v}.`, who: b.p.name }); was = b.p.id; }
    }
  }
  if (now >= x.end) {
    const first = c.top[0];
    ev.push({ kind: 'close', i: c.i, at: x.end, text: first ? `${name} has closed. ${first.p.name} is 1st; the top 3 go to the final.` : `${name} has closed.`, who: first?.p.name });
  }
  return ev.sort((a, b) => a.at - b.at);
}

/* the whole day's events up to now, oldest first */
export function dayEvents(W: HomeWorld): AirEvent[] {
  const out = W.cs.flatMap((c) => cityEvents(c, W.S.cs[c.i], W.now));
  if (W.picked) out.push({ kind: 'pick', i: W.final.city.i, at: W.S.pickAt, text: `${W.final.p.name}, from ${W.final.city.name}, is picked.`, who: W.final.p.name });
  return out.sort((a, b) => a.at - b.at || a.i - b.i);
}

/* the segments the broadcast walks: per city with news in the last `recent` minutes, its newest `stay` events (oldest
   first); the cities in the order of their newest event, oldest first */
export function pool(events: AirEvent[], now: number, recent: number, stay = 1): AirEvent[][] {
  const by = new Map<number, AirEvent[]>();
  for (const e of events) if (e.at > now - recent && e.kind !== 'pick') { const l = by.get(e.i) ?? []; l.push(e); by.set(e.i, l); }
  return [...by.values()].map((l) => l.slice(-stay)).sort((a, b) => a[a.length - 1].at - b[b.length - 1].at || a[0].i - b[0].i);
}

/* what is on air at broadcast second `sec` (any running count of seconds; one event a hold); events: dayEvents(W) */
export function onAir(W: HomeWorld, events: AirEvent[], sec: number, cfg: DirectorCfg): { e: AirEvent; slot: number; of: number } {
  if (W.picked) { const p = events[events.length - 1]; return { e: p, slot: 0, of: 1 }; }
  const p = pool(events, W.now, cfg.recent, cfg.stay);
  if (p.length) {
    const n = Math.floor(Math.max(0, sec) / cfg.hold), seg = Math.floor(n / cfg.stay) % p.length, l = p[seg];
    return { e: l[Math.min(n % cfg.stay, l.length - 1)], slot: seg, of: p.length };
  }
  if (W.allDone) return { e: { kind: 'final', i: W.final.city.i, at: W.now, text: `All ${W.cs.length} cities have closed. ${W.finalists.length} projects are in the final.` }, slot: 0, of: 1 };
  const next = W.cs.filter((x) => x.state === 'next').sort((a, b) => a.start - b.start)[0];
  if (next) return { e: { kind: 'next', i: next.i, at: next.start, text: `${next.name} opens next.` }, slot: 0, of: 1 };
  /* live with nothing new: the newest event of the day */
  const last = events[events.length - 1];
  return { e: last ?? { kind: 'next', i: 0, at: W.now, text: '' }, slot: 0, of: 1 };
}

/* the stub's word for a city */
export function stubWord(c: HomeCity): string {
  return c.state === 'next' ? 'Opens soon' : c.state === 'build' || c.state === 'vote' ? 'Live' : 'Closed';
}
