import { at } from './routes';

/* The server's time in the browser. A computer's clock can be far off while its screen shows the right time (a laptop
   set to the wrong time zone shows the local hour, but its real time is an hour out), so every countdown, open and
   close on the public pages follows the server: the browser's clock plus the gap measured against /api/time. The gap
   is asked once when a page first needs it and again every ten minutes; listeners hear when it changes. */

let skew = 0, asked = 0, best = Infinity;
const subs = new Set<() => void>();

/* ms since 1970 by the server's clock */
export function serverNow(): number { ask(); return Date.now() + skew; }

/* the time an answer was made, from its own field: the quickest round trip gives the closest gap */
function learn(server: number, t0: number, t1: number) {
  const rtt = t1 - t0;
  if (!isFinite(server) || rtt < 0 || rtt > 10000) return;
  if (rtt > best * 2 && Date.now() - asked < 600000) return;
  best = Math.min(best, rtt);
  const next = server - (t0 + t1) / 2;
  if (Math.abs(next - skew) < 250) return;
  skew = next;
  subs.forEach((f) => f());
}

function ask() {
  if (typeof window === 'undefined') return;
  const t = Date.now();
  if (asked && t - asked < 600000) return;
  asked = t;
  const t0 = Date.now();
  fetch(at('/api/time'), { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() as Promise<{ now: number }> : null))
    .then((j) => { if (j) learn(j.now, t0, Date.now()); })
    .catch(() => { asked = 0; });
}

/* listen for the gap changing (and ask for it if not yet asked); returns the way to stop */
export function onServerClock(fn: () => void): () => void {
  subs.add(fn);
  ask();
  return () => { subs.delete(fn); };
}

/* ask again now and then: a page left open all day keeps the server's time */
export function keepServerClock() { ask(); }
