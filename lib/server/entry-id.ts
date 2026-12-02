/* entry-id.ts: the pages name a project by its number in a city; the database functions take its id. Only this site's
   event: a vote or a reaction here never reaches another event's entries. */
import { admin } from './supabase';
import { EVENT } from '@/lib/day-data';

export async function entryIdOf(city: string, no: number): Promise<string | null> {
  if (!Number.isInteger(no) || no <= 0) return null;
  const { data } = await admin().from('entries').select('id').eq('city', city).eq('event', EVENT.id).eq('no', no).maybeSingle();
  return data?.id ?? null;
}
