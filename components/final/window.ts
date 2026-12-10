'use client';
import { useEffect, useState } from 'react';
import { serverNow } from '@/lib/server-clock';
import type { FinalWindow } from '@/lib/server/final-vote';

/* the window counted down a second at a time on the server's clock: open, and how long is left */
export function useWindow(w: FinalWindow | null): { open: boolean; left: number; state: FinalWindow['state'] } {
  const [t, setT] = useState(w?.now || 0);
  useEffect(() => { const i = window.setInterval(() => setT(serverNow()), 1000); return () => window.clearInterval(i); }, []);
  if (!w || w.endsAt == null || w.opensAt == null) return { open: false, left: 0, state: 'not' };
  const at = Math.max(t, w.now);
  const state = at < w.opensAt ? 'not' : at < w.endsAt ? 'open' : 'closed';
  return { open: state === 'open', left: state === 'open' ? w.endsAt - at : 0, state };
}
export const countdown = (ms: number) => { const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0'); };


/* a clock time in the reader's own zone: empty in the server's HTML (its zone is not the reader's), filled in once the
   page runs in the browser */
export function useLocalTime(ms: number | null): string {
  const [here, setHere] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setHere(true), 0); return () => window.clearTimeout(id); }, []);
  return here && ms != null ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
}
