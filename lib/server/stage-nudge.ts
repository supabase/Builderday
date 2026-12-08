/* stage-nudge.ts: the walls follow their city's `stage` row through Realtime, and read the city's clock again whenever
   that row changes (lib/stage/realtime.ts); the clock itself is on `cities`, which the channel does not carry. A press
   that changes only the clock (the desk's Start, add minutes, end early, the pauses, the test run's clock) touches the
   row, so every wall shows it at once instead of at its next ten-second check. */
import { admin } from './supabase';

export async function nudgeStage(where: { city: string } | { event: string }): Promise<void> {
  const db = admin(), at = new Date().toISOString();
  const q = 'city' in where ? db.from('stage').update({ updated_at: at }).eq('city', where.city)
    : db.from('stage').update({ updated_at: at }).in('city', ((await db.from('cities').select('id').eq('event', where.event)).data || []).map((r) => r.id as string));
  await q;
}
