import type { Metadata } from 'next';
import { dbAnonKey, dbUrl } from '@/lib/server/env';
import { createHash } from 'node:crypto';
import { DeskLive, type Load } from '@/components/desk/live';
import { mailDriver } from '@/lib/server/mail';
import { deskUser } from '@/lib/server/roles';
import { deskState } from '@/lib/server/desk';
import { offline } from '@/lib/server/http';

export const metadata: Metadata = { title: 'Desk', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
/* beside the database (Tokyo), so the first state is read in a few short round trips */

/* /desk: admins, hosts and scouts. ?event=<id> opens an event, ?city=<id> one of its places, ?tab= a screen. Signing
   in is a Supabase account. The first state is read here, so the desk arrives drawn. */
type Q = Record<string, string | string[] | undefined>;
export default async function DeskPage({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === 'string' && /^[a-z0-9-]{1,60}$/.test(v) ? v : null);
  const event = one(q.event), city = one(q.city), tab = one(q.tab);
  return <DeskLive event={event} city={city} tab={tab || undefined} mail={mailDriver()} initial={await first(event, city, tab)} drawnAt={drawnAt()} db={{ url: dbUrl(), anon: dbAnonKey() }} />;
}

/* when the server drew the page (the desk's first render counts minutes from it) */
function drawnAt() { return Date.now(); }

async function first(event: string | null, city: string | null, tab: string | null): Promise<Load> {
  if (offline()) return { kind: 'loading' };
  try {
    const d = await deskUser();
    if ('error' in d) return d.status === 401 ? { kind: 'in', why: /code from your email/.test(d.error) ? d.error : undefined } : { kind: 'no', text: d.error, role: d.status === 403 };
    const s = await deskState(d, { event, city, tab });
    /* the same tag the state route gives, so the first poll is a 304 */
    const etag = '"' + createHash('sha1').update(JSON.stringify(s)).digest('base64url').slice(0, 22) + '"';
    return { kind: 'ok', s, etag };
  } catch { return { kind: 'loading' }; }
}
