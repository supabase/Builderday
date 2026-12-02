'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MONO } from '@/components/wheel/config';
import { useSecond, type DayClock } from '@/components/board/clock';
import type { CityWorld } from '@/lib/city';
import { minOfVote } from '@/lib/day-data';
import { hhmm } from '@/lib/format';
import { calmMarks, chartFrame, type ChartCfg } from './vote-chart';
import { Peek } from './peek';
import type { Row } from '@/lib/city';

/* The vote tape: while a city's counts hide (its first hour), the chart's place shows that people are voting without
   saying for what. It is drawn on the chart's own frame (chartFrame), as the chart will stand once counts show: the same
   ruler and times, the dashed Live line at the minute counts show, the arrivals as dots in the same strip. Inside it:
   the votes cast so far as one number, the votes of each minute as a light histogram of dots up to the now line, and a
   tape of typed lines in the label column, newest on top, where the names stand once counts show. Nothing here is a
   count for an entry: a vote line never names one. Pure inputs: the city's world and the second. */

type Ev = { t: number; kind: 'vote' | 'entry'; n: number; name?: string };

const cssVar = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const monoFont = () => MONO.geist.replace(/var\((--[\w-]+)\)/g, (_m, v: string) => cssVar(v) || 'monospace');
const hms = (min: number) => { const t = (((Math.floor(min * 60)) % 86400) + 86400) % 86400; return [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
const fmt = (n: number) => n.toLocaleString('en-US');
const PHONE = 640;

export function VoteTape({ W, clock, first, cfg }: { W: CityWorld; clock: DayClock; first: number; cfg: ChartCfg }) {
  const s = useSecond(clock, first) / 60;
  const x = W.x, until = W.showAt ?? x.end;
  /* every vote that lands before the counts show, and every entry, by time (minutes, the model's scale) */
  const evs = useMemo(() => {
    const out: Ev[] = [];
    for (const o of W.rows) {
      out.push({ t: o.arrive, kind: 'entry', n: 0, name: o.p.name });
      /* a live day sends no count while hidden, only when each vote landed (W.cast); the sample day knows the counts */
      if (W.cast) continue;
      const total = o.r.votes;
      for (let n = 1; n <= total; n++) { const t = minOfVote(o.r, x, n); if (t >= until) break; out.push({ t, kind: 'vote', n: 0 }); }
    }
    if (W.cast) for (const t of W.cast) if (t < until) out.push({ t, kind: 'vote', n: 0 });
    out.sort((a, b) => a.t - b.t);
    let v = 0, e = 0;
    for (const ev of out) ev.n = ev.kind === 'vote' ? ++v : ++e;
    return out;
  }, [W.rows, W.cast, x, until]);
  /* how far the tape has got: the last event at or before now */
  let upto = 0; { let lo = 0, hi = evs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (evs[m].t <= s) lo = m + 1; else hi = m; } upto = lo; }
  const shown = evs.slice(0, upto);
  const cast = shown.reduce((a, e) => (e.kind === 'vote' ? e.n : a), 0);
  const entries = shown.reduce((a, e) => (e.kind === 'entry' ? e.n : a), 0);
  const lastMin = shown.filter((e) => e.kind === 'vote' && e.t > s - 1).length;

  /* the frame: the chart's, at the box's size */
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), big = useRef<HTMLParagraphElement>(null), [size, setSize] = useState({ w: 0, h: 0, bigB: 0 });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => { const b = big.current; setSize({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight), bigB: b ? Math.round(b.offsetTop + b.offsetHeight) : 0 }); });
    ro.observe(el); if (big.current) ro.observe(big.current);
    return () => ro.disconnect();
  }, []);
  const ch = cfg.cell, cw = Math.round(ch * 0.62 * 10) / 10, rh = ch * 1.15;
  const phone = size.w > 0 && typeof window !== 'undefined' && window.innerWidth <= PHONE;
  const cols = Math.max(24, Math.floor(size.w / cw)), rows = Math.max(10, Math.floor(size.h / rh));
  const F = useMemo(() => chartFrame(W, cfg, cols, rows, phone, false), [W, cfg, cols, rows, phone]);
  /* the typed lines fit the label column, from the plot's top to the arrivals strip */
  const fitLines = Math.max(0, Math.min(cfg.tapeLines, Math.floor(((F.stripY - F.top) * rh) / 24)));
  const tape = shown.slice(-fitLines).reverse();

  /* votes per sub-column (the chart's dot grid: two a cell), up to now */
  const subOf = (t: number) => Math.round(F.plotX0 * 2 + ((t - F.a) / (F.end - F.a)) * F.plotW * 2);
  const per = new Map<number, number>();
  for (const e of shown) if (e.kind === 'vote') { const k = subOf(e.t); per.set(k, (per.get(k) ?? 0) + 1); }
  const perKey = [...per].join(';'), nowSub = subOf(Math.min(s, until));
  const arrKey = W.arrived.filter((o) => o.arrive <= s).map((o) => o.p.id).join(',');

  useEffect(() => {
    const el = cv.current; if (!el || !size.w || !size.h) return;
    const ctx = el.getContext('2d'); if (!ctx) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    el.width = Math.round(size.w * ratio); el.height = Math.round(size.h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, size.w, size.h);
    const ink = cssVar('--pf-ink') || '#ededea', green = cssVar('--green') || '#3ecf8e', muted = cssVar('--pf-muted') || '#8b8c88';
    ctx.font = `500 ${ch}px ${monoFont()}`; ctx.textBaseline = 'middle';
    const snap = (v: number) => Math.round(v * ratio) / ratio, hair = (v: number) => (Math.round(v * ratio) + 0.5) / ratio;
    const text = (cx: number, cy: number, w: string, fill: string, a: number) => { ctx.globalAlpha = a; ctx.fillStyle = fill; for (let i = 0; i < w.length; i++) if (w[i] !== ' ') ctx.fillText(w[i], (cx + i) * cw, cy * rh + rh / 2); };
    const ds = Math.max(1 / ratio, snap(cfg.dot * Math.min(cw / 2, rh / 4)));
    const dot = (sx: number, sy: number) => ctx.fillRect(snap((sx >> 1) * cw + ((sx & 1) + 0.5) * (cw / 2) - ds / 2), snap((sy >> 2) * rh + ((sy & 3) + 0.5) * (rh / 4) - ds / 2), ds, ds);

    /* the ruler: the chart's hairline, ticks every 15 minutes, times every 30 */
    const ry = hair(F.rulerY * rh + 2);
    ctx.globalAlpha = 1; ctx.strokeStyle = '#3a3b3b'; ctx.lineWidth = 1 / ratio; ctx.beginPath();
    ctx.moveTo(F.plotX0 * cw, ry); ctx.lineTo((F.plotX1 + 1) * cw, ry);
    for (const t of F.ticks) { ctx.moveTo(hair(t * cw), ry); ctx.lineTo(hair(t * cw), ry + 4); }
    ctx.stroke();
    for (const q of calmMarks(W, F)) text(q.cx, F.rulerY + 1, q.s, muted, 0.55);

    /* the minute counts show: the dashed Live line and its words, where the chart puts them */
    const y0 = (F.top - 0.4) * rh, y1 = (F.plotY1 + 1) * rh;
    if (until >= F.a && until <= F.end && until > W.publicAt) {
      const lc = F.minCol(until);
      /* "Live" right of the line, never across the now line (as the chart puts it) */
      const nc = F.minCol(s), lx = nc >= lc + 1 && nc <= lc + 6 && nc + 2 + 4 <= F.plotX1 + 1 ? nc + 2 : lc + 2;
      text(lx, F.top - 1, 'Live', green, 1);
      const w = 'Hidden till ' + hhmm(until + W.off);
      if (lc - F.plotX0 > w.length + 1) text(F.plotX0, F.top - 1, w, muted, 0.85); else if (lc - F.plotX0 > 7) text(F.plotX0, F.top - 1, 'Hidden', muted, 0.85);
      ctx.globalAlpha = 1; ctx.strokeStyle = green; ctx.lineWidth = 0.8; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(hair(F.fcol(until) * cw), y0); ctx.lineTo(hair(F.fcol(until) * cw), y1); ctx.stroke(); ctx.setLineDash([]);
    }
    /* now */
    if (s < until) { ctx.globalAlpha = 0.6; ctx.strokeStyle = ink; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(hair(F.fcol(s) * cw), y0); ctx.lineTo(hair(F.fcol(s) * cw), y1); ctx.stroke(); }

    /* the votes of each moment: dots stacked from the plot's foot, scaled so the busiest moment so far reaches most of
       the room under the big number (a quiet start is not drawn as tall: the scale never goes under 12 votes). The
       last three minutes in ink, the newest dot green. */
    const foot = (F.plotY1 + 1) * 4 - 1, roof = Math.ceil((Math.max(size.bigB + 16, F.top * rh)) / (rh / 4));
    const room = Math.max(4, foot - roof), most = Math.max(12, ...per.values());
    const recent = subOf(s - 3);
    for (const [sx, n] of per) {
      const h = Math.max(1, Math.round((n / most) * room * 0.85));
      for (let k = 0; k < h; k++) {
        const newest = sx === nowSub && k === h - 1;
        ctx.globalAlpha = newest ? 1 : sx >= recent ? 0.9 : 0.5; ctx.fillStyle = newest ? green : sx >= recent ? ink : muted;
        dot(sx, foot - k);
      }
    }

    /* the arrivals strip: the chart's own dots, so they stay put when the lines come in */
    const stack = new Map<number, number>(), sfoot = (F.stripY + F.stripH) * 4 - 1;
    ctx.globalAlpha = 0.85; ctx.fillStyle = muted;
    for (const o of W.arrived) { if (o.arrive < F.a || o.arrive > s) continue; const sx = subOf(o.arrive), k = stack.get(sx) ?? 0; stack.set(sx, k + 1); if (k < F.stripH * 4) dot(sx, sfoot - k); }
    if (F.stripH) { const n = W.arrived.filter((o) => o.arrive <= s).length, w = n + (n === 1 ? ' entry' : ' entries'); text(F.plotX1 + 2, F.stripY + F.stripH - 1, w.slice(0, F.labW), muted, 0.55); }
    ctx.globalAlpha = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, F, perKey, arrKey, nowSub, Math.floor(s * 60 / 10), cfg.dot, ch, until, W.off]);

  /* the arrivals' dots where the canvas puts them (same stacking), so pointing at one shows its project, as on the
     chart: the page, the name, when it came in; never a count while they hide */
  const dotAt = (sx: number, sy: number) => ({ x: (sx >> 1) * cw + ((sx & 1) + 0.5) * (cw / 2), y: (sy >> 2) * rh + ((sy & 3) + 0.5) * (rh / 4) });
  const arrs: { o: Row; x: number; y: number }[] = [];
  { const st = new Map<number, number>(), sfoot = (F.stripY + F.stripH) * 4 - 1;
    for (const o of W.arrived) { if (o.arrive < F.a || o.arrive > s) continue; const sx = subOf(o.arrive), k = st.get(sx) ?? 0; st.set(sx, k + 1); if (k < F.stripH * 4) arrs.push({ o, ...dotAt(sx, sfoot - k) }); } }
  const [tip, setTip] = useState<{ o: Row; x: number; y: number } | null>(null);
  const pick = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' || !box.current || !arrs.length) return setTip(null);
    const r = box.current.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    if (py < (F.stripY - 1) * rh) return setTip(null);
    let best: (typeof arrs)[number] | null = null, bd = Infinity;
    for (const q of arrs) { const d = Math.hypot(q.x - px, q.y - py); if (d < bd) { bd = d; best = q; } }
    setTip(best && Math.abs(best.x - px) <= Math.max(10, cw * 1.5) ? best : null);
  };
  const right = tip ? tip.x > ((F.plotX0 + F.plotX1) / 2) * cw : false;
  return (
    <div className="oa-tape" ref={box} onPointerMove={pick} onPointerLeave={() => setTip(null)} role="group" data-ready={size.w > 0 ? '' : undefined} style={{ ['--tape-rh' as string]: rh + 'px', ['--tape-ch' as string]: ch + 'px' }} aria-label={`Votes landing in ${W.city.name}. The counts for each entry are hidden until ${hhmm(until + W.off)}.`}>
      <canvas ref={cv} aria-hidden="true" />
      <p className="oa-tape-big" ref={big} aria-live="off" style={{ top: (F.top + 1) * rh + 6, left: F.plotX0 * cw, maxWidth: (F.plotX1 - F.plotX0) * cw }}>
        <span className="oa-tape-n">{fmt(cast)}</span>
        <span className="oa-tape-u"><span>votes cast</span> · <span>{entries} {entries === 1 ? 'entry' : 'entries'}</span><span className="oa-tape-last"> · <span>{lastMin} in the last minute</span></span></span>
      </p>
      <ol className="oa-tape-lines" aria-hidden="true" style={{ top: F.top * rh - 2, left: (F.plotX1 + 2) * cw, width: (F.labW - 1) * cw }}>
        {tape.map((e) => (
          <li key={e.kind + e.n} data-kind={e.kind}>
            <span className="oa-tape-t">{hms(e.t + W.off)}</span>
            {e.kind === 'vote' ? <span>vote no. {fmt(e.n)}</span> : <span><b>{e.name}</b> is in</span>}
          </li>
        ))}
      </ol>
      {tip ? <Peek o={tip.o} W={W} cls="oa-chart-peek" style={{ ...(tip.y > 320 ? { top: tip.y - rh * 0.6, transform: 'translateY(-100%)' } : { top: tip.y + rh * 1.2 }), left: right ? undefined : tip.x + 6, right: right ? size.w - tip.x + 6 : undefined }} /> : null}
    </div>
  );
}
