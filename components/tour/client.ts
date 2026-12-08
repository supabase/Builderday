'use client';
import { createBrowserClient } from '@supabase/ssr';
import { at } from '@/lib/routes';
import { activeTour } from './tenant';

/* Browser clients for the tour project, and the tour's own routes. Builder Day's own client (lib/supabase) stays
   Builder Day's: the tour reads its separate project. */

/* one shared client for the chapters; its own storage key, so it never touches Builder Day's sign-in */
let shared: ReturnType<typeof createBrowserClient> | null = null;
export function createClient() {
  const t = activeTour();
  if (!shared) shared = createBrowserClient(t.supabaseUrl, t.publishableKey, { isSingleton: false, auth: { storageKey: 'bd-tour', persistSession: false } });
  return shared;
}

/* a client with its own websocket, for the realtime chapter's two panes */
export function createRealtimePeer() {
  const t = activeTour();
  return createBrowserClient(t.supabaseUrl, t.publishableKey, { isSingleton: false, auth: { storageKey: 'bd-tour-peer', persistSession: false } });
}

/* a call to the tour's routes (/api/tour/*): under the site's base path, with the wall's city, which the routes check
   for a host (lib/tour/server/guard.ts) */
export function tourFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const h = new Headers(init.headers);
  try { h.set('x-tour-city', activeTour().city); } catch { /* no tour configured: the route says so */ }
  return fetch(at(path), { ...init, headers: h });
}
