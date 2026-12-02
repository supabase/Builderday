'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { MONO } from '@/components/wheel/config';
import type { CityWorld, Row } from '@/lib/city';
import { hhmm, ord, plural } from '@/lib/format';
import { votesAtMin } from '@/lib/day-data';
import { Peek } from './peek';
import { Picture } from '@/components/pictures/picture';
import { tokMs } from '@/components/shared/motion';
import { dotsOf, isDots, layoutChart, stepCells, type Arr, type Chart, type ChartCfg, type Ink, type Trace } from './vote-chart';

/* The vote chart on a canvas, in the globe's place: the grid from vote-chart.ts, painted when the city's world, the
   size or the config change, and never between. Pointing at a line or a name lights that entry and dims the rest; a
   press opens its project. Spot (the default): the pointer picks the line nearest it at its minute, that line is drawn
   again whole on top and everything else fades, and a crosshair at the minute reads its votes and place then. The first paint prints column by column once per visit (as the globe prints its rows);
   under reduced motion it is simply there. A list of the same entries sits under it for screen readers. */

const cssVar = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const monoFont = () => MONO.geist.replace(/var\((--[\w-]+)\)/g, (_m, v: string) => cssVar(v) || 'monospace');
const RM = '(prefers-reduced-motion: reduce)';
const useReduced = () => useSyncExternalStore((f) => { const m = window.matchMedia(RM); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => window.matchMedia(RM).matches, () => false);
const PHONE = 640;

/* reveal: a number that goes up when the city's counts have just shown (the tape handed over to this chart); each new
   value prints the chart again from the left, slower than the first print, with the ranking's reveal, and the top three
   cards come in once the lines reach them */
export function VoteChart({ W, W10, cfg, show, reveal = 0 }: { W: CityWorld; W10: CityWorld; cfg: ChartCfg; show: (r: Row) => void; reveal?: number }) {
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), reduced = useReduced();
  const [size, setSize] = useState({ w: 0, h: 0 }), [hot, setHot] = useState<number | null>(null), [col, setCol] = useState<number | null>(null), [tip, setTip] = useState<Arr | null>(null);
  const prog = useRef(1), frame = useRef(false), played = useRef(0), [sweep, setSweep] = useState(reveal > 0 && !reduced);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const phone = size.w > 0 && typeof window !== 'undefined' && window.innerWidth <= PHONE;
  const ch = cfg.cell, cw = Math.round(ch * 0.62 * 10) / 10;
  const chart: Chart | null = useMemo(() => {
    if (!size.w || !size.h) return null;
    return layoutChart(W, W10, cfg, Math.max(24, Math.floor(size.w / cw)), Math.max(10, Math.floor(size.h / (ch * 1.15))), phone);
  }, [W, W10, cfg, size, cw, ch, phone]);

  const spot = cfg.hover === 'spot' && hot != null, cross = cfg.readout === 'cross';
  const pick = hot == null ? null : chart?.traces?.find((t) => t.id === hot) ?? null;
  /* the picked column within a trace: the pointer's, or its last when pointing at a label */
  const jAt = (t: Trace) => Math.max(0, Math.min(t.ys.length - 1, col == null || chart?.c0 == null ? t.ys.length - 1 : col - chart.c0));
  /* paint */
  const paint = useRef<() => void>(() => {});
  useEffect(() => { paint.current = () => {
    const el = cv.current; if (!el || !chart) return;
    const ctx = el.getContext('2d'); if (!ctx) return;
    const ratio = Math.min(devicePixelRatio || 1, 2), w = Math.round(size.w * ratio), h = Math.round(size.h * ratio);
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, size.w, size.h);
    ctx.font = `500 ${ch}px ${monoFont()}`; ctx.textBaseline = 'middle';
    const ink = cssVar('--pf-ink') || '#ededea', green = cssVar('--green') || '#3ecf8e', muted = cssVar('--pf-muted') || '#8b8c88';
    const colour: Record<Ink, string> = { lead: green, top: ink, you: ink, rest: muted, faint: muted, mark: muted, hatch: muted };
    const alpha: Record<Ink, number> = { lead: 1, top: 1, you: 1, rest: cfg.dim, faint: 0.55, mark: 0.85, hatch: 0.2 };
    /* a dot cell: its grid's dots as small squares, centred in their quarter of the cell */
    /* snapped to device pixels, so a flat run reads as one even row of dots */
    const rh = ch * 1.15, snap = (v: number) => Math.round(v * ratio) / ratio, ds = Math.max(1 / ratio, snap(cfg.dot * Math.min(cw / 2, rh / 4)));
    const glyph = (c: string, x: number, y: number) => {
      if (!isDots(c)) { ctx.fillText(c, x * cw, y * rh + rh / 2); return; }
      for (const [dx, dy] of dotsOf(c)) ctx.fillRect(snap(x * cw + (dx + 0.5) * (cw / 2) - ds / 2), snap(y * rh + (dy + 0.5) * (rh / 4) - ds / 2), ds, ds);
    };
    const upto = chart.plotX0 + Math.ceil((chart.cols - chart.plotX0) * prog.current);
    /* how: the hairline grid under the cells (no band over the hidden stretch: owner, 2026-11-30) */
    const D = chart.deco, LANES = [green, '#8da4e1', '#d8d8d2', '#8b8c88', '#6d6e6b', '#4a4b49'];
    const hair = (v: number) => (Math.round(v * ratio) + 0.5) / ratio;
    if (D) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, (upto + 1) * cw, size.h); ctx.clip();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#3a3b3b'; ctx.lineWidth = 1 / ratio;
      for (const g of D.grid) { ctx.beginPath(); ctx.moveTo(chart.plotX0 * cw, hair(g * rh)); ctx.lineTo((chart.plotX1 + 1) * cw, hair(g * rh)); ctx.stroke(); }
      ctx.restore();
    }
    /* spot: the picked line's own cells, drawn last and whole; nothing under them is painted */
    const tr = spot ? pick : null, own: { x: number; y: number; ch: string; g?: boolean }[] = tr ? tr.own ?? stepCells(chart.c0!, tr.ys) : [], under = new Set(own.map((q) => q.y * chart.cols + q.x));
    const j = tr ? jAt(tr) : -1, cx = tr && cross ? chart.c0! + j : -1;
    for (let y = 0; y < chart.rows; y++) for (let x = 0; x < chart.cols; x++) {
      const i = y * chart.cols + x, c = chart.cells[i]; if (!c || (x > upto && !(frame.current && x <= chart.plotX1 + 1 && (y < (chart.top ?? 0) || y > (chart.plotY1 ?? chart.rows) || x < chart.plotX0))) || under.has(i)) continue;
      if (x === cx && y >= chart.top! && y <= chart.plotY1! && c.id !== hot) continue;
      /* other entries' dots in a crossing, under this cell's own */
      for (const u of c.under ?? []) {
        const ul = hot == null || u.id == null || u.id === hot;
        ctx.globalAlpha = (ul ? alpha[u.ink] : spot ? cfg.fade : Math.min(alpha[u.ink], 0.18)) * (u.g ? cfg.ghost : 1);
        ctx.fillStyle = colour[u.ink]; glyph(u.ch, x, y);
      }
      const lit = hot == null || c.id == null || c.id === hot;
      ctx.globalAlpha = (lit ? alpha[c.ink] : spot ? cfg.fade : Math.min(alpha[c.ink], 0.18)) * (c.g ? cfg.ghost : 1);
      ctx.fillStyle = hot != null && c.id === hot && c.ink === 'rest' ? ink : colour[c.ink];
      glyph(c.ch, x, y);
    }
    if (D) {
      /* how: every line a stroke in its lane's colour (1st green, 2nd blue, 3rd light, the rest greys), the hidden
         stretch at 0.75; the picked line last and a little heavier; then the live line and now */
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, (upto + 1) * cw, size.h); ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const laneOf = (t: Trace) => (t.ink === 'you' ? ink : LANES[Math.min(t.k, LANES.length - 1)]);
      const stroke = (pts: [number, number][], a: number, b: number) => { if (b - a < 1) return; ctx.beginPath(); for (let q = a; q <= b; q++) { const [px, py] = pts[q]; if (q === a) ctx.moveTo(px * cw, py * rh); else ctx.lineTo(px * cw, py * rh); } ctx.stroke(); };
      const T = (chart.traces ?? []).slice().sort((p, q) => q.k - p.k);
      for (const t of [...T.filter((q) => q.id !== hot), ...T.filter((q) => q.id === hot)]) {
        const pts = t.pts ?? []; if (pts.length < 2) continue;
        const lit = hot == null || t.id === hot, base = lit ? 1 : spot ? cfg.fade : 0.18, gi = Math.min(t.gi ?? 0, pts.length - 1);
        ctx.strokeStyle = laneOf(t); ctx.lineWidth = (t.k === 0 ? 2.2 : t.k < 3 ? 1.6 : 1.2) + (hot === t.id ? 0.6 : 0);
        ctx.globalAlpha = base * 0.75; stroke(pts, 0, gi);
        ctx.globalAlpha = base; stroke(pts, gi, pts.length - 1);
      }
      /* the frame (the ruler, the Live line) stands whole while a reveal prints the lines in; the tape drew it the same */
      if (frame.current) { ctx.restore(); ctx.save(); }
      /* the ruler: a hairline with short ticks every 15 minutes */
      if (D.ruler) {
        const r = D.ruler, y = hair(r.y * rh - rh / 2 + 2); ctx.globalAlpha = 1; ctx.strokeStyle = '#3a3b3b'; ctx.lineWidth = 1 / ratio;
        ctx.beginPath(); ctx.moveTo(r.x0 * cw, y); ctx.lineTo(r.x1 * cw, y); for (const t of r.ticks) { ctx.moveTo(hair(t * cw), y); ctx.lineTo(hair(t * cw), y + 4); } ctx.stroke();
      }
      ctx.lineWidth = 0.8;
      if (D.live != null) { ctx.globalAlpha = 1; ctx.strokeStyle = green; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(hair(D.live * cw), D.y0 * rh); ctx.lineTo(hair(D.live * cw), D.y1 * rh); ctx.stroke(); ctx.setLineDash([]); }
      if (D.now != null) { ctx.globalAlpha = 0.6; ctx.strokeStyle = ink; ctx.beginPath(); ctx.moveTo(hair(D.now * cw), D.y0 * rh); ctx.lineTo(hair(D.now * cw), D.y1 * rh); ctx.stroke(); }
      ctx.restore(); ctx.globalAlpha = 1;
    }
    if (tr) {
      ctx.fillStyle = tr.ink === 'lead' ? green : ink;
      for (const q of own) if (q.x <= upto) { ctx.globalAlpha = q.g ? Math.max(cfg.ghost, 0.55) : 1; glyph(q.ch, q.x, q.y); }
      ctx.globalAlpha = 1;
      if (cx >= 0) {
        /* the crosshair: a dotted rule down the minute, the line's point on it */
        ctx.globalAlpha = 0.6; ctx.fillStyle = muted;
        for (let y = chart.top!; y <= chart.plotY1!; y++) if (y !== tr.ys[j] || tr.sy || tr.yf) ctx.fillText('┊', cx * cw, y * rh + rh / 2);
        ctx.globalAlpha = 1; ctx.fillStyle = tr.ink === 'lead' ? green : D ? LANES[Math.min(tr.k, LANES.length - 1)] : ink; const sy = tr.sy?.[j], yf = tr.yf?.[j];
        if (yf != null && yf >= 0) { ctx.beginPath(); ctx.arc((cx + 0.5) * cw, yf * rh, 3.5, 0, Math.PI * 2); ctx.fill(); }
        else if (sy != null && sy >= 0) { const r = Math.max(2.5, ds * 1.6); ctx.beginPath(); ctx.arc(cx * cw + cw / 2, (sy >> 2) * rh + ((sy & 3) + 0.5) * (rh / 4), r, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillText('●', cx * cw, tr.ys[j] * rh + rh / 2);
      }
    }
    ctx.globalAlpha = 1;
  }; });
  useEffect(() => { paint.current(); }, [chart, hot, col]);

  /* the print, once per visit per city; and again, slower, each time the counts are uncovered (reveal) */
  useEffect(() => {
    if (!chart || reduced) return;
    /* forced only for a reveal not yet played: a later run of this effect (a knob, the city) prints as usual */
    const key = 'hackday-vote-chart-' + W.city.id, forced = reveal > played.current, before = played.current;
    played.current = reveal;
    const dur = forced ? Math.round((tokMs('--dur-air-reveal') || 1600) * 0.6) : cfg.print;
    if (!dur) return;
    try { if (!forced && sessionStorage.getItem(key) === '1') return; sessionStorage.setItem(key, '1'); } catch { if (!forced) return; }
    let raf = 0, t0 = 0, off: ReturnType<typeof setTimeout> | undefined;
    /* the cards' entrance is keyed to data-sweep: on from the first frame until the last card has landed */
    const tick = (now: number) => { if (!t0 && forced) { setSweep(true); off = setTimeout(() => setSweep(false), dur + 700); } t0 ||= now; const p = Math.min(1, (now - t0) / dur); prog.current = 1 - Math.pow(1 - p, 2); paint.current(); if (p < 1) raf = requestAnimationFrame(tick); };
    frame.current = forced; prog.current = 0; paint.current(); raf = requestAnimationFrame(tick);
    /* cut short (a re-run before it ends): the reveal stays owed, so the next run plays it */
    return () => { cancelAnimationFrame(raf); clearTimeout(off); setSweep(false); if (forced && prog.current < 1) played.current = before; frame.current = false; prog.current = 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!chart, W.city.id, cfg.print, reduced, reveal]);

  /* what the pointer picks: in the plot (spot) the line nearest it at its minute, within `snap` rows (ties to the higher
     place); on the labels, that row; else the entry of the cell under it */
  const at = (e: React.PointerEvent | React.MouseEvent): { id: number | null; col: number | null; arr?: Arr } => {
    if (!chart || !box.current) return { id: null, col: null };
    const r = box.current.getBoundingClientRect(), fx = (e.clientX - r.left) / cw, fy = (e.clientY - r.top) / (ch * 1.15), x = Math.floor(fx), y = Math.floor(fy);
    /* an arrival's dot: the nearest within a cell, so even a dense stack can be read one by one */
    if (chart.arr?.length && y > (chart.plotY1 ?? chart.rows) && x < chart.plotX1) {
      let best: Arr | null = null, bd = Infinity;
      for (const q of chart.arr) { const d = Math.hypot((q.x - fx) * cw, (q.y - fy) * ch * 1.15); if (d < bd) { bd = d; best = q; } }
      if (best && Math.abs(best.x - fx) * cw <= Math.max(10, cw * 1.5)) return { id: best.id, col: null, arr: best };
    }
    if (x >= chart.plotX1) { const h = chart.hits.find((q) => y >= q.y0 && y <= q.y1); return { id: h ? h.id : null, col: null }; }
    const T = chart.traces ?? [];
    if (cfg.hover === 'spot' && T.length && chart.c0 != null && x >= chart.plotX0 && y >= (chart.top ?? 0) && y <= (chart.plotY1 ?? chart.rows)) {
      const len = Math.max(...T.map((t) => t.ys.length)), jj = Math.max(0, Math.min(len - 1, x - chart.c0));
      let best: Trace | null = null, bd = Infinity;
      for (const t of T) { const ty = t.ys[Math.min(jj, t.ys.length - 1)]; if (ty == null || ty < 0) continue; const d = Math.abs(ty - y); if (d < bd || (d === bd && best && t.k < best.k)) { best = t; bd = d; } }
      if (best && bd <= cfg.snap) return { id: best.id, col: chart.c0 + jj };
      return { id: null, col: null };
    }
    const cell = chart.cells[y * chart.cols + x];
    return { id: cell?.id ?? null, col: null };
  };
  /* the readout: the minute, its votes, and its place among everyone in at that minute */
  const read = (() => {
    if (tip || !spot || !cross || !pick || !chart || chart.c0 == null || !pick.ys.length) return null;
    const j = jAt(pick), y = pick.ys[j]; if (y < 0) return null;
    const c = chart.c0 + j, m = Math.min(W.now, chart.t0! + ((c - chart.plotX0) / Math.max(4, chart.plotX1 - chart.plotX0)) * (chart.t1! - chart.t0!));
    const v = pick.vs[j], me = W.rows.find((o) => o.p.id === pick.id);
    let place = 1; for (const o of W.arrived) { if (o === me || o.arrive > m) continue; const ov = votesAtMin(o.r, W.x, m); if (ov > v || (ov === v && me && o.k < me.k)) place++; }
    /* the box goes where the line is not: a count only rises, so the line runs below-left and above-right of its point;
       left of the point the box sits above it, right of it below (and left when below would leave the plot) */
    const right = c > (chart.plotX0 + chart.plotX1) / 2 || y + 5 > chart.plotY1!;
    return { c, y, m, v, place, right, name: me?.p.name ?? '' };
  })();
  const rowOf = (id: number | null) => (id == null ? null : W.rows.find((o) => o.p.id === id) ?? null);
  const list = (W.hidden ? W.arrived.slice().sort((p, q) => q.arrive - p.arrive) : W.ranked).slice(0, phone ? cfg.nPhone : cfg.n);
  return (
    <div className="oa-chart-panel" data-look={cfg.look}>
    <div className="oa-chart" ref={box} data-look={cfg.look} data-hot={hot == null ? undefined : ''} data-sweep={sweep ? '' : undefined}
      onPointerMove={(e) => { if (e.pointerType === 'touch') return; const q = at(e); setHot(q.id); setCol(q.col); setTip(q.arr ?? null); }} onPointerLeave={() => { setHot(null); setCol(null); setTip(null); }}
      onClick={(e) => { const o = rowOf(at(e).id); if (o) show(o); }} style={{ cursor: hot != null ? 'pointer' : undefined }}>
      <canvas ref={cv} role="img" aria-label={chart?.label ?? 'Votes over time in ' + W.city.name} />
      {read ? (
        <p className="oa-read" aria-hidden="true" data-side={read.right ? 'left' : 'right'}
          style={{ top: read.right ? Math.max(0, (read.y - 4.6) * ch * 1.15) : (read.y + 1) * ch * 1.15, left: read.right ? undefined : (read.c + 1.5) * cw, right: read.right ? size.w - (read.c - 0.5) * cw : undefined }}>
          <span className="oa-read-t">{hhmm(read.m + W.off)}</span>
          <span className="oa-read-n">{read.name}</span>
          <span className="oa-read-v"><b>{read.v}</b> votes · {ord(read.place)}</span>
        </p>
      ) : null}
      {tip ? (() => {
        /* the arrival's tooltip: when it came in, the project, and its votes and place once the counts show */
        const o = rowOf(tip.id); if (!o) return null;
        const right = tip.x > ((chart?.plotX0 ?? 0) + (chart?.plotX1 ?? 0)) / 2;
        return (
          <Peek o={o} W={W} cls="oa-chart-peek" style={{ ...(tip.y * ch * 1.15 > 320 ? { top: (tip.y - 0.6) * ch * 1.15, transform: 'translateY(-100%)' } : { top: (tip.y + 1.2) * ch * 1.15 }), left: right ? undefined : tip.x * cw + 6, right: right ? size.w - tip.x * cw + 6 : undefined }}
            />
        );
      })() : null}
      {chart?.chips?.map((q) => {
        const o = rowOf(q.id); if (!o) return null;
        const was = W10.ranked.find((r) => r.p.id === q.id)?.v, d = W.voting && was != null && o.v > was ? o.v - was : 0;
        return (
          <button key={q.id} type="button" className="oa-chip" data-k={q.k} data-dim={hot != null && hot !== q.id ? '' : undefined} tabIndex={-1} aria-hidden="true"
            style={{ top: (q.y - 0.85) * ch * 1.15, left: (chart.plotX1 + 2) * cw, height: 2.7 * ch * 1.15, ['--k-i' as string]: q.k }} onClick={(e) => { e.stopPropagation(); show(o); }}>
            <Picture p={o.p} cls="oa-chip-pic" />
            <span className="oa-chip-k">{q.k + 1}</span>
            <span className="oa-chip-n">{o.p.name}</span>
            <span className="oa-chip-v">{o.votes ?? o.v}{d ? <i> +{d}</i> : null}</span>
          </button>
        );
      })}
      <ol className="sr-only">
        {list.map((o, k) => <li key={o.p.id}><button type="button" onClick={() => show(o)} onFocus={() => setHot(o.p.id)} onBlur={() => setHot(null)}>{W.hidden ? '' : ord(k + 1) + ', '}{o.p.name}{o.votes == null ? '' : ', ' + plural(o.votes, 'vote')}</button></li>)}
      </ol>
    </div>
    </div>
  );
}
