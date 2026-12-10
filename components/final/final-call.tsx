'use client';
/* The home page's call to the vote on the finalists: a ticket docked at the foot of the screen while the vote is open
   (/final; opened by an admin on the desk's Final tab), with the time left and the way in. It asks the server every
   20 s (an answer kept 5 s at the edge, so every home page costs little) and counts down on the server's clock.
   Motion (emil-animations): already open when the page loads, it is simply there; it rises (a short travel and a fade,
   the panel token on the enter curve) only when the vote opens while the page is open, and leaves quicker and quieter
   when it closes or is put away. Tokens drop to 0 under reduced motion, so it then appears and goes at once.
   Put away (×) holds until the vote opens again (keyed on its close time). */
import { useEffect, useState } from 'react';
import { at } from '@/lib/routes';
import type { FinalWindow } from '@/lib/server/final-vote';
import { countdown, useWindow } from './window';
import { Cells, Chip, Key } from '@/components/kit/kit';
import './final-call.css';

const EVERY = 20000, KEY = 'hackday-final-call';

export function FinalCall() {
  const [w, setW] = useState<FinalWindow | null>(null);
  /* nothing shows before the first answer, so reading the browser's note here cannot differ from the server's HTML */
  const [away, setAway] = useState<number | null>(() => { if (typeof window === 'undefined') return null; try { return Number(sessionStorage.getItem(KEY)) || null; } catch { return null; } });
  /* still until the vote has been seen closed: open at load, the dock is simply there; once seen closed, opening
     later rises and closing sinks */
  const [still, setStill] = useState(true);
  useEffect(() => {
    let on = true;
    const read = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(at('/api/final/state'), { cache: 'no-store' });
        if (!r.ok) return;
        const next = await r.json() as FinalWindow;
        if (!on) return;
        if (next.state !== 'open') setStill(false);
        setW(next);
      } catch { /* the next read tries again */ }
    };
    void read();
    const i = window.setInterval(read, EVERY);
    const vis = () => { if (!document.hidden) void read(); };
    document.addEventListener('visibilitychange', vis);
    return () => { on = false; window.clearInterval(i); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const win = useWindow(w);
  const shown = win.open && away !== w?.endsAt;
  const put = () => { setStill(false); setAway(w?.endsAt ?? null); try { sessionStorage.setItem(KEY, String(w?.endsAt ?? '')); } catch { /* private mode */ } };

  /* the site's own parts: a strip of cells (the state as the cities' open chip, the time left), the primary key, a quiet
     way to put it away. Green only on the live mark, as everywhere on the site */
  return (
    <aside className="fc" data-on={shown ? '' : undefined} data-still={still && win.open ? '' : undefined} aria-label="The vote on the finalists" aria-hidden={shown ? undefined : true} inert={!shown}>
      <Cells className="fc-cells" cells={[
        { k: 'Final vote', v: <Chip s="open" word="Open" /> },
        { k: 'Closes in', v: countdown(win.left), live: true },
      ]} />
      <Key href="/final" className="fc-go">Vote on the finalists</Key>
      <button type="button" className="fc-x" onClick={put} aria-label="Hide until the next vote"><span aria-hidden="true">×</span></button>
    </aside>
  );
}
