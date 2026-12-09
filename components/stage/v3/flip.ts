'use client';
import { useLayoutEffect, useRef } from 'react';
import { wallTimes } from '@/components/shared/moves';

/* A list on the wall whose rows change places (a ranking, the newest projects, a feed): each row slides from where it
   was to where it is now, on the wall's move timing; a row that comes in fades up; one that leaves is gone. Rows are
   measured inside their own list (offsetTop), so nothing outside it (the wall's frame, a scaled copy, a view fading
   in around it) can throw the slide off, which is what made rows moving down jump a row before sliding.
   Put data-k on each row and pass the rows' keys in order; it measures only when that order changes. */
export function useFlip<T extends HTMLElement>(order: string) {
  const ref = useRef<T>(null);
  const last = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const rows = [...list.children].filter((x): x is HTMLElement => x instanceof HTMLElement && !!x.dataset.k);
    const now = new Map(rows.map((r) => [r.dataset.k!, r.offsetTop]));
    const before = last.current;
    last.current = now;
    if (!before) return;
    const t = wallTimes(), move = Math.round(Number(t.move.duration ?? 0) * 1000), enter = Math.round(Number(t.enter.duration ?? 0) * 1000);
    if (!move) return;
    const curve = (e: unknown) => (Array.isArray(e) ? 'cubic-bezier(' + e.join(',') + ')' : 'ease');
    for (const r of rows) {
      const k = r.dataset.k!, from = before.get(k), to = now.get(k)!;
      if (from === undefined) {
        /* a new row: fades up, unless its own CSS entrance is already playing */
        if (enter && !r.getAnimations().some((a) => a instanceof CSSAnimation)) r.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: enter, easing: curve(t.enter.ease), fill: 'backwards' });
        continue;
      }
      /* a row still sliding from the last change starts from where it is on screen, not where it was going */
      const going = r.getAnimations().filter((a) => !(a instanceof CSSAnimation));
      const shown = going.length ? from + new DOMMatrix(getComputedStyle(r).transform).m42 : from;
      going.forEach((a) => a.cancel());
      if (Math.abs(shown - to) < 0.5) continue;
      r.animate([{ transform: `translateY(${shown - to}px)` }, { transform: 'none' }], { duration: move, easing: curve(t.move.ease) });
    }
  }, [order]);
  return ref;
}
