'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MONO } from '@/components/wheel/config';
import { useSecond, type DayClock } from '@/components/board/clock';
import type { CityWorld } from '@/lib/city';
import { minOfVote } from '@/lib/day-data';
import { hhmm } from '@/lib/format';

/* The vote tape: while a city's counts hide (its first hour), the chart's place shows that people are voting without
   saying for what. The votes cast so far as one number, the votes of each minute as a column of `+` (the minute now
   filling as they land, its newest in green), and a tape of typed lines, newest on top: each vote by its number and
   second, each entry by its name as it comes in. Nothing here is a count for an entry: a vote line never names one.
   Pure inputs: the city's world and the second; the vote times come from the model (the minute each vote landed). */

type Ev = { t: number; kind: 'vote' | 'entry'; n: number; name?: string };

const cssVar = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const monoFont = () => MONO.geist.replace(/var\((--[\w-]+)\)/g, (_m, v: string) => cssVar(v) || 'monospace');
const hms = (min: number) => { const t = Math.max(0, Math.floor(min * 60)); return [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
const fmt = (n: number) => n.toLocaleString('en-US');

export function VoteTape({ W, clock, first, lines, cell }: { W: CityWorld; clock: DayClock; first: number; lines: number; cell: number }) {
  const s = useSecond(clock, first) / 60;
  const x = W.x, until = W.showAt ?? x.end;
  /* every vote that lands before the counts show, and every entry, by time (minutes, the model's scale) */
  const evs = useMemo(() => {
    const out: Ev[] = [];
    for (const o of W.rows) {
      out.push({ t: o.arrive, kind: 'entry', n: 0, name: o.p.name });
      const total = o.r.votes;
      for (let n = 1; n <= total; n++) { const t = minOfVote(o.r, x, n); if (t >= until) break; out.push({ t, kind: 'vote', n: 0 }); }
    }
    out.sort((a, b) => a.t - b.t);
    let v = 0, e = 0;
    for (const ev of out) ev.n = ev.kind === 'vote' ? ++v : ++e;
    return out;
  }, [W.rows, x, until]);
  /* how far the tape has got: the last event at or before now */
  let upto = 0; { let lo = 0, hi = evs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (evs[m].t <= s) lo = m + 1; else hi = m; } upto = lo; }
  const shown = evs.slice(0, upto);
  const cast = shown.reduce((a, e) => (e.kind === 'vote' ? e.n : a), 0);
  const entries = shown.reduce((a, e) => (e.kind === 'entry' ? e.n : a), 0);
  const tape = shown.slice(-lines).reverse();
  const lastMin = shown.filter((e) => e.kind === 'vote' && e.t > s - 1).length;

  /* the columns: votes per minute from the start to the minute the counts show */
  const cols = Math.max(1, Math.round(until - x.start));
  const per = new Array<number>(cols).fill(0);
  for (const e of shown) if (e.kind === 'vote') { const c = Math.floor(e.t - x.start); if (c >= 0 && c < cols) per[c]++; }
  const perKey = per.join(',');

  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const nowCol = Math.floor(s - x.start);
  useEffect(() => {
    const el = cv.current; if (!el || !size.w || !size.h) return;
    const ctx = el.getContext('2d'); if (!ctx) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    el.width = Math.round(size.w * ratio); el.height = Math.round(size.h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, size.w, size.h);
    const ink = cssVar('--pf-ink') || '#ededea', green = cssVar('--green') || '#3ecf8e', muted = cssVar('--pf-muted') || '#8b8c88';
    /* the tallest minute reaches most of the box: a `+` a vote while they fit, else a `+` for several */
    const base = size.h - 24, cw = size.w / cols, top = Math.max(4, ...per);
    const fs = Math.min(cell, Math.max(8, cw * 1.5)), ch = Math.min(fs * 1.5, Math.max(fs * 0.8, (base * 0.92) / top));
    const each = Math.max(1, Math.ceil(top / Math.floor((base * 0.92) / ch)));
    ctx.font = `500 ${fs}px ${monoFont()}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let c = 0; c < cols; c++) {
      const cx = c * cw + cw / 2;
      if (c > nowCol) { ctx.globalAlpha = 0.28; ctx.fillStyle = muted; ctx.fillText('·', cx, base - ch / 2); continue; }
      const h = Math.ceil(per[c] / each);
      for (let r = 0; r < h; r++) {
        const newest = c === nowCol && r === h - 1, recent = nowCol - c < 3;
        ctx.globalAlpha = newest ? 1 : recent ? 0.95 : 0.55;
        ctx.fillStyle = newest ? green : recent ? ink : muted;
        ctx.fillText('+', cx, base - ch / 2 - r * ch);
      }
    }
    /* the ruler: the start, the minute now, the minute the counts show */
    ctx.globalAlpha = 0.5; ctx.fillStyle = muted; ctx.fillRect(0, base + 2, size.w, 1);
    ctx.globalAlpha = 0.85; ctx.font = `500 11px ${monoFont()}`; ctx.textBaseline = 'top';
    ctx.textAlign = 'left'; ctx.fillText(hhmm(x.start + W.off), 0, base + 8);
    ctx.textAlign = 'right'; ctx.fillText(hhmm(until + W.off) + ' counts', size.w, base + 8);
    ctx.globalAlpha = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, perKey, cols, nowCol, cell, x.start, until, W.off]);

  const left = until - s;
  return (
    <div className="oa-tape" aria-label={`Votes landing in ${W.city.name}. The counts for each entry are hidden until ${hhmm(until + W.off)}.`}>
      <p className="oa-tape-k"><span className="oa-tape-dot" aria-hidden="true" />Votes landing · counts hidden for {hms(left).replace(/^00:/, '')}</p>
      <p className="oa-tape-big" aria-live="off"><span className="oa-tape-n">{fmt(cast)}</span> <span className="oa-tape-u">votes cast · {entries} entries · {lastMin} in the last minute</span></p>
      <div className="oa-tape-cols" ref={box}><canvas ref={cv} aria-hidden="true" /></div>
      <ol className="oa-tape-lines" aria-hidden="true">
        {tape.map((e) => (
          <li key={e.kind + e.n} data-kind={e.kind}>
            <span className="oa-tape-t">{hms(e.t + W.off)}</span>
            {e.kind === 'vote' ? <span>vote no. {fmt(e.n)}</span> : <span><b>{e.name}</b> is in</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
