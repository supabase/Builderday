/* The city's vote chart, in the text globe's characters: a grid of mono cells, a pure function of the city's world
   and a config. It takes the globe's place in the city's first screen.
   - bump: one row per place (the top n), each entry a line of box-drawing steps that moves when its place changes;
     the names, counts and change in 10 minutes are the line ends. The cut under 3rd is the globe's dotted equator.
   - lines: votes over time as steps, the top `full` and you drawn whole, the rest a dotted trace; names at the line
     ends, pushed apart.
   - bars: the top n as bars in the land's hatch, with what they had 10 minutes ago left lighter.
   Rules (live plan B4-B8): before the counts show, nothing is drawn as a count: those minutes are hatched, and the
   entries arriving are the only thing in them. Once the counts show, the lines are drawn back from the minute voting
   opened, so the hidden stretch reads as it went; the ruler names it. At most `full` lines at full ink plus yours; green on the leader only.
   Counts step, never slope. */

import { HAS_FINAL, votesAtMin } from '@/lib/day-data';
import type { CityWorld, Row } from '@/lib/city';
import { hhmm } from '@/lib/format';

export type ChartMode = 'globe' | 'bump' | 'lines' | 'bars';
export type ChartCfg = {
  mode: ChartMode;
  /* before the city opens: the globe, or the chart's empty frame */
  pre: 'globe' | 'chart';
  /* how many entries the chart shows (the top n) */
  n: number;
  /* on a phone */
  nPhone: number;
  /* auto: while counts hide, the whole block so far (start to the minute counts show); once shown, from `tail` minutes
     before that minute to the close, so the lines get the width. fixed: from `from` minutes after the start */
  span: 'auto' | 'fixed';
  tail: number;
  /* the first minute drawn, after the city's start (span fixed) */
  from: number;
  /* the cell's height, px (the mono's size follows) */
  cell: number;
  /* lines at full ink (from 1st), yours always on top */
  full: number;
  /* the rest's ink, 0..1 */
  dim: number;
  /* the hidden minutes' hatch, 0..1 */
  hatch: number;
  /* bump: columns a change of place takes */
  turn: number;
  /* label: the project's name or its three-letter code */
  label: 'name' | 'code';
  /* the arrivals strip under the plot: rows (0: none) */
  strip: number;
  /* the first paint prints column by column, ms (0: none) */
  print: number;
  /* while the counts hide: the vote tape (votes landing, no counts per entry) in the chart's place, or the chart */
  tape: 'on' | 'off';
  /* the tape's typed lines */
  tapeLines: number;
  /* the ranking's first three: big pictures (lead: 1st large, 2nd and 3rd beside it; row: three alike) or rows */
  podium: 'lead' | 'row' | 'off';
  /* lines: the top 3's line ends as cards with their pictures (on), or text like the rest (off) */
  chips: 'on' | 'off';
  /* pointing at a line: spot (the nearest line redrawn whole on top, the rest faded) or dim (only its own cells lit) */
  hover: 'spot' | 'dim';
  /* spot: a crosshair at the pointer's minute with that minute's votes and place (cross), or none (off) */
  readout: 'cross' | 'off';
  /* lines: the lines past `full`, as dim steps (steps) or a dotted trace (dots) */
  rest: 'steps' | 'dots';
  /* spot: how many rows from the pointer a line still counts as pointed at */
  snap: number;
  /* spot: the other lines' ink while one is picked, 0..1 */
  fade: number;
  /* lines: how (drawn as the How it works votes chart: strokes in the lanes' colours, hairline grid, the hidden stretch
     as a faint panel, a dashed green line where the counts went live, a thin line at now), calm (dots on a 2x4 grid per cell, a line from its entry's arrival, the hidden stretch in lighter ink, a
     plain ruler, arrivals as a row of dots) or dense (box-drawing steps, every mark named) */
  look: 'calm' | 'dense' | 'how';
  /* calm: the hidden minutes' ink, 0..1 of the line's own */
  ghost: number;
  /* calm: a dot's size, as a share of the grid step */
  dot: number;
  /* how: minutes between a line's points (the counts are whole votes; sampled finer, every vote shows as a stair) */
  ease: number;
};
export const CHART_DEF: ChartCfg = { mode: 'bump', pre: 'globe', n: 12, nPhone: 8, span: 'auto', tail: 10, from: 45, cell: 13, full: 3, dim: 0.4, hatch: 0.3, turn: 1, label: 'name', strip: 2, print: 700, tape: 'on', tapeLines: 6, podium: 'off', chips: 'on', hover: 'spot', readout: 'cross', rest: 'steps', snap: 4, fade: 0.12, look: 'calm', ghost: 0.4, dot: 0.75, ease: 2 };
export const CHART_MODES: ChartMode[] = ['bump', 'lines', 'bars', 'globe'];
export const CHART_BOUNDS: Record<string, [number, number, number]> = {
  n: [5, 20, 1], nPhone: [3, 12, 1], tail: [0, 30, 5], from: [0, 60, 5], cell: [10, 18, 1], full: [1, 5, 1], dim: [0.15, 0.7, 0.05], hatch: [0, 1, 0.05], turn: [1, 3, 1], strip: [0, 4, 1], print: [0, 1600, 100], tapeLines: [3, 10, 1], snap: [1, 8, 1], fade: [0.04, 0.4, 0.02], ghost: [0.15, 1, 0.05], dot: [0.3, 0.9, 0.05], ease: [0.5, 6, 0.5],
};
export function clampChart(c: Partial<ChartCfg> | undefined): ChartCfg {
  const o = { ...CHART_DEF, ...(c ?? {}) } as ChartCfg;
  for (const [k, [lo, hi]] of Object.entries(CHART_BOUNDS)) { const v = Number((o as Record<string, unknown>)[k]); (o as Record<string, unknown>)[k] = isFinite(v) ? Math.min(hi, Math.max(lo, v)) : (CHART_DEF as Record<string, unknown>)[k]; }
  if (!CHART_MODES.includes(o.mode)) o.mode = CHART_DEF.mode;
  if (o.label !== 'name' && o.label !== 'code') o.label = CHART_DEF.label;
  if (o.span !== 'auto' && o.span !== 'fixed') o.span = CHART_DEF.span;
  if (o.pre !== 'globe' && o.pre !== 'chart') o.pre = CHART_DEF.pre;
  if (o.tape !== 'on' && o.tape !== 'off') o.tape = CHART_DEF.tape;
  if (!['lead', 'row', 'off'].includes(o.podium)) o.podium = CHART_DEF.podium;
  if (o.chips !== 'on' && o.chips !== 'off') o.chips = CHART_DEF.chips;
  if (o.hover !== 'spot' && o.hover !== 'dim') o.hover = CHART_DEF.hover;
  if (o.readout !== 'cross' && o.readout !== 'off') o.readout = CHART_DEF.readout;
  if (o.rest !== 'steps' && o.rest !== 'dots') o.rest = CHART_DEF.rest;
  if (o.look !== 'calm' && o.look !== 'dense' && o.look !== 'how') o.look = CHART_DEF.look;
  return o;
}

