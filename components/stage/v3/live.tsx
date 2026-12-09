'use client';
import { useMemo, type ReactNode } from 'react';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'motion/react';
import { wallTimes } from '@/components/shared/moves';
import { useFlip } from './flip';
import { EVENT } from '@/lib/day-data';
import type { Project } from '@/lib/data';
import { REACTS, productNames } from '@/lib/reactions';
import { placeTime } from '@/lib/stage/rows';
import { sec } from '@/lib/stage/live-world';
import { hasVote } from '@/lib/stage/event';
import type { LiveView } from '@/lib/stage/types';
import type { Series, World } from '@/lib/stage/world';
import { useWall } from '../use';
import { Clip, Fav } from './media';
import type { P } from './scenes';

/* Live: building and voting are one block, so one scene (owner, 2026-12-04). It has views (owner, same day: "show live
   vids of the projects in chart ... highlight a project, show only ranking with vid, show chart only"):
   - overview: the clock, the cells, the city page's vote chart on the 0–90 timeline and the standings;
   - chart: the chart across the wall, the top 3 lines ending in their projects' clips;
   - ranking: the top 5 as big rows with their clips (before minute 60: the latest 5 in, no order, no counts);
   - spot: one project, its clip large, its pitch, the Supabase products it uses, its votes and reactions from 60.
   Auto (the default) moves between them by itself (`direct`); a host can set a view, or put a project in the spotlight
   from the remote, which lets go after a minute. Clips are muted and loop; at most five play at once (the ranking). */

