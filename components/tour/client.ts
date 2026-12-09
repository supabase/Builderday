'use client';
import { createBrowserClient } from '@supabase/ssr';
import { at } from '@/lib/routes';
import { activeTour } from './tenant';
import { record, tidyPath, wireFetch } from './wire';

/* Browser clients for the tour project, and the tour's own routes. Builder Day's own client (lib/supabase) stays
   Builder Day's: the tour reads its separate project. */

/* one shared client for the chapters; its own storage key, so it never touches Builder Day's sign-in */
let shared: ReturnType<typeof createBrowserClient> | null = null;
export function createClient() {
  const t = activeTour();
  if (!shared) shared = createBrowserClient(t.supabaseUrl, t.publishableKey, { isSingleton: false, auth: { storageKey: 'bd-tour', persistSession: false }, global: { fetch: wireFetch } });
  return shared;
}

/* a client with its own websocket, for the realtime chapter's two panes */
export function createRealtimePeer() {
  const t = activeTour();
  return createBrowserClient(t.supabaseUrl, t.publishableKey, { isSingleton: false, auth: { storageKey: 'bd-tour-peer', persistSession: false }, global: { fetch: wireFetch } });
}

/* a call to the tour's routes (/api/tour/*): under the site's base path, with the wall's city, which the routes check
   for a host (lib/tour/server/guard.ts) */
export function tourFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const h = new Headers(init.headers);
  try { h.set('x-tour-city', activeTour().city); } catch { /* no tour configured: the route says so */ }
  const t0 = performance.now();
  const method = (init.method ?? 'GET').toUpperCase();
  return fetch(at(path), { ...init, headers: h }).then((res) => {
    /* on the wire: the call the route made on the tour project (its x-tour-call header, "POST /rest/v1/rpc/…"); a
       route that failed shows as itself, so a failure is never silent; a read for the slide's own drawing that went
       well says nothing */
    const call = res.headers.get('x-tour-call');
    if (call) { const [m, ...rest] = call.split(' '); record({ method: m, path: tidyPath(rest.join(' ')), status: res.status, rows: rowsHeader(res), ms: Math.round(performance.now() - t0) }); }
    else if (!res.ok) record({ method, path: tidyPath(path), status: res.status, rows: null, ms: Math.round(performance.now() - t0) });
    return res;
  }, (err: unknown) => {
    record({ method, path: tidyPath(path), status: 0, rows: null, ms: Math.round(performance.now() - t0) });
    throw err;
  });
}

function rowsHeader(res: Response): number | null {
  const r = res.headers.get('x-tour-rows');
  return r === null || r === '' ? null : Number(r);
}
