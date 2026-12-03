'use client';
import { useEffect } from 'react';

/* A link to a part of a page (/#final from a city page) lands on it once the page has drawn. The browser's own jump
   happens while the page is still streaming in, before the part exists, so on a slow answer it gave up and the page
   stayed on its first screen. This finds the part after the page is in and follows it while the layout above it
   settles (pictures, fonts), for a second and a half at most, and stops as soon as the visitor scrolls themselves. */
export function useHashLand() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id || !/^[\w-]{1,60}$/.test(id)) return;
    let alive = true, n = 0, t = 0;
    const stop = () => { alive = false; window.clearTimeout(t); };
    const land = () => {
      if (!alive) return;
      const el = document.getElementById(id);
      if (el) {
        const top = el.getBoundingClientRect().top;
        const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
        if (Math.abs(top - margin) > 4) el.scrollIntoView({ block: 'start' });
      }
      if (++n < 8) t = window.setTimeout(land, 200);
    };
    t = window.setTimeout(() => window.requestAnimationFrame(land), 0);
    const opts = { passive: true, once: true } as const;
    window.addEventListener('wheel', stop, opts); window.addEventListener('touchstart', stop, opts); window.addEventListener('keydown', stop, { once: true });
    return () => { stop(); window.removeEventListener('wheel', stop); window.removeEventListener('touchstart', stop); window.removeEventListener('keydown', stop); };
  }, []);
}
