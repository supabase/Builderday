'use client';
import { useMemo } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { moving, wallTimes } from '@/components/shared/moves';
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
const HOLD = 20000, JUST_IN = 10000, JUST_GAP = 30000, LEAD = 10000;
export const PICK_HOLD = 60000;
/* minutes and seconds, never hours: a 90-minute block reads 90:00 */
const clock = (secs: number) => { const s = Math.max(0, Math.ceil(secs)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export type Shot = { view: Exclude<LiveView, 'auto'>; p: Project | null; why: string; auto: boolean };
type DirectIn = { world: World; ranked: World; now: number; start: number | null; set: LiveView | null | undefined; pick: string | null | undefined; pickAt: number | null | undefined; time: (ms: number) => string };

/* The director: what Live shows at a moment. Pure (from the world, the clock and the host's settings), so the wall and
   the remote agree on it. Auto: the overview before the start, after the close and in the last five minutes; a new
   entry in the spotlight for ten seconds (at most one every thirty; the rest wait in the standings); the chart at the
   reveal; a new leader in the spotlight once; otherwise the views in turn, twenty seconds each. */
export function direct(o: DirectIn): Shot {
  const { world: w, ranked: r, now, start } = o;
  const find = (id: string) => w.all.find((x) => String(x.id) === id) ?? null;
  if (o.pick && o.pickAt && now - o.pickAt < PICK_HOLD) { const p = find(o.pick); if (p) return { view: 'spot', p, why: 'Host’s pick', auto: false }; }
  const live = start !== null && (w.phase === 'build' || w.phase === 'vote');
  const leader = !w.hidden ? r.ranking[0]?.p ?? null : null;
  if (o.set && o.set !== 'auto') {
    if (o.set !== 'spot') return { view: o.set, p: null, why: '', auto: false };
    const p = leader ?? w.arrivals[0]?.p ?? null;
    return { view: p ? 'spot' : 'overview', p, why: leader ? 'Leading' : 'New project', auto: false };
  }
  if (!live || w.left < 300) return { view: 'overview', p: null, why: '', auto: true };
  /* a new entry, if none had the spotlight in the thirty seconds before it */
  let last = -Infinity, just: number | null = null;
  for (const t of w.times) if (t - last >= JUST_GAP) { last = t; if (now - t >= 0 && now - t < JUST_IN) just = t; }
  if (just !== null) { const p = w.all[w.times.indexOf(just)]; if (p) return { view: 'spot', p, why: 'New project · ' + o.time(just), auto: true }; }
  const m = (now - start!) / 60000, show = EVENT.showAt ?? 60;
  if (!w.hidden && m >= show && m < show + 0.5) return { view: 'chart', p: null, why: '', auto: true };
  /* a new leader: the last minute the lead changed hands, read from the chart's own lines */
  if (!w.hidden && leader) {
    const at = leadChange(r.chart.series, show), since = at === null ? -1 : now - (start! + at * 60000);
    if (since >= 0 && since < LEAD) return { view: 'spot', p: leader, why: 'New leader', auto: true };
  }
  const turn: Shot['view'][] = w.hidden ? ['overview', 'ranking'] : ['overview', 'chart', 'ranking'];
  return { view: turn[Math.floor(now / HOLD) % turn.length], p: null, why: '', auto: true };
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

export function Live(p: P) {
  const shot = direct({ world: p.world, ranked: p.ranked, now: p.now, start: sec(p.city.build_start), set: p.live, pick: p.pick, pickAt: p.pickAt, time: (ms) => placeTime(p.city, ms) });
  const V = shot.view === 'chart' ? ChartView : shot.view === 'ranking' ? RankingView : shot.view === 'spot' && shot.p ? SpotView : Overview;
  /* a view leaves before the next comes in (a cut read as a blink): a quiet fade, half the enter */
  const t = wallTimes();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div className="v3-live-v" data-view={shot.view} key={shot.view + (shot.p ? ':' + shot.p.id : '')} exit={{ opacity: 0, transition: { ...t.exit, duration: t.enter.duration! * 0.5 } }}><V p={p} shot={shot} /></m.div>
    </AnimatePresence>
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
      {hasVote(ev) ? <span>{done ? 'Final votes' : w.hidden ? 'Votes show at ' + (showsAt ?? 'minute ' + show) : 'Votes are live'}</span> : null}
      <span>{done ? 'Closed ' : 'Closes '}{placeTime(c, end)}</span>
    </div>
  );
}
function Overview({ p }: { p: P }) {
  return (
    <div className="v3-sc v3-live">
      <div className="v3-live-l">
        <Clock p={p} />
        <Facts p={p} />
        <Chart p={p} />
      </div>
      <div className="v3-live-r">
        <Standings p={p} />
      </div>
    </div>
  );
}

function ChartView({ p }: { p: P }) {
  const hidden = isHidden(p), top = hidden ? [] : p.ranked.ranking.slice(0, EVENT.finalists);
  return (
    <div className="v3-sc v3-cv">
      <div className="v3-cv-h"><p className="v3-l"><span className="v3-dot v3-dot-on" aria-hidden="true" />Votes over time</p>{p.city.build_start && p.world.phase !== 'done' ? <p className="v3-l v3-num">{clock(p.world.left)} left</p> : null}</div>
      <div className="v3-cv-b">
        <Chart p={p} wide />
        <div className="v3-cv-side">
        <ol className="v3-cv-legend">
          <AnimatePresence initial={false} mode="popLayout">
          {top.map((r, i) => (
            <m.li key={r.p.id} {...moving(wallTimes(), top.map((x) => x.p.id).join(','))} style={{ ['--lane' as string]: lane(i + 1) }}>
              <Clip p={r.p} />
              <span className="v3-cv-n"><b className="v3-num">{r.tie ? '=' : i + 1}</b><Fav p={r.p} /><span>{r.p.name}</span></span>
              <span className="v3-cv-v v3-num">{r.v}<span className="v3-dim"> {r.v === 1 ? 'vote' : 'votes'}</span></span>
            </m.li>
          ))}
          </AnimatePresence>
          {hidden ? <li className="v3-cv-wait"><p className="v3-b v3-dim">The lines show at minute {EVENT.showAt}.</p></li> : null}
        </ol>
        </div>
      </div>
    </div>
  );
}

function RankingView({ p }: { p: P }) {
  const hidden = isHidden(p), fin = EVENT.finalists;
  const rows = hidden
    ? p.world.arrivals.slice(0, 6).map((a) => ({ p: a.p, v: null as number | null, at: a.at as number | null, tie: false }))
    : p.ranked.ranking.slice(0, 6).map((r) => ({ p: r.p, v: r.v as number | null, at: null as number | null, tie: r.tie }));
  return (
    <div className="v3-sc v3-rv">
      <div className="v3-cv-h"><p className="v3-l">{hidden ? 'Newest projects' : 'Ranking'}<span className="v3-dim">{' · ' + (hidden ? 'vote numbers at minute ' + EVENT.showAt : 'the top ' + fin + ' show their project at the end')}</span></p></div>
      <ol className="v3-rv-l" data-hidden={hidden ? '' : undefined}>
        <AnimatePresence initial={false} mode="popLayout">
        {rows.map((r, i) => (
          <m.li key={r.p.id} {...moving(wallTimes(), rows.map((x) => x.p.id).join(','), false)} data-pid={r.p.id} data-cut={!hidden && i === fin - 1 ? '' : undefined} data-out={!hidden && i >= fin ? '' : undefined}>
            {!hidden ? <span className="v3-rv-p v3-num" style={{ color: i < fin ? lane(i + 1) : undefined }}>{r.tie ? '=' : i + 1}</span> : null}
            <Clip p={r.p} />
            <span className="v3-rv-n"><span className="v3-rv-name"><Fav p={r.p} /><span className="v3-trunc">{r.p.name}</span></span><span className="v3-rv-m">@{r.p.handle}{productNames(r.p.products).length ? ' · ' + productNames(r.p.products).join(', ') : ''}</span></span>
            <span className="v3-rv-v v3-num">{r.v !== null ? r.v : r.at ? placeTime(p.city, r.at) : ''}</span>
          </m.li>
        ))}
        </AnimatePresence>
        {!rows.length ? <li className="v3-rv-0"><p className="v3-b v3-dim">No entries yet.</p></li> : null}
      </ol>
    </div>
  );
}

function SpotView({ p, shot }: { p: P; shot: Shot }) {
  const e = shot.p!, hidden = isHidden(p), k = p.ranked.ranking.findIndex((r) => r.p.id === e.id), r = k >= 0 ? p.ranked.ranking[k] : null;
  const products = productNames(e.products), reacts = hidden ? [] : REACTS.filter(([key]) => (e.reacts?.[key] ?? 0) > 0);
  return (
    <div className="v3-sc v3-spot-v">
      <Clip p={e} className="v3-spot-clip" />
      <div className="v3-spot-t">
        <p className="v3-l"><span className="v3-dot v3-dot-on" aria-hidden="true" />{shot.why}</p>
        <h1 className={e.name.length > 18 ? 'v3-h' : 'v3-d v3-spot-n'}>{e.name}</h1>
        <p className="v3-handle"><Fav p={e} />@{e.handle}</p>
        {e.pitch ? <p className="v3-b">{e.pitch}</p> : null}
        {products.length ? <div className="v3-cells v3-spot-pr">{products.map((x) => <span key={x}>{x}</span>)}</div> : null}
        {!hidden && r ? <p className="v3-b v3-spot-vn"><b className="v3-ink v3-num">{r.v}</b> {r.v === 1 ? 'vote' : 'votes'} · <span style={{ color: k < EVENT.finalists ? lane(k + 1) : undefined }}>{ordinal(k + 1)}</span></p> : null}
        {reacts.length ? <p className="v3-reacts">{reacts.map(([key, emoji, word]) => <span key={key} aria-label={word + ', ' + e.reacts![key]}>{emoji}<b className="v3-num">{e.reacts![key]}</b></span>)}</p> : null}
      </div>
    </div>
  );
}
const ordinal = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const isHidden = (p: P) => (p.world.hidden && p.world.phase !== 'done') || !p.city.build_start;

/* ---------------- the chart ---------------- */

/* the chart on the frames' timeline: a fixed 0–M axis, the clock's progress in green along it */
const VH = 420, Y0 = 46, Y1 = 330;
function Chart({ p, wide = false }: { p: P; wide?: boolean }) {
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
  }, [w.times, c.build_start, M, X1]);
  const [top, step] = scaleOf(r.chart.max), y = (v: number) => Y1 - (v / top) * (Y1 - Y0);
  const grid: number[] = []; for (let g = step; g <= top; g += step) grid.push(g);
  const series = hidden ? [] : r.chart.series.slice(0, 7);
  const ends = labelEnds(series.slice(0, EVENT.finalists), y);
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
function labelEnds(top: Series[], y: (v: number) => number) {
  const out = top.map((s) => { const last = s.pts[s.pts.length - 1] ?? [0, 0]; return { s, m: last[0], y: y(last[1]) }; }).sort((a, b) => a.y - b.y);
  for (let i = 1; i < out.length; i++) if (out[i].y - out[i - 1].y < 34) out[i].y = out[i - 1].y + 34;
  return out;
}

/* the standings: the top six with the cut after the finalists; while the counts hide, the latest five in */
function Standings({ p }: { p: P }) {
  const r = p.ranked, hidden = isHidden(p), fin = EVENT.finalists;
  if (hidden || !r.ranking.length) {
    const rows = p.world.arrivals.slice(0, 9);
    return (
      <aside className="v3-stand" aria-label="Latest entries">
        <p className="v3-l">Newest projects</p>
        <ol className="v3-stand-pics"><AnimatePresence initial={false} mode="popLayout">{rows.map((a) => <m.li key={a.p.id} {...moving(wallTimes(), rows.map((x) => x.p.id).join(','))} data-plain=""><Clip p={a.p} /><span className="v3-stand-n"><Fav p={a.p} /><span className="v3-trunc">{a.p.name}</span></span><span className="v3-stand-v v3-num">{placeTime(p.city, a.at)}</span></m.li>)}</AnimatePresence></ol>
        {!rows.length ? <p className="v3-b v3-dim">No entries yet.</p> : null}
      </aside>
    );
  }
  /* nine rows; eight when a tie note sits under them, so the note stays above the foot band */
  const shown = r.tieNote ? 8 : 9;
  return (
    <aside className="v3-stand" aria-label="Ranking">
      <p className="v3-l">Ranking</p>
      <ol>
        <AnimatePresence initial={false} mode="popLayout">
        {r.ranking.slice(0, shown).map((x, i) => (
          <m.li key={x.p.id} {...moving(wallTimes(), r.ranking.slice(0, shown).map((y) => y.p.id).join(','))} data-lead={i === 0 ? '' : undefined} data-cut={i === fin - 1 ? '' : undefined} data-out={i >= fin ? '' : undefined}>
            <span className="v3-stand-p v3-num" style={{ color: i < fin ? lane(i + 1) : undefined }}>{x.tie ? '=' : i + 1}</span>
            <span className="v3-stand-n"><Fav p={x.p} /><span className="v3-trunc">{x.p.name}</span></span>
            <span className="v3-stand-v v3-num">{x.v}</span>
          </m.li>
        ))}
        </AnimatePresence>
      </ol>
      {r.tieNote ? <p className="v3-l v3-stand-f">{r.tieNote}</p> : null}
    </aside>
  );
}
