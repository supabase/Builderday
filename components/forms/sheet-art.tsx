'use client';
import { createContext, useContext, useEffect, useRef } from 'react';
import saved from '@/saved/sheet.config.json';
import { loadLand, type LandMap } from '@/components/wheel/text-globe';
import { clampArt, type ArtLook, type ArtSubject } from './art-config';
import { paintArt, planArt, type ArtAssets, type ArtPlan } from './art';

/* The sheets' picture on the page: a canvas that fills its box (the band over the sheet, or the column beside it) and
   prints once when the sheet opens. The look is saved/sheet.config.json. The picture is decoration: aria-hidden, and
   every word it shows is also in the sheet as text. */

const SAVED = clampArt(saved as Partial<ArtLook>);
/* the subjects already printed in this visit */
const PRINTED = new Set<string>();
/* the bench's Replay: print every picture again */
export function forgetPrints() { PRINTED.clear(); }

const ArtLookContext = createContext<ArtLook>(SAVED);
export const ArtLookProvider = ArtLookContext.Provider;
export function useArtLook(): ArtLook { return useContext(ArtLookContext); }

function cssVar(n: string, fb: string): string { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || fb; }
/* the canvas cannot read a CSS colour function it does not know: a colour is resolved through a probe element */
function resolved(color: string): string {
  const el = document.createElement('i'); el.style.color = color; el.style.display = 'none'; document.body.appendChild(el);
  const v = getComputedStyle(el).color; el.remove(); return v || color;
}

export function SheetArt({ subject, kind = '', className, still }: { subject: ArtSubject; kind?: string; className?: string; still?: boolean }) {
  const look = useArtLook(), cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  const land = useRef<LandMap | null>(null), p = useRef(still ? 1 : 0), drawRef = useRef<() => void>(() => {});
  /* the subject by value: a parent that builds a new object each render does not redraw the picture */
  const key = kind + '|' + (subject.word || '') + '|' + (subject.city || '') + '|' + (subject.lines || []).join('/');
  const subRef = useRef(subject);
  useEffect(() => { subRef.current = subject; });
  const assets = useRef<Omit<ArtAssets, 'land'> | null>(null), plan = useRef<{ id: string; plan: ArtPlan } | null>(null);

  /* draws the current step. The plan (the word read into cells, the globe, the order) is made once per size,
     subject, look and land; a step only paints it. Colours and fonts are read once, the first time. */
  useEffect(() => {
    plan.current = null;
    drawRef.current = () => {
      const c = cv.current, b = box.current; if (!c || !b) return;
      /* drawn at 2x at least: on a 1x screen the browser scales it down, so the characters keep their shape and the globe
         the geometry it is tuned at; a 3x phone gets 3x */
      const w = b.clientWidth, h = b.clientHeight, dpr = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
      if (!w || !h) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const ctx = c.getContext('2d'); if (!ctx) return;
      assets.current ??= {
        frames: null, ground: resolved(cssVar('--c-ground', '#000')), green: resolved(cssVar('--c-accent', '#3ecf8e')), ink2: resolved(cssVar('--c-ink-2', '#a3a39f')),
        sans: cssVar('--font-sans', 'system-ui, sans-serif'), mono: cssVar('--font-mono', 'ui-monospace, monospace'),
      };
      const id = w + 'x' + h + '@' + dpr + (land.current ? 'L' : '');
      if (!plan.current || plan.current.id !== id) plan.current = { id, plan: planArt(ctx, look, subRef.current, { w, h, dpr }, { ...assets.current, land: land.current }) };
      paintArt(ctx, plan.current.plan, look, p.current);
    };
    drawRef.current();
  }, [look, key]);

  /* the land map (for the globe) and the web fonts once; a resize draws again */
  useEffect(() => {
    let off = false;
    const again = () => { if (off) return; plan.current = null; drawRef.current(); };
    loadLand().then((m) => { if (off) return; land.current = m; again(); });
    document.fonts?.ready.then(again);
    const ro = new ResizeObserver(() => drawRef.current()); if (box.current) ro.observe(box.current);
    return () => { off = true; ro.disconnect(); };
  }, []);

  /* the print, once per sheet and subject in a visit: from revealDelay over revealMs, in 10 whole steps, painted only
     when the step changes. It waits for the land map (at most 600 ms), so the globe prints with the rest and never
     pops in after. A picture already printed in this visit is simply there; it counts as printed only once it has
     finished. Reduced motion, a still lab frame or no reveal: at once. A timer finishes it too, so a background tab
     (where frames stall) never leaves it half printed. */
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || reduced || PRINTED.has(key) || look.reveal === 'none' || look.revealMs === 0) { p.current = 1; drawRef.current(); return; }
    p.current = 0; drawRef.current();
    let raf = 0, tm = 0, off = false;
    const end = () => { cancelAnimationFrame(raf); PRINTED.add(key); if (p.current !== 1) { p.current = 1; drawRef.current(); } };
    const start = () => {
      if (off) return;
      const t0 = performance.now() + look.revealDelay, dur = look.revealMs;
      const tick = (t: number) => {
        const k = Math.max(0, Math.min(1, (t - t0) / dur)), step = k >= 1 ? 1 : Math.floor(k * 10) / 10;
        if (step !== p.current) { p.current = step; drawRef.current(); }
        if (k < 1) raf = requestAnimationFrame(tick); else end();
      };
      raf = requestAnimationFrame(tick);
      tm = window.setTimeout(end, look.revealDelay + dur + 200);
    };
    Promise.race([loadLand(), new Promise((r) => setTimeout(r, 600))]).then(start);
    return () => { off = true; cancelAnimationFrame(raf); clearTimeout(tm); };
  }, [key, still, look.reveal, look.revealMs, look.revealDelay]);

  return <div ref={box} className={'fm-art' + (className ? ' ' + className : '')} aria-hidden="true"><canvas ref={cv} /></div>;
}
