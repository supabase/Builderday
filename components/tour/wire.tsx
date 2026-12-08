'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, m } from 'motion/react';

/* The wire: every real request a live tour slide makes, printed along the slide's foot as it happens (method, path,
   status, rows, time), so the room sees from the back that the wall is talking to a real database. One element, the
   same place and size on every live slide (deck plan, section 4). The base is calm: the newest line is lit for a few
   seconds, then settles; at most two lines (the newest and the one before); older lines step up, nothing scrolls, nothing types letter by letter.

   Requests are recorded at the source: `wireFetch` for the slides' own REST calls and the tour project's supabase-js
   clients (components/tour/client.ts), `record` for the tour's server routes (which say, in an x-tour-call header,
   which call they made on the project) and for Realtime's messages. */

/* status: an HTTP status, or a word for what is not HTTP (a Realtime message: "sent") */
export type WireLine = { id: number; at: number; method: string; path: string; status: number | string; rows: number | null; ms: number; who?: string };

let seq = 0;
let lines: WireLine[] = [];
const subs = new Set<() => void>();
const emit = () => { for (const f of subs) f(); };

export function record(l: Omit<WireLine, 'id' | 'at'>): void {
  lines = [...lines, { ...l, path: l.path.startsWith('realtime:') ? l.path : tidyPath(l.path), id: ++seq, at: Date.now() }].slice(-12);
  emit();
}

/* the path as the room should read it: the host gone, the noise of select= and order= gone, filters kept */
export function tidyPath(url: string): string {
  try {
    const u = new URL(url, 'http://x');
    const q = [...u.searchParams.entries()].filter(([k]) => k !== 'select' && k !== 'order' && k !== 'apikey' && k !== 'token');
    /* a session's own table (notes_ab12cd34) is called what the slide calls it: notes */
    return u.pathname.replace(/\/(\w+?)_[a-z0-9]{8}\b/, '/$1') + (q.length ? '?' + q.map(([k, v]) => k + '=' + v).join('&') : '');
  } catch { return url; }
}

/* rows a PostgREST answer carries: its Content-Range total, or the length of a JSON array */
async function rowsOf(res: Response): Promise<number | null> {
  const range = res.headers.get('content-range');
  if (range) { const n = range.split('/')[1]; if (n && n !== '*') return Number(n); const [a, b] = range.split('/')[0].split('-').map(Number); if (Number.isFinite(a) && Number.isFinite(b)) return b - a + 1; }
  if (!(res.headers.get('content-type') ?? '').includes('json')) return null;
  try { const j = await res.clone().json(); return Array.isArray(j) ? j.length : null; } catch { return null; }
}

/* fetch, recorded on the wire, as someone (the Auth slides' point: who asked). A failure records status 0. */
export const wireFetchAs = (who?: string): typeof fetch => async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
  const t0 = performance.now();
  try {
    const res = await fetch(input, init);
    const ms = Math.round(performance.now() - t0);
    void rowsOf(res).then((rows) => record({ method, path: tidyPath(url), status: res.status, rows, ms, who }));
    return res;
  } catch (e) {
    record({ method, path: tidyPath(url), status: 0, rows: null, ms: Math.round(performance.now() - t0), who });
    throw e;
  }
};
export const wireFetch: typeof fetch = wireFetchAs();

function useLines(since: number): WireLine[] {
  const all = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => lines, () => lines);
  return all.filter((l) => l.at >= since).slice(-2);
}

/* how long the newest line stays lit (ms): the deck plan's three-second hold for a changed value */
const LIT = 3000;
/* the wall's enter time (--st-enter, from the stage's motion config), in seconds */
const enterS = () => { const v = typeof document === 'undefined' ? '' : getComputedStyle(document.querySelector('.sw') ?? document.documentElement).getPropertyValue('--st-enter').trim(); const ms = parseFloat(v); return Number.isFinite(ms) && ms > 0 ? ms / 1000 : 0.45; };

export function Wire({ since }: { since: number }) {
  const shown = useLines(since);
  const [now, setNow] = useState(() => Date.now());
  /* re-render once the newest line's lit time is over, so it settles */
  const last = shown[shown.length - 1];
  useEffect(() => {
    if (!last) return;
    const left = last.at + LIT - Date.now();
    if (left <= 0) return;
    const t = window.setTimeout(() => setNow(Date.now()), left + 20);
    return () => window.clearTimeout(t);
  }, [last]);
  return (
    <div className="tour-wire" aria-hidden="true" data-empty={shown.length === 0 ? '' : undefined}>
      <ol>
        <AnimatePresence initial={false} mode="popLayout">
          {shown.map((l) => {
            const lit = l === last && now - l.at < LIT, bad = typeof l.status === 'number' && (l.status === 0 || l.status >= 400), none = l.rows === 0 && l.method !== 'GET';
            return (
              <m.li
                key={l.id}
                layout="position"
                data-lit={lit ? '' : undefined}
                data-bad={bad ? '' : undefined}
                data-none={none ? '' : undefined}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: enterS(), ease: [0.32, 0.72, 0, 1] }}
              >
                <b>{l.method}</b>
                <span className="tour-wire-path">{l.who ? <i>{l.who}</i> : null}{l.path}</span>
                <span>{l.status || 'failed'}</span>
                <span>{l.rows === null ? '' : l.rows + (l.rows === 1 ? ' row' : ' rows')}</span>
                <span>{l.ms} ms</span>
              </m.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </div>
  );
}
