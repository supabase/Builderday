'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { TOUR_STEPS } from '@/lib/stage/deck';
import { at } from '@/lib/routes';
import { bare } from '../parts';
import { useWall } from '../use';
import type { P } from './scenes';

/* The tour (owner, 2026-12-04: "the platform tour doesnt feel like the site that is in browser nothing real
   attached"): the city's real page, live, in a browser window with its real address, as the room will see it on their
   phones. Each press is one part of it: the camera reframes (the whole page first, the page scrolls to the part), then
   punches in on it, the rest dimmed, a green outline round it, and a caption card says where we are and what it is.
   The wall finds the parts on the page itself (same site, so it can read the page); a part the page does not show yet
   (no chart before the counts, no Vote key before voting) falls back to the next selector, or the whole page. The
   captions sit beside the window as the frames' numbered rows, so they never cover the part on show. The page is never
   pressed: the window is inert, no cursor. */

/* the page's own width (a laptop), and the window on the wall: 1240 by 754 wall px with a 52 px address strip (v3.css);
   the page's height keeps that shape */
const PW = 1440, WW = 1240, WH = 754, STRIP = 52, S = WW / PW, PH = Math.round((WH - STRIP) / S);
/* the page's own scrollbar has no place on the wall */
function quiet(f: HTMLIFrameElement) { const d = f.contentDocument; if (d) d.documentElement.style.scrollbarWidth = 'none'; }
type Box = { x: number; y: number; w: number; h: number };

export function Tour(p: P) {
  const { reduced } = useWall();
  const i = Math.min(p.step, TOUR_STEPS.length - 1), step = TOUR_STEPS[i];
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  /* what was found, kept with the step it was found for, so a new step starts from the whole page with no reset */
  const [shot, setShot] = useState<{ i: number; box: Box | null; missing: boolean }>({ i: -1, box: null, missing: false });
  const box = shot.i === i ? shot.box : null, missing = shot.i === i && shot.missing;
  const src = at('/city/' + p.city.id);
  /* the wall is drawn at any size: the page's scale follows the window's real width */
  const page = useRef<HTMLDivElement>(null), [scale, setScale] = useState(S);
  useEffect(() => {
    const el = page.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / PW)); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* on each step: back out to the whole page, scroll the page so the part is in the middle, then measure and punch in */
  useEffect(() => {
    if (!ready || !step.sel) return;
    let done = false; const timers: number[] = [];
    const doc = () => frame.current?.contentDocument ?? null, win = () => frame.current?.contentWindow ?? null;
    /* the first selector with a part on show; a step may take several of its matches as one part (the top 3 rows) */
    const find = (): Element[] | null => {
      const d = doc(); if (!d) return null;
      for (const q of step.sel.split(',')) {
        const all = [...d.querySelectorAll(q.trim())].filter((el) => (el as HTMLElement).offsetParent !== null);
        if (all.length) return all.slice(0, step.n ?? 1);
      }
      return null;
    };
    const rect = (els: Element[]) => {
      const rs = els.map((el) => el.getBoundingClientRect());
      const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top));
      return { left: l, top: t, width: Math.max(...rs.map((r) => r.right)) - l, height: Math.max(...rs.map((r) => r.bottom)) - t };
    };
    const tries = { n: 0 };
    const look = () => {
      if (done) return;
      const els = find();
      if (!els) { if (++tries.n < 12) timers.push(window.setTimeout(look, 250)); else setShot({ i, box: null, missing: true }); return; }
      const w = win()!, r = rect(els), top = r.top + w.scrollY;
      /* the part in the middle of the window (a tall part: its top a little under the window's top) */
      const want = Math.max(0, r.height > PH * 0.8 ? top - 60 : top - (PH - r.height) / 2);
      w.scrollTo({ top: want, behavior: reduced ? 'auto' : 'smooth' });
      timers.push(window.setTimeout(() => {
        if (done) return;
        const q = rect(els);
        setShot({ i, box: { x: q.left, y: q.top, w: q.width, h: Math.min(q.height, PH) }, missing: false });
      }, reduced ? 50 : 750));
    };
    timers.push(window.setTimeout(look, reduced ? 0 : 450));
    return () => { done = true; timers.forEach((t) => window.clearTimeout(t)); };
  }, [i, ready, step.sel, step.n, reduced]);
  /* the first step shows the page from its top */
  useEffect(() => { if (ready && !step.sel) frame.current?.contentWindow?.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); }, [i, ready, step.sel, reduced]);

  /* the camera: a punch-in that fills about 85% of the window with the part, up to 2.2 times, never past an edge; a part as
     wide as the page is only lit, not punched in (a crop would cut it) */
  let cam = 'translate(0px, 0px) scale(1)', z = 1;
  if (box) {
    z = Math.max(1, Math.min(2.2, (PW * 0.85) / Math.max(1, box.w), (PH * 0.9) / Math.max(1, box.h)));
    const cx = box.x + box.w / 2, cy = box.y + Math.min(box.h, PH / z) / 2;
    const tx = Math.min(0, Math.max(PW - PW * z, PW / 2 - cx * z)), ty = Math.min(0, Math.max(PH - PH * z, PH / 2 - cy * z));
    cam = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${z.toFixed(3)})`;
  }
  return (
    <div className="v3-sc v3-tour">
      <div className="v3-win">
        <div className="v3-win-bar" aria-hidden="true"><i /><i /><i /><span className="v3-win-url">{bare(p.url || src)}</span><span className="v3-win-live">Live</span></div>
        <div className="v3-win-page" ref={page}>
          <div className="v3-win-scale" style={{ width: PW, height: PH, transform: `scale(${scale})` }}>
            <div className="v3-cam" style={{ transform: cam, width: PW, height: PH }}>
              <iframe ref={frame} src={src} title={'The ' + p.city.id + ' city page'} width={PW} height={PH} tabIndex={-1} inert onLoad={(e) => { quiet(e.currentTarget); setReady(true); }} />
              {box ? <span className="v3-spot" style={{ left: box.x, top: box.y, width: box.w, height: box.h, ['--z' as string]: z } as CSSProperties} aria-hidden="true" /> : null}
            </div>
          </div>
          {!ready ? <p className="v3-win-wait v3-l">Opening the page</p> : null}
        </div>
      </div>
      <ol className="v3-steps" aria-label="Platform tour">
        {TOUR_STEPS.map((t, k) => (
          <li key={k} data-on={k === i ? '' : undefined} data-past={k < i ? '' : undefined} aria-current={k === i ? 'step' : undefined}>
            <span className="v3-steps-n v3-num">{String(k + 1).padStart(2, '0')}</span>
            <span className="v3-steps-c">{t.cap}</span>
            {k === i ? <span className="v3-steps-s">{missing ? t.sub + ' Not on the page yet.' : t.sub}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