/* a cell's ink: lead (green), top (full ink), you, rest (dim), faint (axis, hatch), mark (ruler words) */
export type Ink = 'lead' | 'top' | 'you' | 'rest' | 'faint' | 'mark' | 'hatch';
/* g: drawn in the hidden minutes (calm: lighter ink) */
/* under: other entries' dots in the same cell, painted first (a crossing never erases a line) */
type Cell = { ch: string; ink: Ink; id?: number; g?: boolean; under?: { ch: string; ink: Ink; id?: number; g?: boolean }[] };
type Hit = { id: number; y0: number; y1: number; x0: number; x1: number };
type Chip = { id: number; k: number; y: number };
/* a drawn entry's line, for the spotlight: its row in each column from c0 (-1: not in yet) and its votes there */
export type Trace = { id: number; k: number; ink: Ink; ys: number[]; vs: number[]; sy?: number[]; pts?: [number, number][]; gi?: number; yf?: number[]; own?: { x: number; y: number; ch: string; g?: boolean }[] };

/* dot cells: a character's 2x4 grid, as the Braille block lays it out (the painter draws the dots itself, so the
   font never matters) */
const BR = [[0x1, 0x2, 0x4, 0x40], [0x8, 0x10, 0x20, 0x80]];
export const isDots = (ch: string) => { const k = ch.charCodeAt(0); return k >= 0x2800 && k <= 0x28ff; };
export const dotsOf = (ch: string) => { const m = ch.charCodeAt(0) - 0x2800, out: [number, number][] = []; for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 4; dy++) if (m & BR[dx][dy]) out.push([dx, dy]); return out; };
/* how: what the painter strokes, in cell units (x: columns, y: rows from the top, a row's centre at +0.5) */
type Deco = { ruler?: { y: number; x0: number; x1: number; ticks: number[]; marks: number[] }; grid: number[]; was?: [number, number]; live?: number; now?: number; y0: number; y1: number };
/* an arrival's dot, for the tooltip */
export type Arr = { id: number; x: number; y: number; m: number };
export type Chart = { deco?: Deco; arr?: Arr[]; cols: number; rows: number; cells: (Cell | null)[]; hits: Hit[]; plotX0: number; plotX1: number; nowCol: number; label: string; chips?: Chip[]; traces?: Trace[]; c0?: number; top?: number; plotY1?: number; t0?: number; t1?: number };

/* a line's cells as steps: flat runs, and at a change a riser in the column with corners at both ends */
export function stepCells(c0: number, ys: number[]): { x: number; y: number; ch: string }[] {
  const out: { x: number; y: number; ch: string }[] = []; let prev = -1;
  ys.forEach((y, j) => {
    const c = c0 + j; if (y < 0) { prev = -1; return; }
    if (prev < 0 || prev === y) out.push({ x: c, y, ch: '─' });
    else {
      const up = y < prev;
      for (let yy = Math.min(prev, y) + 1; yy < Math.max(prev, y); yy++) out.push({ x: c, y: yy, ch: '│' });
      out.push({ x: c, y: prev, ch: up ? '╯' : '╮' }); out.push({ x: c, y, ch: up ? '╭' : '╰' });
    }
    prev = y;
  });
  return out;
}

