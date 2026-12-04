/* reactions.ts: press or take back a reaction, and read your own for a city. Anyone signed in, on any public entry but
   their own. The answer carries the entry's count of that kind, or null while the city's counts are hidden. */
import { admin } from './supabase';
import { entryIdOf } from './entry-id';
import { publicCity } from './snapshot';
import type { Person } from './people';
import type { ReactKind } from '@/lib/reactions';

export async function react(p: Person, city: string, no: number, kind: ReactKind, on: boolean): Promise<{ ok: true; count: number | null } | { ok: false; error: string; status: number }> {
  const id = await entryIdOf(city, no);
  if (!id) return { ok: false, error: 'That project is not in the list.', status: 404 };
  const db = admin();
  const { data: e } = await db.from('entries').select('owner, hidden_at, held_at').eq('id', id).maybeSingle();
  if (!e || e.hidden_at || e.held_at) return { ok: false, error: 'That project is not in the list.', status: 404 };
  if (e.owner === p.id) return { ok: false, error: 'You can react to everyone’s project but your own.', status: 409 };
  const w = on
    ? await db.from('reactions').upsert({ entry: id, person: p.id, kind }, { onConflict: 'entry,person,kind', ignoreDuplicates: true })
    : await db.from('reactions').delete().eq('entry', id).eq('person', p.id).eq('kind', kind);
  if (w.error) return { ok: false, error: 'That did not go through. Try again.', status: 500 };
  /* the snapshot catches up on its own refresh; a rebuild per press would cost every reader */
  const snap = await publicCity(city);
  if (snap?.hidden) return { ok: true, count: null };
  const { count } = await db.from('reactions').select('entry', { count: 'exact', head: true }).eq('entry', id).eq('kind', kind);
  return { ok: true, count: count ?? 0 };
}

/* your own reactions in a city, by entry number */
export async function mineIn(p: Person, city: string): Promise<Record<number, ReactKind[]>> {
  const { data } = await admin().from('reactions').select('kind, entries!inner(no, city)').eq('person', p.id).eq('entries.city', city);
  const out: Record<number, ReactKind[]> = {};
  (data || []).forEach((r) => { const e = (Array.isArray(r.entries) ? r.entries[0] : r.entries) as { no: number } | null; if (e) (out[e.no] ||= []).push(r.kind as ReactKind); });
  return out;
}
