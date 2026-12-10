/* added-time.ts (server): how much time a host may still add to a place's clock. Hosts add 15 minutes in all (three
   presses of +5; +1 counts toward it), counted from the place's start (owner, 2026-12-10); a super admin is not held to
   it. Counted from the log the database's add_minutes writes, so the desk and the stage remote share one count. */
import { admin } from './supabase';

export const ADD_MAX = 15;

export async function addLeft(city: string): Promise<number> {
  const db = admin();
  const { data: c } = await db.from('cities').select('build_start').eq('id', city).maybeSingle();
  if (!c?.build_start) return ADD_MAX;
  const { data } = await db.from('log').select('data').eq('what', 'add minutes').eq('city', city).gte('at', c.build_start as string);
  const used = (data || []).reduce((s, r) => s + (Number((r.data as { mins?: number } | null)?.mins) || 0), 0);
  return Math.max(0, ADD_MAX - used);
}

/* the refusal, in the host's words; null when the minutes fit */
export async function addRefusal(city: string, mins: number): Promise<string | null> {
  const left = await addLeft(city);
  if (mins <= left) return null;
  return left > 0 ? 'Only ' + left + ' more minute' + (left === 1 ? '' : 's') + ' can be added here (' + ADD_MAX + ' in all). A super admin can add more.'
    : 'The ' + ADD_MAX + ' extra minutes for this place are used. A super admin can add more.';
}