const code3 = (name: string) => name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || '···';
const fit = (s: string, n: number) => (s.length <= n ? s.padEnd(n) : s.slice(0, Math.max(1, n - 1)) + '…');

/* The chart's frame alone: the minutes it spans, its plot and label columns, its rows. One function for the chart and
   for the vote tape, which draws on the same frame while counts hide so the hand-over moves nothing but the lines.
   hidden: lay it out as the hidden chart would (span auto stops at the minute counts show); the tape asks for the
   shown frame, so its ruler is the one the chart will have. */
export function chartFrame(W: CityWorld, cfg: ChartCfg, cols: number, rows: number, phone: boolean, hidden: boolean) {
  const mode = cfg.mode === 'globe' ? 'bump' : cfg.mode, calm = (cfg.look === 'calm' || cfg.look === 'how') && mode === 'lines';
  const x = W.x, start = x.start, showAt = W.showAt ?? start;
  /* once shown, the view starts where voting opened (or `tail` before the counts, if that is earlier) */
  const auto = cfg.span === 'auto', a = auto ? (hidden || W.state === 'next' ? start : Math.max(start, Math.min(W.publicAt, showAt - cfg.tail))) : start + cfg.from;
  const end = auto && (hidden || W.state === 'next') && showAt > start ? showAt : x.end;
  /* a narrow phone (under ~44 columns) gives the plot more of the width: half for the names left it about 90 px */
  const labW = phone ? (cols < 44 ? Math.max(12, Math.floor(cols * 0.4)) : Math.max(14, Math.floor(cols * 0.5))) : Math.min(cfg.chips === 'on' ? 36 : 30, Math.max(12, Math.floor(cols * (cfg.chips === 'on' ? 0.4 : 0.36))));
  const plotX0 = mode === 'lines' ? 5 : 1, plotX1 = cols - labW - 2, plotW = Math.max(4, plotX1 - plotX0);
  const top = calm ? 3 : 2, rulerY = rows - 2, stripH = cfg.strip, stripY = rulerY - stripH, plotY1 = stripY - (stripH ? 1 : 0) - 1;
  const minCol = (m: number) => plotX0 + Math.round(((m - a) / (end - a)) * plotW);
  /* a minute's x in cells, between columns (the strokes' and the hairlines' scale) */
  const fcol = (m: number) => plotX0 + ((m - a) / (end - a)) * plotW + 0.5;
  const ticks: number[] = []; for (let m = Math.ceil((a - start) / 15) * 15 + start; m <= end; m += 15) ticks.push(fcol(m));
  return { a, end, labW, plotX0, plotX1, plotW, top, rulerY, stripH, stripY, plotY1, minCol, fcol, ticks };
}

/* calm and how: the ruler's times, every 30 minutes; the first and last always named, the ones between only where they
   clear both neighbours */
export function calmMarks(W: CityWorld, F: { a: number; end: number; plotX0: number; plotX1: number; minCol: (m: number) => number }) {
  const start = W.x.start, marks: { cx: number; s: string }[] = [];
  for (let m = Math.ceil((F.a - start) / 15) * 15 + start; m <= F.end; m += 15) { const s = hhmm(m + W.off), cx = Math.min(F.plotX1 - s.length + 1, Math.max(F.plotX0, F.minCol(m) - 2)); if ((m - start) % 30 === 0 || m === F.end) marks.push({ cx, s }); }
  if (!marks.length) return marks;
  const fin = marks[marks.length - 1], kept = [marks[0]];
  for (const q of marks.slice(1, -1)) if (q.cx > kept[kept.length - 1].cx + 7 && q.cx + 7 < fin.cx) kept.push(q);
  if (marks.length > 1 && fin.cx > kept[kept.length - 1].cx + 6) kept.push(fin);
  return kept;
}

