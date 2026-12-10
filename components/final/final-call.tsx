'use client';
/* The home page's call to the vote on the finalists: a ticket docked at the foot of the screen while the vote is open
   (/final; opened by an admin on the desk's Final tab), with the time left and the way in. It asks the server every
   20 s (an answer kept 5 s at the edge, so every home page costs little) and counts down on the server's clock.
   Motion (emil-animations): it is never in the first paint (it waits for the server's answer), so it always rises (a
   short travel and a fade, the panel token on the enter curve) and leaves quicker and quieter when it closes or is put
   away. Tokens drop to 0 under reduced motion, so it then appears and goes at once.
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
  useEffect(() => {
    let on = true;
    const read = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(at('/api/final/state'), { cache: 'no-store' });
        if (!r.ok) return;
        const next = await r.json() as FinalWindow;
        if (!on) return;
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
  const put = () => { setAway(w?.endsAt ?? null); try { sessionStorage.setItem(KEY, String(w?.endsAt ?? '')); } catch { /* private mode */ } };

  /* the site's own parts: a strip of cells (the state as the cities' open chip, the time left), the primary key, a quiet
     way to put it away. Green only on the live mark, as everywhere on the site */
  return (
    <aside className="fc" data-on={shown ? '' : undefined} aria-label="The vote on the finalists" aria-hidden={shown ? undefined : true} inert={!shown}>
      <Cells className="fc-cells" cells={[
        { k: 'Final vote', v: <Chip s="open" word="Open" /> },
        { k: 'Closes in', v: countdown(win.left), live: true },
      ]} />
      <Key href="/final" className="fc-go">Vote on the finalists</Key>
      <button type="button" className="fc-x" onClick={put} aria-label="Hide until the next vote"><span aria-hidden="true">×</span></button>
    </aside>
  );
}
