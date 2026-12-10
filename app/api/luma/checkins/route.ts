/* GET /api/luma/checkins: every five minutes from Vercel's cron, the check-ins Luma's door made that did not reach us by
   the webhook (Luma asked us to wait, or a delivery was lost). For each place whose doors are from 30 minutes ago to
   six hours on, or whose clock is running, the Luma guest list is read and anyone Luma has checked in is checked in
   here (lumaCheckIns: only a place on that city's list, not checked in yet, at Luma's time). One place at a time, a
   short pause between, so Luma's limit is not hit; a place Luma refuses is tried at the next round.
   Only Vercel's cron (CRON_SECRET) may run it, as /api/checks. */
import { timingSafeEqual } from 'node:crypto';
import { no, ok } from '@/lib/server/http';
import { admin } from '@/lib/server/supabase';
import { approvedGuests, lumaOn } from '@/lib/server/luma';
import { lumaCheckIns, type CityLite } from '@/lib/server/registrations';
import { EVENT } from '@/lib/day-data';

const MIN = 60_000;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') return no('Not allowed.', 401);
  if (secret) {
    const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + secret);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return no('Not allowed.', 401);
  }
  if (!lumaOn()) return ok({ places: 0, why: 'Luma off' });
  const db = admin(), now = Date.now();
  const { data: cs } = await db.from('cities').select('id, name, planned_start, offset_min, luma_event_id, build_start, vote_end').eq('event', EVENT.id).not('luma_event_id', 'is', null).order('i');
  const open = ((cs || []) as (CityLite & { build_start: string | null; vote_end: string | null })[]).filter((c) => {
    const doors = Date.parse(c.planned_start), running = !!c.build_start && (!c.vote_end || Date.parse(c.vote_end) > now - 30 * MIN);
    return running || (now > doors - 30 * MIN && now < doors + 6 * 60 * MIN);
  });
  const per: { city: string; checkedIn?: number; error?: string }[] = [];
  for (const c of open) {
    try { per.push({ city: c.id, checkedIn: await lumaCheckIns(c, await approvedGuests(c.luma_event_id as string), 'sync') }); }
    catch (e) { per.push({ city: c.id, error: e instanceof Error ? e.message : 'Luma did not answer.' }); }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return ok({ places: open.length, per });
}

export const maxDuration = 120;
export const dynamic = 'force-dynamic';