export function layoutChart(W: CityWorld, W10: CityWorld, cfg: ChartCfg, cols: number, rows: number, phone: boolean): Chart {
  const cells: (Cell | null)[] = new Array(cols * rows).fill(null), hits: Hit[] = [];
  const put = (x: number, y: number, ch: string, ink: Ink, id?: number) => { if (x >= 0 && y >= 0 && x < cols && y < rows) cells[y * cols + x] = { ch, ink, id }; };
  const text = (x: number, y: number, s: string, ink: Ink, id?: number) => { for (let i = 0; i < s.length; i++) if (s[i] !== ' ') put(x + i, y, s[i], ink, id); };
  const n = Math.max(1, phone ? cfg.nPhone : cfg.n), mode = cfg.mode === 'globe' ? 'bump' : cfg.mode;
  const how = cfg.look === 'how' && mode === 'lines', calm = (cfg.look === 'calm' || how) && mode === 'lines';
  const arr: Arr[] = [];
  /* one dot at sub-cell (sx, sy): merged into the cell's grid when the cell is already this entry's, else it takes the cell */
  const dot = (sx: number, sy: number, ink: Ink, id: number | undefined, g: boolean, into?: Map<number, Cell>) => {
    const cx = sx >> 1, cy = sy >> 2; if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return;
    const i = cy * cols + cx, b = BR[sx & 1][sy & 3];
    const old = cells[i], same = !!old && old.id === id && isDots(old.ch), m = same ? old!.ch.charCodeAt(0) - 0x2800 : 0;
    const under = same ? old!.under : old && isDots(old.ch) ? [...(old.under ?? []), { ch: old.ch, ink: old.ink, id: old.id, g: old.g }] : undefined;
    cells[i] = { ch: String.fromCharCode(0x2800 | m | b), ink, id, g, under };
    if (into) { const o2 = into.get(i), m2 = o2 ? o2.ch.charCodeAt(0) - 0x2800 : 0; into.set(i, { ch: String.fromCharCode(0x2800 | m2 | b), ink, id, g }); }
  };

  /* the frame: a key row on top, the ruler (two rows) at the foot, the arrivals strip above it, the labels at the right */
  const x = W.x, start = x.start, now = Math.min(W.now, x.end);
  const showAt = W.showAt ?? start, hidden = W.hidden;
  const { a, end, labW, plotX0, plotX1, plotW, top, rulerY, stripH, stripY, plotY1, minCol, fcol, ticks } = chartFrame(W, cfg, cols, rows, phone, hidden);
  const plotH = Math.max(3, plotY1 - top + 1);
  const colMin = (c: number) => a + ((c - plotX0) / plotW) * (end - a);
  const nowCol = W.state === 'next' ? plotX0 - 1 : Math.min(plotX1, minCol(now));
  const lab = (o: Row) => (cfg.label === 'code' ? code3(o.p.name) : o.p.name);

  /* the key */
  text(0, 0, (hidden ? 'Latest entries, newest first' : mode === 'bars' ? 'Votes now' : mode === 'bump' ? 'Places over time' : 'Votes over time') + ' · top ' + Math.min(n, Math.max(1, W.ranked.length)) + (hidden || phone || W.state === 'done' ? '' : ' · +N in the last 10 min'), 'mark');

  /* the ruler: a baseline with ticks every 15 minutes, the three minutes of the block named under it */
  if (mode !== 'bars') {
    if (!how) for (let c = plotX0; c <= plotX1; c++) put(c, rulerY, '─', 'faint');
    let last = -99;
    if (calm) {
      if (!how) for (let m = Math.ceil((a - start) / 15) * 15 + start; m <= end; m += 15) put(minCol(m), rulerY, '┴', 'faint');
      for (const q of calmMarks(W, { a, end, plotX0, plotX1, minCol })) text(q.cx, rulerY + 1, q.s, 'faint');
    }
    else for (let m = Math.ceil((a - start) / 15) * 15 + start; m <= end; m += 15) { const c = minCol(m); if (!how) put(c, rulerY, '┴', 'faint'); const s = hhmm(m + W.off); const cx = Math.min(plotX1 - s.length + 1, Math.max(plotX0, c - 2)); if (cx > last + 1) { text(cx, rulerY + 1, s, 'faint'); last = cx + s.length - 1; } }
    const named: [number, string][] = how ? [] : calm ? (hidden ? [] : [[showAt, 'counts shown']]) : [[W.publicAt, 'vote'], [showAt, 'counts'], ...(end === x.end && end !== showAt ? [[end, 'close'] as [number, string]] : [])];
    for (const [m, w] of named) if (m >= a && m <= end && m > start) { const c = minCol(m); put(c, rulerY, '┼', 'mark'); for (let y = top; y <= plotY1; y += 2) if (!cells[y * cols + c]) put(c, y, '·', 'faint'); const cx = Math.min(plotX1 - w.length + 1, Math.max(plotX0, c - Math.floor(w.length / 2))); text(cx, top - 1, w, 'faint'); }
  }

  /* the hidden minutes: hatched while they last; once the counts show, their lines are drawn and only the ruler's
     "hidden" span marks them */
  const hEnd = hidden ? nowCol : plotX0 - 1;
  if (how && !hidden && showAt > a && showAt <= end) {
    /* how: the two stretches named over the plot, as the How it works chart does */
    const c = minCol(showAt), w = 'Hidden till ' + hhmm(showAt + W.off);
    /* "Live" right of the counts-shown line, but never across the now line: past it when the two sit close */
    const lx = nowCol >= c + 1 && nowCol <= c + 6 && nowCol + 2 + 4 <= plotX1 + 1 ? nowCol + 2 : c + 2;
    text(lx, top - 1, 'Live', 'lead');
    if (showAt > W.publicAt && c - plotX0 > w.length + 1) text(plotX0, top - 1, w, 'mark'); else if (showAt > W.publicAt && c - plotX0 > 7) text(plotX0, top - 1, 'Hidden', 'mark');
  } else if (!hidden && mode !== 'bars' && showAt > W.publicAt && showAt > a && calm) {
    /* calm: one word over the hidden stretch, on the marks' row, when it clears "counts shown" */
    const w = 'hidden', c2 = minCol(showAt) - 6;
    if (c2 - plotX0 > w.length + 2) text(plotX0, top - 1, w, 'faint');
  } else if (!hidden && mode !== 'bars' && showAt > W.publicAt && showAt > a) {
    const c1 = minCol(Math.max(a, W.publicAt)), c2 = minCol(showAt), w = 'hidden';
    for (let c = c1 + 1; c < c2; c++) if (cells[rulerY * cols + c]?.ch === '─') put(c, rulerY, '═', 'faint');
    /* the word on the key row between "vote" and "counts", when it fits clear of both */
    if (c2 - c1 >= w.length + 10) text(c1 + Math.floor((c2 - c1 - w.length) / 2), top - 1, w, 'faint');
  }
  if (mode !== 'bars') for (let c = plotX0; c <= hEnd; c++) for (let y = top; y <= plotY1; y++) {
    /* a regular diagonal, every `gap` cells: a ruled hatch reads as "on purpose", the land's grain read as noise */
    if (!cfg.hatch) continue; const gap = Math.max(3, Math.round(1.2 / cfg.hatch));
    if ((((c + y) % gap) + gap) % gap === 0) put(c, y, '╱', 'hatch');
  }
  if (hidden && W.state !== 'next' && hEnd - plotX0 > 14) {
    const w = 'counts at ' + hhmm(showAt + W.off), cx = plotX0 + Math.max(1, Math.floor((hEnd - plotX0 - w.length) / 2)), cy = top + Math.floor(plotH / 2);
    for (let i = -1; i <= w.length; i++) cells[cy * cols + cx + i] = null;
    text(cx, cy, w, 'mark');
  }

  /* the arrivals strip: a + per entry in the column of its minute, stacked; the one thing moving while counts hide */
  if (stripH && mode !== 'bars' && calm) {
    /* calm: a dot per entry in the sub-column of its minute, stacked from the foot: a light histogram */
    const stack = new Map<number, number>(), foot = (stripY + stripH) * 4 - 1;
    for (const o of W.arrived) { if (o.arrive < a || o.arrive > now) continue; const sx = Math.round(plotX0 * 2 + ((o.arrive - a) / (end - a)) * plotW * 2); const k = stack.get(sx) ?? 0; stack.set(sx, k + 1); if (k < stripH * 4) { dot(sx, foot - k, 'mark', o.p.id, false); arr.push({ id: o.p.id, x: sx / 2, y: (foot - k) / 4, m: o.arrive }); } }
    text(plotX1 + 2, stripY + stripH - 1, fit(W.arrived.length + (W.arrived.length === 1 ? ' entry' : ' entries'), labW), 'faint');
  } else if (stripH && mode !== 'bars') {
    const stack = new Map<number, number>();
    for (const o of W.arrived) { if (o.arrive < a) continue; const c = minCol(o.arrive); if (c > nowCol) continue; const k = stack.get(c) ?? 0; stack.set(c, k + 1); if (k < stripH) { put(c, stripY + stripH - 1 - k, k === stripH - 1 && (stack.get(c) ?? 0) > stripH ? '#' : '+', 'top', o.p.id); arr.push({ id: o.p.id, x: c + 0.5, y: stripY + stripH - 1 - k + 0.5, m: o.arrive }); } }
    text(plotX1 + 2, stripY + stripH - 1, fit(W.arrived.length + (W.arrived.length === 1 ? ' entry' : ' entries'), labW), 'faint');
  }

  /* before the city opens: the frame, and when */
  if (W.state === 'next') {
    const w = 'Opens at ' + hhmm(start + W.off) + ' local', cy = top + Math.floor(plotH / 2);
    text(plotX0 + Math.max(0, Math.floor((plotW - w.length) / 2)), cy, w, 'mark');
    return { cols, rows, cells, hits, plotX0, plotX1, nowCol, label: W.city.name + ' opens at ' + hhmm(start + W.off) + ' local time.' };
  }

  /* who is drawn: the top n now (counts hidden: the first n in, with no lines) */
  const list = (hidden ? W.arrived.slice().sort((p, q) => q.arrive - p.arrive) : W.ranked).slice(0, n);
  const you = W.you && !list.includes(W.you) && !hidden ? W.you : null;
  const before = new Map(W10.ranked.map((o) => [o.p.id, o.v]));
  const inkOf = (o: Row, k: number): Ink => (o === W.you ? 'you' : hidden ? (k === 0 ? 'top' : 'rest') : k === 0 ? 'lead' : k < cfg.full ? 'top' : 'rest');
  const c0 = Math.max(plotX0, minCol(Math.max(W.publicAt, a)));

  /* a label: place, name, count, change; its row is the hit box for pointing and pressing */
  const labelAt = (o: Row, k: number, y: number) => {
    const ink = inkOf(o, k), cnt = hidden || o.votes == null ? '··' : String(o.votes), was = before.get(o.p.id);
    const d = hidden || !W.voting || was == null ? '' : o.v > was ? '+' + (o.v - was) : '';
    const place = hidden ? '  ' : String(k + 1).padStart(2), right = cnt.padStart(4) + (phone ? '' : d ? ' ' + d.padEnd(3) : '    ');
    const nameW = Math.max(3, labW - place.length - 1 - right.length);
    /* calm: the rest's names stay legible (their lines are the dim part) */
    text(plotX1 + 2, y, place + ' ' + fit(lab(o), nameW) + right, ink === 'rest' ? (calm ? 'mark' : 'rest') : ink, o.p.id);
    hits.push({ id: o.p.id, y0: y, y1: y, x0: plotX0, x1: cols - 1 });
  };

  if (mode === 'bars') {
    const vmax = Math.max(1, ...list.map((o) => o.v)), s = Math.max(1, Math.floor(plotH / Math.max(1, list.length)));
    list.forEach((o, k) => {
      const y = top + k * s + Math.floor((s - 1) / 2), ink = inkOf(o, k);
      if (!hidden) {
        const len = Math.round((o.v / vmax) * (plotW - 1)), was = Math.round(((before.get(o.p.id) ?? 0) / vmax) * (plotW - 1));
        for (let c = 0; c <= len; c++) put(plotX0 + c, y, c <= was ? (c % 2 ? ':' : '|') : '·', ink, o.p.id);
      } else for (let c = 0; c < plotW; c += 2) put(plotX0 + c, y, '.', 'hatch');
      if (k === 2 && list.length > 3 && s > 1) for (let c = plotX0; c <= cols - 1; c += 2) put(c, y + Math.ceil(s / 2), '·', 'mark');
      labelAt(o, k, y);
    });
    return { cols, rows, cells, hits, plotX0, plotX1, nowCol, label: barsLabel(W, list, hidden) };
  }

  /* the series, minute by column, from the minute voting opened to now (drawn only once the counts show) */
  /* the last column reads now exactly, so a line and its label end on the count shown */
  const series = (o: Row) => { const v: number[] = []; for (let c = c0; c <= nowCol; c++) v.push(votesAtMin(o.r, x, c === nowCol ? now : Math.min(colMin(c), now))); return v; };
  const drawn = you ? [...list, you] : list;

  if (mode === 'bump') {
    /* places among everyone in, column by column; a place past n sits on the row under the last */
    const s = Math.max(1, Math.floor(plotH / (n + 1))), rowOf = (p: number) => top + (Math.min(p, n + 1) - 1) * s + Math.floor((s - 1) / 2);
    const all = W.arrived, place = new Map<number, number[]>();
    if (!hidden) for (let c = c0; c <= nowCol; c++) {
      const m = Math.min(colMin(c), now);
      const vs = all.filter((o) => o.arrive <= m).map((o) => ({ id: o.p.id, v: votesAtMin(o.r, x, m), k: o.k })).sort((p, q) => q.v - p.v || p.k - q.k);
      vs.forEach((e, j) => { const arr = place.get(e.id) ?? []; arr[c - c0] = j + 1; place.set(e.id, arr); });
    }
    /* the cut: the dotted equator between 3rd and 4th, across the plot and the labels */
    if (n > 3 && !hidden) { const y = rowOf(3) + Math.ceil(s / 2); if (s > 1) { for (let c = plotX0; c <= cols - 1; c += 2) if (!cells[y * cols + c]) put(c, y, '·', 'mark'); text(cols - 10, y, ' the final', 'mark'); } }
    const order = drawn.map((o, k) => ({ o, k: o === you ? n : k })).sort((p, q) => rank(inkOf(q.o, q.k)) - rank(inkOf(p.o, p.k)));
    const traces: Trace[] = [];
    for (const { o, k } of order) {
      const ps = place.get(o.p.id); if (!ps) continue;
      { const ys: number[] = [], vs = series(o); for (let c = c0; c <= nowCol; c++) { const p = ps[c - c0]; ys.push(p == null ? -1 : rowOf(p)); } traces.push({ id: o.p.id, k, ink: inkOf(o, k), ys, vs }); }
      const ink = inkOf(o, k);
      let prevY = -1;
      for (let c = c0; c <= nowCol; c++) {
        const p = ps[c - c0]; if (p == null) { prevY = -1; continue; }
        const y = rowOf(p);
        if (ink === 'rest') { put(c, y, c % 2 ? '·' : '─', 'rest', o.p.id); prevY = y; continue; }
        if (prevY < 0 || prevY === y) put(c, y, '─', ink, o.p.id);
        else {
          /* a change of place: a riser in the column, corners at both ends (down: ╮ then ╰; up: ╯ then ╭) */
          const dn = y > prevY;
          for (let yy = Math.min(prevY, y) + 1; yy < Math.max(prevY, y); yy++) put(c, yy, '│', ink, o.p.id);
          put(c, prevY, dn ? '╮' : '╯', ink, o.p.id); put(c, y, dn ? '╰' : '╭', ink, o.p.id);
          for (let t = 1; t < cfg.turn && c + t <= nowCol; t++) put(c + t, y, '─', ink, o.p.id);
        }
        prevY = y;
      }
      put(nowCol + 1, prevY, '•', ink, o.p.id);
    }
    list.forEach((o, k) => labelAt(o, k, rowOf(k + 1)));
    if (you) { const y = rowOf(n + 1); text(plotX1 + 2, y, fit('you, ' + you.rank + 'th · ' + you.v, labW), 'you', you.p.id); hits.push({ id: you.p.id, y0: y, y1: y, x0: plotX0, x1: cols - 1 }); }
    return { cols, rows, cells, hits, plotX0, plotX1, nowCol, label: bumpLabel(W, list, hidden), traces, c0, top, plotY1, t0: a, t1: end };
  }

  /* lines: votes on the y axis, steps in box-drawing characters; the rest a dotted trace */
  const vals = drawn.map(series), raw = Math.max(4, ...vals.map((v) => v[v.length - 1] ?? 0)) * 1.06;
  /* calm: the axis on a round step (1, 2 or 5 x 10^n), the top tick the top of the plot */
  /* the nice step nearest a quarter of the top; the top stays the data's, so no third of the plot sits empty */
  const step = (() => { const r = raw / 4, e = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 2.5, 5, 10].map((f) => f * e).reduce((p, q) => (Math.abs(q - r) < Math.abs(p - r) ? q : p)); })();
  const vmax = raw;
  const Y = (v: number) => plotY1 - Math.round((v / vmax) * (plotH - 1));
  /* how: the value's exact row (the grid line and the label agree) */
  const Yf = (v: number) => plotY1 + 0.5 - (v / vmax) * (plotH - 1);
  const grid: number[] = [];
  if (!hidden && how) for (let v = 0; v <= vmax; v += step) { grid.push(Yf(v)); text(0, Math.round(Yf(v) - 0.5), String(v).padStart(4), 'faint'); }
  else if (!hidden && calm) for (let v = 0; v <= vmax; v += step) text(0, Y(v), String(v).padStart(4), 'faint');
  else if (!hidden) for (let k = 0; k <= 3; k++) { const v = Math.round((vmax * k) / 4), y = Y(v); text(0, y, String(v).padStart(4), 'faint'); }
  const order = drawn.map((o, k) => ({ o, k: o === you ? n : k })).sort((p, q) => rank(inkOf(q.o, q.k)) - rank(inkOf(p.o, p.k)));
  const ends: { o: Row; k: number; y: number }[] = [], traces: Trace[] = [];
  const Ys = (v: number) => plotY1 * 4 + 3 - Math.round((v / vmax) * (plotH * 4 - 1));
  for (const { o, k } of order) {
    const v = vals[drawn.indexOf(o)], ink = inkOf(o, k);
    if (how) {
      const pts: [number, number][] = []; let gi = 0;
      /* how: a point every `ease` minutes from the entry's arrival to now, plus one exactly where the counts showed (gi) */
      const mc = (m: number) => plotX0 + ((m - a) / (end - a)) * plotW + 0.5, m0 = Math.max(o.arrive, a), ms: number[] = [];
      for (let m = m0; m < now; m += cfg.ease) ms.push(m);
      ms.push(now);
      if (W.showAt != null && showAt > m0 && showAt < now && !ms.includes(showAt)) ms.push(showAt);
      ms.sort((p, q) => p - q);
      for (const m of ms) { if (W.showAt != null && m <= showAt) gi = pts.length; pts.push([mc(m), Yf(votesAtMin(o.r, x, m))]); }
      const yf = v.map((vv, j) => (colMin(c0 + j + 1) < o.arrive ? -1 : Yf(vv))), ys = yf.map((q) => (q < 0 ? -1 : Math.floor(q)));
      traces.push({ id: o.p.id, k, ink, ys, vs: v, pts, gi, yf, own: [] });
      if (ys.length) ends.push({ o, k, y: ys[ys.length - 1] });
      continue;
    }
    if (calm) {
      /* calm: two samples per column, a line from its entry's arrival, risers one dot wide; the minutes before the counts
         showed in lighter ink */
      const own = new Map<number, Cell>(); let prev = -1;
      for (let sx = c0 * 2; sx <= nowCol * 2 + 1; sx++) {
        const m = Math.min(colMin(sx / 2 + 0.25), now); if (m < o.arrive) { prev = -1; continue; }
        const sy = Ys(votesAtMin(o.r, x, m)), g = W.showAt != null && m < showAt;
        if (prev < 0 || prev === sy) dot(sx, sy, ink, o.p.id, g, own);
        else for (let yy = Math.min(prev, sy); yy <= Math.max(prev, sy); yy++) dot(sx, yy, ink, o.p.id, g, own);
        prev = sy;
      }
      const sy = v.map((vv, j) => (colMin(c0 + j + 1) < o.arrive ? -1 : Ys(vv))), ys = sy.map((q) => (q < 0 ? -1 : q >> 2));
      traces.push({ id: o.p.id, k, ink, ys, vs: v, sy, own: [...own].map(([i, c]) => ({ x: i % cols, y: Math.floor(i / cols), ch: c.ch, g: c.g })) });
      if (ys.length) ends.push({ o, k, y: ys[ys.length - 1] });
      continue;
    }
    const ys = v.map(Y);
    traces.push({ id: o.p.id, k, ink, ys, vs: v });
    if (ink === 'rest' && cfg.rest === 'dots') ys.forEach((y, j) => { if ((c0 + j) % 2 === 0) put(c0 + j, y, '·', 'rest', o.p.id); });
    else for (const q of stepCells(c0, ys)) put(q.x, q.y, q.ch, ink, o.p.id);
    if (ys.length) ends.push({ o, k, y: ys[ys.length - 1] });
  }
  /* the labels at their line's end, in place order, pushed apart so none overlaps; the cut after 3rd */
  const lab2 = ends.filter((e) => e.o !== you).sort((p, q) => p.k - q.k);
  /* with chips the first three take three rows each (the card is centred on its row) */
  const chipped = cfg.chips === 'on' && !hidden && !phone, isChip = (j: number) => chipped && j < 3;
  const gapTo = (j: number) => (j === 0 ? (isChip(0) ? 2 : 1) : (isChip(j - 1) ? 2 : 1) + (isChip(j) ? 1 : 0) + (j === 3 ? 1 : 0));
  let yPrev = top - 1; const ys: number[] = [];
  /* how: the top 3 at their line ends, the rest stacked one row apart under the cut (nothing ties a floating name to its
     line here; pointing at a name lights its line) */
  lab2.forEach((e, j) => { const y = how && j > 3 ? yPrev + 1 : Math.max(e.y, yPrev + gapTo(j)); ys.push(y); yPrev = y; });
  const over = yPrev + (isChip(lab2.length - 1) ? 1 : 0) - plotY1;
  if (over > 0) { let lo = top - 1; ys.forEach((y, j) => { ys[j] = Math.max(lo + gapTo(j), y - over); lo = ys[j]; }); }
  const chips: Chip[] = [];
  lab2.forEach((e, j) => {
    if (isChip(j)) { chips.push({ id: e.o.p.id, k: e.k, y: ys[j] }); hits.push({ id: e.o.p.id, y0: ys[j] - 1, y1: ys[j] + 1, x0: plotX0, x1: cols - 1 }); if (!how) put(plotX1 + 1, ys[j], '╴', inkOf(e.o, e.k), e.o.p.id); }
    else { labelAt(e.o, e.k, ys[j]); if (ys[j] !== e.y && !how) put(plotX1 + 1, ys[j], '╴', 'faint'); }
  });
  /* the cut's words: the longest that fits the label column, so a phone never clips it at the edge */
  const cutWords = how ? (HAS_FINAL ? ['↑ Top 3 go to the final', '↑ Top 3 to the final', '↑ Top 3 to final', '↑ Top 3'] : ['↑ Top 3']).find((s) => s.length <= labW) ?? '↑ Top 3' : HAS_FINAL ? '· · the final · ·' : '· · top 3 · ·';
  if (lab2.length > 3) text(plotX1 + 2, ys[2] + (isChip(2) ? 2 : 1), cutWords, 'mark');
  if (you) { const e = ends.find((q) => q.o === you); if (e) { text(plotX1 + 2, Math.min(plotY1, e.y), fit('you, ' + you.rank + 'th · ' + you.v, labW), 'you', you.p.id); } }
  if (hidden) list.forEach((o, k) => labelAt(o, k, top + k));
  const deco: Deco | undefined = how && !hidden ? { ruler: { y: rulerY + 0.5, x0: plotX0, x1: plotX1 + 1, ticks, marks: [] }, grid, y0: top - 0.4, y1: plotY1 + 1, was: showAt > Math.max(a, W.publicAt) ? [fcol(Math.max(a, W.publicAt)), fcol(showAt)] : undefined, live: showAt >= a && showAt <= end ? fcol(showAt) : undefined, now: W.voting && now < x.end ? fcol(now) : undefined } : undefined;
  return { cols, rows, cells, hits, plotX0, plotX1, nowCol, label: bumpLabel(W, list, hidden), chips, traces: hidden ? [] : traces, c0, top, plotY1, t0: a, t1: end, deco, arr };
}

const rank = (i: Ink) => (i === 'rest' ? 0 : i === 'top' ? 1 : i === 'you' ? 2 : 3);
function bumpLabel(W: CityWorld, list: Row[], hidden: boolean) {
  if (hidden) return 'Votes in ' + W.city.name + ' are hidden until ' + hhmm((W.showAt ?? W.x.start) + W.off) + ' local. ' + W.arrived.length + ' entries so far.';
  return 'Votes over time in ' + W.city.name + '. ' + list.slice(0, 3).map((o, k) => (k + 1) + ': ' + o.p.name + ', ' + o.v + ' votes').join('; ') + '.';
}
function barsLabel(W: CityWorld, list: Row[], hidden: boolean) { return bumpLabel(W, list, hidden); }
