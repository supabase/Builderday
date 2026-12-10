import { all, arriveAt, leader, showMin, toFinal, type CitySched } from '@/lib/day-data';
import type { HomeCity, HomeWorld } from '@/lib/home';

/* The director: what the home's broadcast has on air.
   - The day's events so far, one list: a city opens, an entry comes in, the counts are shown (minute 60 of that
     city), the lead changes (only once its counts are shown, so a hidden count never leaves here), a city closes, the
     pick.
   - The desk (step, below) runs it as live coverage of many grounds does: it stays on a city until something bigger
     happens elsewhere, not on a timer. Moments are ranked (TIER): the pick, a city's close, its counts at 60, its last
     five minutes, its opening; an entry or a new leader only changes the words in the city on air, never the wheel
     (Just in and the bug carry every other city). A moment elsewhere waits until the city on air has had `dwell`
     seconds, unless it outranks the moment that brought the wheel there; one that waited is said as "Earlier".
     Each headline stays at least `hold` seconds. With nothing new for `quiet` seconds, the wheel goes to the live
     city that has had the least time on air.
   - onAir (pure, a function of the day and a second) picks the first thing on air and serves the admin's scenes. */

export type AirKind = 'open' | 'entry' | 'counts' | 'lead' | 'last' | 'close' | 'next' | 'now' | 'stand' | 'final' | 'pick';
export type AirEvent = { kind: AirKind; i: number; at: number; text: string; who?: string };

/* hold: least seconds a headline stays; recent: minutes a moment stays news; dwell: least seconds on a city before a
   moment of the same rank elsewhere takes the wheel; quiet: seconds with nothing new before the wheel visits another */
export type DirectorCfg = { hold: number; recent: number; dwell: number; quiet: number };
export const DIRECTOR_DEF: DirectorCfg = { hold: 4, recent: 12, dwell: 30, quiet: 60 };
export const DIRECTOR_BOUNDS: Record<keyof DirectorCfg, [number, number, number]> = { hold: [2, 8, 0.5], recent: [4, 30, 1], dwell: [10, 90, 5], quiet: [20, 180, 5] };
/* how big a moment is: 2 and up may turn the wheel */
export const TIER: Record<AirKind, number> = { stand: 0, now: 0, next: 0, final: 0, entry: 1, lead: 1, open: 2, last: 3, counts: 4, close: 5, pick: 6 };
export const evKey = (e: AirEvent) => e.kind + ':' + e.i + ':' + e.at;

