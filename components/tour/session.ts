'use client';
import { useEffect, useState } from 'react';
import { at } from '@/lib/routes';
import { tourFetch } from './client';
import type { PublicTour } from './tenant';

/* The tour's live state on this screen, shared by every chapter slide so moving between them keeps it:
   - the tour project's public config (/api/tour/config), read once;
   - the tour session: an 8-character slug that namespaces what the live chapters create (a table, files, orders) on
     the tour project. Made on the first chapter shown, kept while the wall is open, cleaned up when the page goes
     (and swept on the server after two hours, for a laptop shut without a goodbye). */

type Config = Omit<PublicTour, 'city'> | null;
let config: Promise<Config> | null = null;
/* what the two answered, kept so the next chapter slide draws whole on its first frame (no blank frame, then the slide) */
let configDone: { c: Config } | null = null, slugDone: string | null = null;
let slug: Promise<string | null> | null = null;
let slugCity = '';

export function tourConfig(): Promise<Config> {
  if (!config) config = fetch(at('/api/tour/config')).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.supabaseUrl ? (j as Config) : null)).catch(() => null);
  void config.then((c) => { configDone = { c }; });
  return config;
}

function cleanup(s: string | null) {
  if (!s) return;
  /* a beacon carries no headers, so the city rides in the address (the route reads either) */
  const body = JSON.stringify({ scope: 'session', slug: s });
  const url = at('/api/tour/cleanup?city=' + encodeURIComponent(slugCity));
  if (navigator.sendBeacon) navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
}

function tourSession(city: string): Promise<string | null> {
  if (!slug) {
    slugCity = city;
    slug = tourFetch('/api/tour/session', { method: 'POST', headers: { 'x-tour-city': city } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && typeof j.slug === 'string' ? (j.slug as string) : null))
      .catch(() => null);
    void slug.then((s) => { if (s) slugDone = s; });
    void slug.then((s) => { if (s) window.addEventListener('pagehide', () => cleanup(s), { once: true }); });
    /* no session (not a host, or no project): try again on the next chapter */
    void slug.then((s) => { if (!s) slug = null; });
  }
  return slug;
}

/* the config and the session for a chapter on the wall of `city` */
export function useTour(city: string): { tour: PublicTour | null; ready: boolean; session: string | null } {
  const [tour, setTour] = useState<PublicTour | null>(() => (configDone?.c ? { ...configDone.c, city } : null));
  const [ready, setReady] = useState(() => !!configDone);
  const [session, setSession] = useState<string | null>(() => (slugCity === city ? slugDone : null));
  useEffect(() => {
    let off = false;
    void tourConfig().then((c) => {
      if (off) return;
      setTour((t) => (t && c && t.city === city ? t : c ? { ...c, city } : null));
      setReady(true);
      if (c) void tourSession(city).then((s) => { if (!off) setSession(s); });
    });
    return () => { off = true; };
  }, [city]);
  return { tour, ready, session };
}