const LANES = ['#3ecf8e', '#8da4e1', '#d8d8d2', '#8b8c88', '#6d6e6b', '#5a5b59', '#4a4b49'];
const lane = (place: number) => LANES[Math.min(LANES.length - 1, place - 1)];
const JUST_IN = 10000, JUST_GAP = 30000, LEAD = 10000;
export const PICK_HOLD = 60000;
/* minutes and seconds, never hours: a 90-minute block reads 90:00 */
const clock = (secs: number) => { const s = Math.max(0, Math.ceil(secs)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export type Shot = { view: Exclude<LiveView, 'auto' | 'spot'> | 'gallery'; p: Project | null; why: string; auto: boolean };
type DirectIn = { world: World; ranked: World; now: number; start: number | null; set: LiveView | null | undefined; pick: string | null | undefined; pickAt: number | null | undefined; time: (ms: number) => string };

/* Auto's turns (research, 2026-12-09: a simple view holds 6–10 s, a clip 15–30 s; three or four views in a loop): a
   Reel turn is twenty seconds, the gallery sixteen, the others twelve (TURN_MS). Few projects (1–3) show all of them big at once; more show one at a time in the Reel, every
   project in turn, so each is on the wall big at least once. From minute 60 the ranking leads (owner, 2026-12-09:
   "ranking first so people see where they are at"). */
type Turn = Shot['view'];
const FEW: Record<'hidden' | 'shown', Turn[]> = { hidden: ['gallery', 'overview'], shown: ['gallery', 'chart', 'gallery', 'overview'] };
const MANY: Record<'hidden' | 'shown', Turn[]> = { hidden: ['reel', 'reel', 'reel', 'overview'], shown: ['ranking', 'reel', 'reel', 'chart', 'ranking', 'reel', 'reel', 'overview'] };

/* The director: what Live shows at a moment. Pure (from the world, the clock and the host's settings), so the wall and
   the remote agree on it, and the projector's copy too.
   - before the start, after the close, with no project yet, and in the last five minutes: the overview (it carries the
     empty state, the "Just in" row and the final standings);
   - a new project: the Reel on it for ten seconds (at most one every thirty; the rest come round in the Reel);
   - minute 60: the chart for thirty seconds (the reveal); a new leader: the Reel on it once;
   - otherwise the turns above. */
export function direct(o: DirectIn): Shot {
  const { world: w, ranked: r, now, start } = o;
  const find = (id: string) => w.all.find((x) => String(x.id) === id) ?? null;
  if (o.pick && o.pickAt && now - o.pickAt < PICK_HOLD) { const p = find(o.pick); if (p) return { view: 'reel', p, why: 'Host’s pick', auto: false }; }
  const live = start !== null && (w.phase === 'build' || w.phase === 'vote');
  const leader = !w.hidden ? r.ranking[0]?.p ?? null : null;
  /* Auto's turns sit on one timeline of fixed turns (a Reel turn 20 s, so a project's clip plays through; the others
     12 s; research, 2026-12-09: a clip holds 15–30 s, a simple view 6–10 s). An interrupt runs to the end of the turn it
     ends in, and the number of projects is the one at the turn's start, so no view flashes up for a second. */
  const show = EVENT.showAt ?? 60, shownAt = start === null ? Infinity : start + show * 60000;
  const nAt = (t: number) => (w.all.length ? Math.max(1, w.times.filter((x) => x <= t).length) : 0);
  const turnsAt = (t: number) => (nAt(t) <= 3 ? FEW : MANY)[w.hidden || t < shownAt ? 'hidden' : 'shown'];
  const edge = (t: number) => placeOf(turnsAt(t), t).end;
  /* the Reel's project for the turn at t (owner, 2026-12-09: "when new project show that as next up ... if no new to be
     shown then random"): walk the Reel turns from the start of building; each takes the newest project not yet big on
     the wall (a New project spotlight counts as shown), else one at random that was not on just before. Pure on the
     world and the clock, so the wall, the projector's copy and the remote agree. `fixed`: the host's held Projects. */
  const reelAt = (fixed: Turn[] | null, t: number) => {
    const seen = new Set<number>(), justs: number[] = [];
    { let last = -Infinity; w.times.forEach((x, i) => { if (x - last >= JUST_GAP) { last = x; justs.push(i); } }); }
    let ji = 0, prev = -1, out = -1, c = start === null ? placeOf(fixed ?? turnsAt(t), t).start : start;
    for (let guard = 0; guard < 4000; guard++) {
      const turns = fixed ?? turnsAt(c), pl = placeOf(turns, c);
      if (pl.start > t) break;
      /* Auto's New project spotlight counts as shown; a held Projects has none, so there the new one comes next */
      while (!fixed && ji < justs.length && w.times[justs[ji]] <= pl.start) seen.add(justs[ji++]);
      if (turns[pl.i] === 'reel') {
        const n = nAt(pl.start);
        if (n) {
          let pick = -1;
          for (let i = n - 1; i >= 0; i--) if (!seen.has(i)) { pick = i; break; }
          if (pick < 0) { const o = shuffled(n, Math.floor(pl.start / TURN_MS.reel)); pick = o[0] === prev && n > 1 ? o[1] : o[0]; }
          seen.add(pick); prev = pick; out = pick;
        }
      }
      c = pl.end;
    }
    return out >= 0 ? w.all[out] ?? null : null;
  };
  const n = nAt(now);
  if (o.set && o.set !== 'auto') {
    if (o.set === 'reel') { const p = n ? reelAt(['reel'], now) : null; return p ? { view: 'reel', p, why: '', auto: false } : { view: 'overview', p: null, why: '', auto: false }; }
    if (o.set !== 'spot') return { view: o.set, p: null, why: '', auto: false };
    const p = leader ?? w.arrivals[0]?.p ?? null;
    return { view: p ? 'reel' : 'overview', p, why: leader ? 'Leading' : 'New project', auto: false };
  }
  if (!live || !n || w.left < 300) return { view: 'overview', p: null, why: '', auto: true };
  /* a new entry, if none had the spotlight in the thirty seconds before it */
  let last = -Infinity, just: number | null = null;
  for (const t of w.times) if (t - last >= JUST_GAP) { last = t; if (now >= t && now < edge(t + JUST_IN)) just = t; }
  if (just !== null) { const p = w.all[w.times.indexOf(just)]; if (p) return { view: 'reel', p, why: 'New project · ' + o.time(just), auto: true }; }
  if (!w.hidden && now >= shownAt && now < edge(shownAt + 30000)) return { view: 'chart', p: null, why: '', auto: true };
  /* a new leader: the last minute the lead changed hands, read from the chart's own lines */
  if (!w.hidden && leader) {
    const at = leadChange(r.chart.series, show), from = at === null ? null : start! + at * 60000;
    if (from !== null && now >= from && now < edge(from + LEAD)) return { view: 'reel', p: leader, why: 'New leader', auto: true };
  }
  const turns = turnsAt(now), view = turns[placeOf(turns, now).i];
  return view === 'reel' ? { view, p: reelAt(null, now), why: '', auto: true } : { view, p: null, why: '', auto: true };
}
/* how long each kind of turn holds, and where a moment falls on the timeline of a list of turns repeated end to end */
const TURN_MS: Record<Turn, number> = { reel: 20000, gallery: 16000, overview: 12000, chart: 12000, ranking: 12000 };
function placeOf(turns: Turn[], t: number): { i: number; start: number; end: number; cycle: number } {
  const L = turns.reduce((a, v) => a + TURN_MS[v], 0), cycle = Math.floor(t / L);
  let at = cycle * L;
  for (let i = 0; i < turns.length; i++) { const end = at + TURN_MS[turns[i]]; if (t < end) return { i, start: at, end, cycle }; at = end; }
  return { i: turns.length - 1, start: at - TURN_MS[turns[turns.length - 1]], end: at, cycle };
}
/* 0..n-1 in an order fixed by the seed (Fisher–Yates on a small LCG): the same seed gives the same order everywhere */
function shuffled(n: number, seed: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i);
  let r = (seed * 2654435761 + n * 97 + 1) >>> 0;
  for (let i = n - 1; i > 0; i--) { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; const j = r % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
/* the minute the lead last changed hands (from the minute the counts show), or null */
function leadChange(series: Series[], from: number): number | null {
  const span = Math.max(0, ...series.map((s) => s.pts[s.pts.length - 1]?.[0] ?? 0));
  const at = (s: Series, m: number) => { let v = 0; for (const [x, y] of s.pts) { if (x > m) break; v = y; } return v; };
  let prev: string | null = null, last: number | null = null;
  for (let m = Math.ceil(from); m <= span; m++) {
    let best: Series | null = null, bv = -1;
    for (const s of series) { const v = at(s, m); if (v > bv) { bv = v; best = s; } }
    const id = best ? String(best.p.id) : null;
    if (prev !== null && id !== prev) last = m;
    prev = id;
  }
  return last;
}

/* one Live view: the next comes in over the one before, which holds for a beat and then fades under it, so the wall
   never dips to empty between views (Lapse, 2026-12-09: the old fade-out-then-in left the wall near black for a
   tenth of a second at every change) */
function LiveView({ view, children }: { view: string; children: ReactNode }) {
  /* a push, not a dissolve (owner, 2026-12-09: the fade out, fade in between views felt off): the old view lifts a little
     and goes quickly, the new one rises into place from just below a beat later. Both move the same way, so it reads as
     one motion and the two layouts never sit on top of each other for long; the wall is never empty. Exit ~40% of the
     enter, on ease-in; the entrance on the wall's enter curve. */
  const here = useIsPresent(), t = wallTimes(), d = useReducedMotion() ? 0 : t.enter.duration ?? 0.42;
  return (
    <m.div className="v3-live-v" data-view={view} data-out={here ? undefined : ''} initial={{ opacity: 0, y: d ? '2.5%' : 0 }}
      animate={{ opacity: 1, y: 0, transition: { duration: d * 0.85, delay: d * 0.3, ease: t.enter.ease } }}
      exit={{ opacity: 0, y: d ? '-1.5%' : 0, transition: { duration: d * 0.4, ease: [0.4, 0, 1, 1] } }}>
      {children}
    </m.div>
  );
}

export function Live(p: P) {
  const shot = direct({ world: p.world, ranked: p.ranked, now: p.now, start: sec(p.city.build_start), set: p.live, pick: p.pick, pickAt: p.pickAt, time: (ms) => placeTime(p.city, ms) });
  const V = shot.view === 'chart' ? ChartView : shot.view === 'ranking' ? RankingView : shot.view === 'gallery' ? GalleryView : shot.view === 'reel' && shot.p ? ReelView : Overview;
  /* views push into each other in one cell (.v3-live-x), never through the empty wall (owner, 2026-12-09) */
  return (
    <div className="v3-live-x">
      <AnimatePresence initial={false}>
        <LiveView key={shot.view} view={shot.view}><V p={p} shot={shot} /></LiveView>
      </AnimatePresence>
    </div>
  );
}

/* ---------------- the views ---------------- */

function Clock({ p }: { p: P }) {
  const w = p.world, c = p.city, started = !!c.build_start, done = w.phase === 'done';
  const head = !started ? 'Waiting for the host to start' : done ? 'Voting has closed' : 'Building and voting';
  return (
    <>
      <p className="v3-l"><span className={'v3-dot' + (started && !done ? ' v3-dot-on' : '')} aria-hidden="true" />{head}</p>
      <p className="v3-clock v3-num" role="timer" aria-label={started && !done ? clock(w.left) + ' left' : head}>
        {done ? 'Closed' : clock(started ? w.left : c.build_min * 60)}<span className="v3-g">{done ? '' : started ? ' left' : ' to build'}</span>
      </p>
    </>
  );
}
function Facts({ p }: { p: P }) {
  const { ev } = useWall(), w = p.world, c = p.city, show = EVENT.showAt, done = w.phase === 'done';
  /* before the start no time is known: only who is here */
  if (!c.build_start) return c.here != null ? <div className="v3-cells"><span><b className="v3-ink">{c.here}</b> checked in</span></div> : null;
  const showsAt = show != null ? placeTime(c, c.build_start + show * 60000) : null, end = c.build_end ?? c.build_start + c.build_min * 60000;
  return (
    <div className="v3-cells">
      <span><b className="v3-ink">{w.total}</b> {w.total === 1 ? 'project' : 'projects'}</span>
      {/* voting is open the whole block; only the numbers wait, so the cell is there only while they do */}
      {hasVote(ev) && w.hidden && !done ? <span>Vote numbers at {showsAt ?? 'minute ' + show}</span> : null}
      <span>{done ? 'Closed ' : 'Closes '}{placeTime(c, end)}</span>
    </div>
  );
}
function Overview({ p }: { p: P }) {
  const justIn = !!p.city.build_start && p.world.phase !== 'done' && p.world.left < 300 && p.world.arrivals.length > 0;
  return (
    <div className="v3-sc v3-live">
      <div className="v3-live-l">
        <Clock p={p} />
        <Facts p={p} />
        {/* the swap is keyed, so it fades in as a view does */}
        {justIn ? <JustIn key="just" p={p} /> : <div key="chart" className="v3-live-sw"><Chart p={p} /></div>}
      </div>
      <div className="v3-live-r">
        <Standings p={p} quiet={justIn} />
      </div>
    </div>
  );
}

function ChartView({ p }: { p: P }) {
  /* the top six (owner, 2026-12-09: "show more"): the finalists large with their clips playing, 4–6 smaller with their
     pictures (too small to read a scrolling page from the room; owner, same day) */
  const hidden = isHidden(p), top = hidden ? [] : p.ranked.ranking.slice(0, 6);
  const legend = useFlip<HTMLOListElement>(top.map((x) => x.p.id).join(','));
  return (
    <div className="v3-sc v3-cv">
      <div className="v3-cv-h"><p className="v3-l"><span className="v3-dot v3-dot-on" aria-hidden="true" />Votes over time</p>{p.city.build_start && p.world.phase !== 'done' ? <p className="v3-l v3-num">{clock(p.world.left)} left</p> : null}</div>
      <div className="v3-cv-b">
        <Chart p={p} wide />
        <div className="v3-cv-side">
        <ol className="v3-cv-legend" ref={legend}>
          {top.map((r, i) => (
            <li key={r.p.id} data-k={r.p.id} data-out={i >= EVENT.finalists ? '' : undefined} style={{ ['--lane' as string]: lane(i + 1) }}>
              <Clip p={r.p} still={i >= EVENT.finalists} />
              <span className="v3-cv-n"><b className="v3-num">{r.tie ? '=' : i + 1}</b><Fav p={r.p} /><span>{r.p.name}</span></span>
              <span className="v3-cv-v v3-num">{r.v}<span className="v3-dim"> {r.v === 1 ? 'vote' : 'votes'}</span></span>
            </li>
          ))}
          {hidden ? <li className="v3-cv-wait"><p className="v3-b v3-dim">The lines show at minute {EVENT.showAt}.</p></li> : null}
        </ol>
        </div>
      </div>
    </div>
  );
}

/* The ranking (owner, 2026-12-09: the ranking leads from minute 60, "bigger preview where possible ... show more"): the
   top 3 as large cards with their clips playing, the cut under them, then 4th to 9th in two compact columns with their
   pictures. Before minute 60 (a host's pick only): the newest in, newest first, with the time each came in. */
function RankingView({ p }: { p: P }) {
  const hidden = isHidden(p), fin = EVENT.finalists;
  const rows = hidden
    ? p.world.arrivals.slice(0, fin + 6).map((a) => ({ p: a.p, v: null as number | null, at: a.at as number | null, tie: false }))
    : p.ranked.ranking.slice(0, fin + 6).map((r) => ({ p: r.p, v: r.v as number | null, at: null as number | null, tie: r.tie }));
  const top = rows.slice(0, fin), rest = rows.slice(fin);
  const topRef = useFlip<HTMLOListElement>(top.map((x) => x.p.id).join(','));
  const restRef = useFlip<HTMLOListElement>(rest.map((x) => x.p.id).join(','));
  const val = (r: (typeof rows)[number]) => (r.v !== null ? r.v : r.at ? placeTime(p.city, r.at) : '');
  return (
    <div className="v3-sc v3-rk">
      <div className="v3-cv-h"><p className="v3-l">{hidden ? 'Newest projects' : 'Ranking'}<span className="v3-dim">{' · ' + (hidden ? 'vote numbers at minute ' + EVENT.showAt : 'the top ' + fin + ' show their project at the end')}</span></p>{p.city.build_start && p.world.phase !== 'done' ? <p className="v3-l v3-num">{clock(p.world.left)} left</p> : null}</div>
      <ol className="v3-rk-top" ref={topRef} data-hidden={hidden ? '' : undefined}>
        {top.map((r, i) => (
          <li key={r.p.id} data-k={r.p.id} style={{ ['--lane' as string]: hidden ? undefined : lane(i + 1) }}>
            <Clip p={r.p} />
            <div className="v3-rk-t">
              {!hidden ? <b className="v3-rk-p v3-num">{r.tie ? '=' : i + 1}</b> : null}
              <span className="v3-rk-n"><span className="v3-rk-name"><Fav p={r.p} /><span className="v3-trunc">{r.p.name}</span></span><span className="v3-rv-m">{r.p.handle ? '@' + r.p.handle : productNames(r.p.products).join(', ')}</span></span>
              <span className="v3-rk-v v3-num">{val(r)}</span>
            </div>
          </li>
        ))}
      </ol>
      {rest.length ? (
        <ol className="v3-rk-rest" ref={restRef} start={fin + 1}>
          {rest.map((r, i) => (
            <li key={r.p.id} data-k={r.p.id}>
              {/* the place column is kept while the numbers hide, so the picture and the name stay in their own columns */}
              <span className="v3-rk-p2 v3-num">{hidden ? '' : r.tie ? '=' : fin + i + 1}</span>
              <Clip p={r.p} still />
              <span className="v3-stand-n"><Fav p={r.p} /><span className="v3-trunc">{r.p.name}</span></span>
              <span className="v3-stand-v v3-num">{val(r)}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {!rows.length ? <p className="v3-b v3-dim">No entries yet.</p> : null}
    </div>
  );
}

/* one project on the Reel: in, a fade on the wall's enter time with the on-screen curve, a little longer (a large
   picture changing in place); out, it waits under the new one until that has covered it, then goes */
function ReelItem({ children }: { children: ReactNode }) {
  const here = useIsPresent(), t = wallTimes(), d = (t.enter.duration ?? 0.42) * 1.4;
  return (
    <m.div className="v3-reel-m" data-out={here ? undefined : ''} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: d, ease: [0.45, 0, 0.55, 1] } }} exit={{ opacity: 0, transition: { duration: 0, delay: d } }}>
      {children}
    </m.div>
  );
}

/* The Reel: one project, its clip large (the room reads the work, not the list), what it is and who made it, and from
   minute 60 its votes and place; beside it the standings, with this project lit. A new project, a new leader and the
   host's pick are Reel shots with a label. The clip starts from its first frame when the project comes on (a new
   element each time), so the page's scroll reads from the top. */
function ReelView({ p, shot }: { p: P; shot: Shot }) {
  const e = shot.p!, hidden = isHidden(p), k = p.ranked.ranking.findIndex((r) => r.p.id === e.id), r = k >= 0 ? p.ranked.ranking[k] : null;
  const products = productNames(e.products), reacts = hidden ? [] : REACTS.filter(([key]) => (e.reacts?.[key] ?? 0) > 0);
  const no = p.world.all.findIndex((x) => x.id === e.id);
  return (
    <div className="v3-sc v3-reel">
      {/* a new project swaps only this side, as a dissolve (owner, 2026-12-09: it "goes then goes away"): the new one
          fades in over the old, which stays whole under it until it is covered; the old words leave first and the new
          ones rise once they have, so two names never sit on each other. The standings beside it stay. */}
      <div className="v3-reel-x">
        <AnimatePresence initial={false}>
          <ReelItem key={e.id}>
        <Clip p={e} className="v3-reel-clip" />
        <div className="v3-reel-t">
          <div className="v3-reel-n">
            <p className="v3-l">{shot.why ? <><span className="v3-dot v3-dot-on" aria-hidden="true" />{shot.why}</> : 'Project ' + (no + 1) + ' of ' + p.world.all.length}</p>
            <h1 className="v3-h v3-trunc">{e.name}</h1>
            {e.handle || products.length ? <p className="v3-rv-m v3-reel-meta">{[e.handle ? '@' + e.handle : '', products.join(', ')].filter(Boolean).join(' · ')}</p> : null}
            {e.pitch ? <p className="v3-b v3-dim v3-reel-by">{e.pitch}</p> : null}
          </div>
          <div className="v3-reel-k">
            {/* from minute 60 every project on the big video says its votes, and its place once it has one */}
            {!hidden ? <p className="v3-reel-v"><b className="v3-num">{r ? r.v : 0}</b><span className="v3-l" style={{ color: r && k < EVENT.finalists ? lane(k + 1) : undefined }}>{(r ? r.v : 0) === 1 ? 'vote' : 'votes'}{r ? ' · ' + (r.tie ? '= ' : '') + ordinal(k + 1) : ''}</span></p> : null}
            {reacts.length ? <p className="v3-reacts">{reacts.map(([key, emoji, word]) => <span key={key} aria-label={word + ', ' + e.reacts![key]}>{emoji}<b className="v3-num">{e.reacts![key]}</b></span>)}</p> : null}
          </div>
        </div>
          </ReelItem>
        </AnimatePresence>
      </div>
      <div className="v3-live-r"><Standings p={p} on={e.id} /></div>
    </div>
  );
}

/* A few projects (one to three): all of them at once, as large as the wall allows, each playing; from minute 60 in the
   ranking's order with their place and votes */
function GalleryView({ p }: { p: P }) {
  const hidden = isHidden(p);
  const tiles = hidden ? p.world.all.slice().reverse().map((x) => ({ p: x, v: null as number | null, k: -1, tie: false })) : p.ranked.ranking.map((r, k) => ({ p: r.p, v: r.v as number | null, k, tie: r.tie }));
  return (
    <div className="v3-sc v3-gal" data-n={tiles.length}>
      <div className="v3-cv-h"><p className="v3-l"><span className="v3-dot v3-dot-on" aria-hidden="true" />{hidden ? (tiles.length === 1 ? 'The first project' : 'The projects so far') : 'Ranking'}<span className="v3-dim">{hidden ? ' · vote numbers at minute ' + EVENT.showAt : ''}</span></p>{p.city.build_start && p.world.phase !== 'done' ? <p className="v3-l v3-num">{clock(p.world.left)} left</p> : null}</div>
      <ol className="v3-gal-l">
        {tiles.map((t) => (
          <li key={t.p.id}>
            <Clip p={t.p} />
            <div className="v3-gal-t">
              <p className="v3-gal-n">{t.k >= 0 ? <b className="v3-num" style={{ color: t.k < EVENT.finalists ? lane(t.k + 1) : undefined }}>{t.tie ? '=' : t.k + 1}</b> : null}<Fav p={t.p} /><span className="v3-trunc">{t.p.name}</span></p>
              <p className="v3-rv-m">{[t.p.handle ? '@' + t.p.handle : '', productNames(t.p.products).join(', ')].filter(Boolean).join(' · ')}</p>
              {t.v !== null ? <p className="v3-gal-v v3-num">{t.v}<span className="v3-dim"> {t.v === 1 ? 'vote' : 'votes'}</span></p> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* the last minutes: the four newest, all playing */
function JustIn({ p }: { p: P }) {
  const rows = p.world.arrivals.slice(0, 4);
  if (!rows.length) return null;
  return (
    <section className="v3-just" aria-label="Just in">
      <p className="v3-l">Just in</p>
      <ol>{rows.map((a) => <li key={a.p.id}><Clip p={a.p} /><span className="v3-stand-n"><Fav p={a.p} /><span className="v3-trunc">{a.p.name}</span></span><span className="v3-stand-v v3-num">{placeTime(p.city, a.at)}</span></li>)}</ol>
    </section>
  );
}
const ordinal = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const isHidden = (p: P) => (p.world.hidden && p.world.phase !== 'done') || !p.city.build_start;

/* ---------------- the chart ---------------- */

/* the chart on the frames' timeline: a fixed 0–M axis, the clock's progress in green along it */
const Y0 = 46;
function Chart({ p, wide = false }: { p: P; wide?: boolean }) {
  /* across the wall (the Chart view) it takes the height it has; in the overview, the frames' short strip */
  const VH = wide ? 660 : 420, Y1 = wide ? 570 : 330;
  const w = p.world, r = p.ranked, c = p.city, M = c.build_min, show = EVENT.showAt, hidden = isHidden(p);
  const VW = wide ? 1240 : 1180, X0 = 0, X1 = wide ? 1200 : 1060;
  const minute = c.build_start ? Math.max(0, Math.min(M, (p.now - c.build_start) / 60000)) : 0;
  const x = (m: number) => X0 + (Math.max(0, Math.min(M, m)) / M) * (X1 - X0);
  const ticks = [0, 15, 30, 45, 60, 75, 90].filter((m) => m <= M).concat(M % 15 ? [M] : []);
  /* while hidden: a dot per entry at the minute it came in, stacked up its column */
  const dots = useMemo(() => {
    if (!c.build_start) return [];
    const per = new Map<number, number>(), out: { x: number; y: number }[] = [];
    for (const t of w.times) {
      const m = Math.floor((t - c.build_start) / 60000 / 2) * 2, k = per.get(m) ?? 0; per.set(m, k + 1);
      if (k < 18) out.push({ x: X0 + (Math.min(M, m + 1) / M) * (X1 - X0), y: Y1 - 14 - k * 15 });
    }
    return out;
  }, [w.times, c.build_start, M, X1, Y1]);
  const [top, step] = scaleOf(r.chart.max), y = (v: number) => Y1 - (v / top) * (Y1 - Y0);
  const grid: number[] = []; for (let g = step; g <= top; g += step) grid.push(g);
  const series = hidden ? [] : r.chart.series.slice(0, 7);
  const ends = labelEnds(series.slice(0, EVENT.finalists), y, Y1);
  return (
    <figure className={'v3-chart' + (wide ? ' v3-chart-w' : '')}>
      <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={hidden ? w.total + ' entries so far; counts hidden' : 'Votes over time for the top ' + series.length}>
        {!hidden ? grid.map((g) => <g key={g}><line x1={X0} x2={X1} y1={y(g)} y2={y(g)} className="v3-c-grid" /><text x={X0} y={y(g) - 12} className="v3-c-t">{g}</text></g>) : null}
        {show != null && show < M ? (
          <g>
            <line x1={x(show)} x2={x(show)} y1={Y0 - 10} y2={Y1} className="v3-c-show" />
            <text x={x(show) - 14} y={Y0 + 18} className="v3-c-t" textAnchor="end">{hidden ? 'Vote numbers show at ' + show : 'Vote numbers live from ' + show}</text>
          </g>
        ) : null}
        {hidden ? dots.map((d, i) => <rect key={i} x={d.x - 5} y={d.y} width={10} height={10} className="v3-c-dot" />) : null}
        {!hidden ? (
          <g className="v3-c-lines" key="lines">
            {series.slice().reverse().map((s) => <path key={s.p.id} d={pathOf(s, x, y)} pathLength={1} className="v3-c-l" style={{ stroke: lane(s.place), strokeWidth: s.place === 1 ? 5 : s.place <= 3 ? 3.5 : 2.5 }} />)}
            {ends.map((e) => <text key={e.s.p.id} x={x(e.m) + 16} y={e.y + 10} className="v3-c-end" style={{ fill: lane(e.s.place) }}>{e.s.place}</text>)}
          </g>
        ) : null}
        <line x1={X0} x2={X1} y1={Y1} y2={Y1} className="v3-c-axis" />
        <line x1={X0} x2={x(minute)} y1={Y1 + 8} y2={Y1 + 8} className="v3-c-prog" />
        {minute > 0 && minute < M ? <line x1={x(minute)} x2={x(minute)} y1={Y0 - 10} y2={Y1 + 14} className="v3-c-now" /> : null}
        {ticks.map((m) => <g key={m}><line x1={x(m)} x2={x(m)} y1={Y1} y2={Y1 + 22} className={'v3-c-tick' + (m === show ? ' v3-c-tick-on' : '')} /><text x={x(m)} y={Y1 + 64} className="v3-c-t" textAnchor={m === 0 ? 'start' : m === M ? 'end' : 'middle'}>{String(m).padStart(2, '0')}</text></g>)}
      </svg>
    </figure>
  );
}
/* a round vote axis: its top and the step of its grid (two to four lines) */
function scaleOf(max: number): [number, number] {
  const want = Math.max(8, max * 1.1);
  for (const s of [5, 10, 20, 25, 50, 100, 200, 250, 500]) { const top = Math.ceil(want / s) * s; if (top / s <= 4) return [top, s]; }
  return [Math.ceil(want / 1000) * 1000, 1000];
}
function pathOf(s: Series, x: (m: number) => number, y: (v: number) => number): string {
  return s.pts.map(([m, v], i) => (i ? 'L' : 'M') + x(m).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
}
/* the finalists' place numbers at their lines' ends, pushed apart so they never sit on each other */
function labelEnds(top: Series[], y: (v: number) => number, floor: number) {
  const out = top.map((s) => { const last = s.pts[s.pts.length - 1] ?? [0, 0]; return { s, m: last[0], y: y(last[1]) }; }).sort((a, b) => a.y - b.y);
  for (let i = 1; i < out.length; i++) if (out[i].y - out[i - 1].y < 34) out[i].y = out[i - 1].y + 34;
  /* pushed past the axis (lines bunched near 0): the stack moves up instead */
  const over = out.length ? out[out.length - 1].y - (floor - 10) : 0;
  if (over > 0) for (const o of out) o.y -= over;
  return out;
}

/* the standings: the top six with the cut after the finalists; while the counts hide, the latest five in */
/* on: the Reel beside it (owner, 2026-12-09: no selected state, the big video already says which); the list then shows
   only pictures (the big clip is the one moving); on the overview every row plays (owner, 2026-12-09) */
function Standings({ p, on, quiet = false }: { p: P; on?: string | number; quiet?: boolean }) {
  const r = p.ranked, hidden = isHidden(p), fin = EVENT.finalists;
  const newest = hidden || !r.ranking.length, shown = r.tieNote ? 8 : 9;
  const keys = (newest ? p.world.arrivals.slice(0, 9) : r.ranking.slice(0, shown)).map((x) => x.p.id).join(',');
  const list = useFlip<HTMLOListElement>((newest ? 'n:' : 'r:') + keys);
  if (newest) {
    const rows = p.world.arrivals.slice(0, 9);
    return (
      <aside className="v3-stand" aria-label="Latest entries">
        <p className="v3-l">Newest projects</p>
        <ol className="v3-stand-pics" ref={list}>{rows.map((a) => <li key={a.p.id} data-k={a.p.id} data-plain=""><Clip p={a.p} still={quiet || on !== undefined} /><span className="v3-stand-n"><Fav p={a.p} /><span className="v3-trunc">{a.p.name}</span></span><span className="v3-stand-v v3-num">{placeTime(p.city, a.at)}</span></li>)}</ol>
        {/* nothing in yet: the list's own shape, empty, and what will fill it */}
        {!rows.length ? (
          <>
            <ol className="v3-stand-pics v3-stand-0" aria-hidden="true">{[0, 1, 2].map((i) => <li key={i} data-plain=""><span className="v3-clip" /><span className="v3-stand-n" /><span /></li>)}</ol>
            <p className="v3-b v3-dim">{p.city.build_start ? 'Projects appear here the moment they are submitted.' : 'Projects appear here once building starts.'}</p>
          </>
        ) : null}
      </aside>
    );
  }
  /* nine rows; eight when a tie note sits under them, so the note stays above the foot band (shown, above) */
  return (
    <aside className="v3-stand" aria-label="Ranking">
      <p className="v3-l">Ranking</p>
      <ol ref={list}>
        {r.ranking.slice(0, shown).map((x, i) => (
          <li key={x.p.id} data-k={x.p.id} data-lead={i === 0 ? '' : undefined} data-cut={i === fin - 1 ? '' : undefined} data-out={i >= fin ? '' : undefined}>
            <span className="v3-stand-p v3-num" style={{ color: i < fin ? lane(i + 1) : undefined }}>{x.tie ? '=' : i + 1}</span>
            <span className="v3-stand-n"><Fav p={x.p} /><span className="v3-trunc">{x.p.name}</span></span>
            <span className="v3-stand-v v3-num">{x.v}</span>
          </li>
        ))}
      </ol>
      {r.tieNote ? <p className="v3-l v3-stand-f">{r.tieNote}</p> : null}
    </aside>
  );
}
