'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import type { WheelCfg } from '@/components/wheel/config';
import { wheelVars } from '@/components/wheel/wheel';
import { mountDotGlobes } from '@/components/wheel/dot-globes';
import { FoldHeader, type Acct, type HeaderAction, type Part } from '@/components/preview/fold/header';
import { clampFold, foldVars } from '@/components/preview/fold/config';
import { jumpTo, jumpTop, useLit } from '@/components/preview/fold/motion';
import { DayScreen } from '@/components/day/shared';
import { useForms } from '@/components/forms/forms-provider';
import { useFormsState, useMe } from '@/components/forms/store';
import { cellState, openAccount } from '@/components/account/account';
import { CODE } from '@/lib/places';
import type { Item } from '@/components/board/announce';
import { Wire } from './parts';
import foldSaved from '@/saved/fold.config.json';
import '@/components/board/board.css';
import '@/components/day/explain.css';
import '@/components/preview/fold/fold.css';
import '@/components/day/ending.css';
import './air.css';

/* The day pages' frame: the preview's machine (its ground, its glass, its header) around the day's own parts.
   - The header is the preview's FoldHeader (the page's parts, the action cell with a dot globe on the city it acts on,
     Sign in). On the home (wait) its cells come in once the hero is mostly gone, as on the preview, since the home's
     first screen is the preview's wheel; on a city page they are on from the first paint. The paper ground comes in
     once the page scrolls.
   - The cell of the part on screen is lit; a press on a cell lands on its part.
   - The page's ground is in the server's HTML (as on the preview), so the first paint is already it. */

export function AirShell({ wheel, parts, action, near, wire, children, foot, label, plain = false, wait = false, home }: {
  /* the home's address, on every page but the home: the header's mark goes there */
  home?: string;
  /* wait: the header's cells come in after the first screen, as on the preview (the home) */
  wait?: boolean;
  /* plain: the ground is flat black, with no screen over it (no grain, no glass) */
  plain?: boolean;
  wheel: WheelCfg; parts: Part[];
  /* the header's action, and the place its small globe faces */
  action: HeaderAction; near: { lat: number; lon: number };
  /* the wire in the header (header: beside the mark, strip: under the bar); 'page' wires are the page's own */
  wire?: { items: Item[]; rate: number; hold: number; at: 'header' | 'strip'; ch: number; label: string; empty: string; paused?: boolean } | null;
  children: ReactNode; foot?: ReactNode; label: string;
}) {
  const fold = useMemo(() => clampFold(foldSaved), []);
  const [paper, setPaper] = useState(false), [past, setPast] = useState(!wait);
  const lens = useRef<HTMLSpanElement>(null), main = useRef<HTMLElement>(null), first = useRef<HTMLDivElement>(null);

  /* the person, after /api/me answers (the first paint is the signed-out page) */
  const forms = useForms(), fs = useFormsState(), me = useMe(), pass = me?.pass ?? null;
  const signIn = useMemo(() => (forms ? () => openAccount(forms) : undefined), [forms]);
  const acct: Acct | null = useMemo(() => {
    if (!forms) return null;
    return { state: cellState(fs.signedIn, me), code: pass ? CODE[pass.city] || pass.city.slice(0, 3).toUpperCase() : '', cityName: pass?.cityName || '', merged: false, top: true, open: signIn! };
  }, [forms, fs.signedIn, me, pass, signIn]);

  useEffect(() => {
    const on = () => setPaper(window.scrollY > 8);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  /* past the first screen (most of it gone): the cells flap in */
  useEffect(() => {
    const el = first.current; if (!wait || !el) return;
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < 0)); io.observe(el);
    return () => io.disconnect();
  }, [wait]);
  /* the lit cell is the part that crosses the reading line (above the first part, the hero, none is); a press on a
     cell lights it at once and holds it through the jump; the ending lights none */
  const [lit, holdLit] = useLit(() => main.current?.parentElement ?? main.current);
  useEffect(() => (wheel.globe === 'ascii' ? mountDotGlobes(document, wheel) : undefined), [wheel]);
  const jump = useCallback((id: string, e: MouseEvent) => {
    e.preventDefault();
    const byKey = e.detail === 0;
    if (id === 'top') { jumpTop(fold.jump, { min: fold.scrollMin, max: fold.scrollMax, ease: fold.scrollEase, byKey }); holdLit(null); return; }
    const el = document.getElementById(id); if (!el) return;
    const ms = jumpTo(id, fold.jump, { ms: fold.rollMs, bar: fold.rollBar, ease: 'cubic-bezier(0.23, 1, 0.32, 1)', byKey, scroller: main.current, min: fold.scrollMin, max: fold.scrollMax, glide: fold.scrollEase });
    holdLit(id, ms);
  }, [fold, holdLit]);
  /* the ending's links to the page's own parts (How it works, Prizes, Questions) take the header's jump, as on the
     preview; a modified click keeps the browser's own way */
  const footJump = useCallback((e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const h = (e.target as Element).closest('a')?.getAttribute('href');
    if (!h || !h.startsWith('#') || !document.getElementById(h.slice(1))) return;
    jump(h.slice(1), e);
  }, [jump]);
  const flap = useMemo(() => ({ flapMs: fold.flapMs, flaps: 0, stagger: fold.flapStagger }), [fold.flapMs, fold.flapStagger]);

  return (
    <div className="pf oa" data-wire={wire?.at} data-dir="line" data-glass="today" data-small="dots" data-plain={plain ? '' : undefined} style={{ ...wheelVars(wheel), ...foldVars(fold) } as CSSProperties}>
      <style>{plain ? ':root:has(.pf){--pf-paper:var(--bd-ground, #0c0d0d)}' : `:root:has(.pf){--pf-paper:rgb(${wheel.paper} ${wheel.paper + 1} ${wheel.paper + 1})}`}</style>
      {/* the screen (scan lines and fringe on the big type) is on with the flat ground too */}
      <DayScreen />
      <div className="pf-hdr-wrap">
        <FoldHeader home={home} mark={wheel.mark} on={past} paper={paper || (wait && past)} parts={parts} lit={lit} lens={lens} jump={jump} flap={flap} topLink={false}
          reg={{ href: action.href ?? '#', city: '', waiting: false }} dot={{ lat: near.lat, lon: near.lon }} acct={acct} action={action}
          ticker={wire ? <div className="oa-ticker" data-at={wire.at} style={{ ['--wire-ch' as string]: wire.ch }}><Wire compact items={wire.items} rate={wire.rate} hold={wire.hold} label={wire.label} empty={wire.empty} paused={wire.paused} /></div> : null} />
      </div>
      <main ref={main} className="oa-main" id="day" aria-label={label}>
        {wait ? <div ref={first} className="oa-sentinel" aria-hidden="true" /> : null}
        {children}
      </main>
      {foot ? <div className="pf-foot" data-part="" onClick={footJump}>{foot}</div> : null}
    </div>
  );
}
