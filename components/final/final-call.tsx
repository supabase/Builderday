'use client';
/* The home page's call to the vote on the finalists, the one thing the home adds while the final runs (/final; opened by
   an admin on the desk's Final tab). It stays for as long as the vote is open: nothing puts it away.
   One card on the page's ground: the cities' open mark and the words, the time left under them, the way in as the
   kit's key set inside the card (never its edge), and a hairline along the foot that shortens as the time runs out.
   It asks the server every 5 s (an answer kept 2 s at the edge, the same for everyone) and counts down on the
   server's clock, so a change on the desk shows within a few seconds.
   Motion (emil-animations): it is never in the first paint (it waits for the server's answer), so it rises in (a short
   travel and a fade, the panel token on the enter curve) and leaves quicker and quieter when the vote closes. The time
   line moves at one speed (linear, a second's step a second). Under reduced motion nothing travels. */
import { useEffect, useState } from 'react';
import { at } from '@/lib/routes';
import type { FinalWindow } from '@/lib/server/final-vote';
import { countdown, useWindow } from './window';
import { Key } from '@/components/kit/kit';
import './final-call.css';

const EVERY = 5000;

export function FinalCall() {
  const [w, setW] = useState<FinalWindow | null>(null);
  useEffect(() => {
    let on = true;
    const read = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(at('/api/final/state'), { cache: 'no-store' });
        if (!r.ok) return;
        const next = await r.json() as FinalWindow;
        if (on) setW(next);
      } catch { /* the next read tries again */ }
    };
    void read();
    const i = window.setInterval(read, EVERY);
    const vis = () => { if (!document.hidden) void read(); };
    document.addEventListener('visibilitychange', vis);
    return () => { on = false; window.clearInterval(i); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const win = useWindow(w);
  const span = w?.endsAt != null && w.opensAt != null ? Math.max(1, w.endsAt - w.opensAt) : 1;
  /* full until the vote opens, so the line never grows in as the card arrives */
  const share = win.open ? Math.min(1, Math.max(0, win.left / span)) : 1;

  return (
    <aside className="fc" data-on={win.open ? '' : undefined} aria-label="The final vote" aria-hidden={win.open ? undefined : true} inert={!win.open}>
      <div className="fc-words">
        <p className="fc-h"><span className="fc-mark" aria-hidden="true">[+]</span>The final vote is open</p>
        <p className="fc-t">Closes in <span className="fc-n" aria-live="off">{countdown(win.left)}</span></p>
      </div>
      <Key href="/final" size="cell" className="fc-go">Vote on the finalists</Key>
      <span className="fc-line" aria-hidden="true"><i style={{ transform: 'scaleX(' + share.toFixed(4) + ')' }} /></span>
    </aside>
  );
}