/* one city's events up to minute now, oldest first. x: the city's schedule (W.S.cs[i]) */
function cityEvents(c: HomeCity, x: CitySched, now: number): AirEvent[] {
  const ev: AirEvent[] = [];
  if (now < x.start) return ev;
  const name = c.name;
  ev.push({ kind: 'open', i: c.i, at: x.start, text: `${name} is open: building and voting start now.` });
  all(c.sd).forEach((r) => { const a = arriveAt(r, x); if (a <= now && a < x.end) ev.push({ kind: 'entry', i: c.i, at: a, text: `New in ${name}: ${r.p.name}.`, who: r.p.name }); });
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
  /* the last five minutes: the city is where the day is decided */
  if (x.end - x.start > 10 && now >= x.end - 5) {
    const l = showMin(x) == null || x.end - 5 >= (showMin(x) ?? 0) ? leader(c.sd, x, x.end - 5) : null;
    ev.push({ kind: 'last', i: c.i, at: x.end - 5, text: l ? `Five minutes left in ${name}. ${l.p.name} leads with ${l.v}.` : `Five minutes left in ${name}.`, who: l?.p.name });
  }
  if (now >= x.end) {
    const first = c.top[0];
    ev.push({ kind: 'close', i: c.i, at: x.end, text: first ? (c.unplaced ? `${name} has closed. The top 3 demo now; the judges pick the winner.` : `${name} has closed. ${first.p.name} is 1st; the top 3 ${toFinal()}.`) : `${name} has closed.`, who: first?.p.name });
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
function pool(events: AirEvent[], now: number, recent: number, stay = 1): AirEvent[][] {
  const by = new Map<number, AirEvent[]>();
  for (const e of events) if (e.at > now - recent && e.kind !== 'pick') { const l = by.get(e.i) ?? []; l.push(e); by.set(e.i, l); }
  /* a closed city's story is settled: only its result airs, never the leads and the countdown from before */
  return [...by.values()].map((l) => (l[l.length - 1].kind === 'close' ? l.slice(-1) : l.slice(-stay))).sort((a, b) => a[a.length - 1].at - b[b.length - 1].at || a[0].i - b[0].i);
}

/* what is on air at broadcast second `sec` (any running count of seconds; one event a hold); events: dayEvents(W) */
export function onAir(W: HomeWorld, events: AirEvent[], sec: number, cfg: Pick<DirectorCfg, 'hold' | 'recent'>): { e: AirEvent; slot: number; of: number } {
  const pk = W.picked ? events.find((v) => v.kind === 'pick') : null;
  if (pk) return { e: pk, slot: 0, of: 1 };
  const stay = 3, p = pool(events, W.now, cfg.recent, stay);
  if (p.length) {
    const n = Math.floor(Math.max(0, sec) / cfg.hold), seg = Math.floor(n / stay) % p.length, l = p[seg];
    return { e: l[Math.min(n % stay, l.length - 1)], slot: seg, of: p.length };
  }
  if (W.allDone) return { e: { kind: 'final', i: W.final.city.i, at: W.now, text: (W.cs.length === 1 ? `${W.cs[0].name} has closed.` : `All ${W.cs.length} cities have closed.`) + ` ${W.finalists.length} projects are in the final.` }, slot: 0, of: 1 };
  /* a city is live and nothing new has come in: rest on the live city that closes first, never on one that has not opened.
     The words are the page's (they count down); `at` stays 0 so the headline does not replay each minute */
  const going = [...W.live].sort((a, b) => a.end - b.end || a.i - b.i)[0];
  if (going) return { e: { kind: 'now', i: going.i, at: 0, text: `${going.name} is live.` }, slot: 0, of: 1 };
  const next = W.cs.filter((x) => x.state === 'next').sort((a, b) => a.start - b.start)[0];
  if (next) return { e: { kind: 'next', i: next.i, at: next.start, text: `${next.name} opens next.` }, slot: 0, of: 1 };
  /* live with nothing new: the newest event of the day */
  const last = events[events.length - 1];
  return { e: last ?? { kind: 'next', i: 0, at: W.now, text: '' }, slot: 0, of: 1 };
}

/* the stub's word for a city */
export function stubWord(c: HomeCity): string {
  return c.state === 'next' ? (c.held ? 'Building soon' : 'Opens soon') : c.state === 'build' || c.state === 'vote' ? 'Live' : 'Closed';
}

/* ---- the desk: the director as it runs, one second at a time ---- */
export type Desk = {
  sec: number; wnow: number;
  /* the city on air, since when (broadcast seconds), and how big the moment that brought it there was */
  city: number; since: number; arrive: number;
  /* the headline, since when, and whether it waited its turn (said as "Earlier") */
  e: AirEvent; eAt: number; late: boolean;
  /* a moment in the city on air waiting for the headline's hold; moments elsewhere waiting for the wheel (one a city,
     with the second each came in) */
  pending: AirEvent | null; queue: { e: AirEvent; q: number }[];
  /* seconds on air per city; the moments already seen */
  air: Record<number, number>; seen: Set<string>;
};

/* where a city stands, as a headline with no news of its own */
const stand = (i: number): AirEvent => ({ kind: 'stand', i, at: -1, text: '' });
/* nothing is live: the pick, the final, or the next city to open */
function resting(W: HomeWorld, events: AirEvent[]): AirEvent {
  const pk = W.picked ? events.find((v) => v.kind === 'pick') : null;
  if (pk) return pk;
  if (W.allDone) return { kind: 'final', i: W.final.city.i, at: W.now, text: `All ${W.cs.length} cities have closed. ${W.finalists.length} projects are in the final.` };
  const next = W.cs.filter((x) => x.state === 'next').sort((a, b) => a.start - b.start)[0];
  return next ? { kind: 'next', i: next.i, at: next.start, text: `${next.name} opens next.` } : stand(0);
}

export function deskStart(W: HomeWorld, events: AirEvent[], sec: number, cfg: DirectorCfg): Desk {
  const e = onAir(W, events, sec, cfg).e;
  return { sec, wnow: W.now, city: e.i, since: sec, arrive: TIER[e.kind], e, eAt: sec, late: false, pending: null, queue: [], air: {}, seen: new Set(events.map(evKey)) };
}

/* the desk a second (or a few) later. still: the page holds what is on air (a keyboard in the hero, a sheet over it):
   nothing changes and nothing is marked seen, so it all comes in once the hold lets go */
export function deskStep(d: Desk, W: HomeWorld, events: AirEvent[], sec: number, cfg: DirectorCfg, still = false): Desk {
  if (sec === d.sec) return d;
  /* the day's clock jumped (the admin's time, a tab woken after a while): start again from that moment */
  if (Math.abs(W.now - d.wnow) > 3 || sec < d.sec) return deskStart(W, events, sec, cfg);
  if (still) return { ...d, sec, wnow: W.now };
  const dt = Math.min(5, sec - d.sec);
  let { city, since, arrive, e, eAt, late, pending, queue } = d;
  const air = { ...d.air, [city]: (d.air[city] ?? 0) + dt };
  let seen = d.seen;
  const fresh = events.filter((v) => !seen.has(evKey(v)));
  if (fresh.length) {
    seen = new Set(seen);
    for (const v of fresh) {
      seen.add(evKey(v));
      if (v.at <= W.now - cfg.recent) continue;
      if (v.i === city) { if (!pending || TIER[v.kind] >= TIER[pending.kind]) pending = v; }
      else if (TIER[v.kind] >= 2) {
        /* one waiting moment a city: the bigger (or, as big, the newer) */
        const had = queue.find((q) => q.e.i === v.i);
        if (!had || TIER[v.kind] >= TIER[had.e.kind]) queue = [...queue.filter((q) => q.e.i !== v.i), { e: v, q: had?.q ?? sec }];
      }
    }
  }
  queue = queue.filter((q) => q.e.at > W.now - cfg.recent);
  const shown = sec - eAt;
  const top = [...queue].sort((a, b) => TIER[b.e.kind] - TIER[a.e.kind] || a.q - b.q)[0];
  const show = (n: AirEvent, wasLate = false) => { e = n; eAt = sec; late = wasLate; };
  /* leaving a city: a big moment of its own that has not been said yet waits its turn with the others */
  const keep = () => { if (pending && TIER[pending.kind] >= 2) queue = [...queue.filter((q) => q.e.i !== pending!.i), { e: pending, q: sec }]; pending = null; };
  if (top && shown >= cfg.hold && (TIER[top.e.kind] > arrive || sec - since >= cfg.dwell)) {
    /* the wheel goes to the moment that waited longest among the biggest */
    queue = queue.filter((q) => q !== top);
    keep();
    city = top.e.i; since = sec; arrive = TIER[top.e.kind];
    show(top.e, sec - top.q >= cfg.hold * 2);
  } else if (pending && shown >= cfg.hold) {
    show(pending); if (TIER[pending.kind] > arrive) arrive = TIER[pending.kind]; pending = null;
  } else if (!queue.length && ((!pending && shown >= cfg.quiet) || (W.live.length > 1 && sec - since >= cfg.quiet * 2 && shown >= cfg.hold))) {
    /* quiet: the live city with the least time on air (another one if there is one), else the day at rest. A busy city
       gives the wheel up too, after two quiet spans, so every live city gets its turn */
    keep();
    const live = W.live.filter((x) => x.i !== city), pool = live.length ? live : W.live;
    const go = [...pool].sort((a, b) => (air[a.i] ?? 0) - (air[b.i] ?? 0) || a.end - b.end)[0];
    const n = go ? [...events].reverse().find((v) => v.i === go.i && v.kind !== 'pick' && v.at > W.now - cfg.recent) ?? stand(go.i) : resting(W, events);
    if (n.i !== city) { city = n.i; since = sec; arrive = 0; }
    if (evKey(n) !== evKey(e)) show(n); else eAt = sec;
  }
  return { sec, wnow: W.now, city, since, arrive, e, eAt, late, pending, queue, air, seen };
}
