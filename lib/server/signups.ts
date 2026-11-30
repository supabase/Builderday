/* signups.ts: each city's sign-up facts for the preview's board and the wheel, at most five minutes old.
   - people: the places on the city's list in our database (the Luma webhook, the desk's Sync and the hosts fill it;
     a place goes when Luma says cancelled or declined).
   - status, from the city's Luma event: Sold out while its registration is closed (Luma shows it so), Waiting list when it is full,
     Filling up under 15% of the spots left, else Open. Without the Luma key, or when Luma does not answer, Open.
   - left: Luma's spots remaining, when it says (the ticket prints it while a city is filling up).
   - startsAt, endsAt: when the city's Luma event starts and ends (UTC ms; building is 90 minutes inside, started by the
     host), so a time changed on Luma reaches the pages within five
     minutes. The same read moves the city's planned_start in our database to it (the gate, the stage, the desk and the
     editor server read that), until the room's host starts the clock: a started city keeps its real times. A start
     more than two days from the event's date is taken as a mistake on Luma and left out. */
import { unstable_cache } from 'next/cache';
import type { WheelStatus } from '@/components/wheel/click';
import { EPOCH, EVENT } from '@/lib/day-data';
import { admin } from './supabase';
import { lumaOn } from './luma';
import { forgetGate } from './gate';

export type Signup = { people: number; status: WheelStatus; left?: number | null; startsAt?: number | null; endsAt?: number | null };

type LumaEvent = { registration_open?: boolean; max_capacity?: number | null; spots_remaining?: number | null; waitlist_status?: string; start_at?: string | null; end_at?: string | null };
type Luma = { status: WheelStatus; left: number | null; startsAt: number | null; endsAt: number | null };
const DAY = 86400000;
/* Luma's start, when it is a real time near the event's date */
const startOf = (s?: string | null) => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) && Math.abs(t - EPOCH) < 2 * DAY ? t : null; };
async function lumaStatus(eventId: string): Promise<Luma> {
  try {
    const r = await fetch('https://public-api.luma.com/v1/event/get?api_id=' + encodeURIComponent(eventId), { headers: { accept: 'application/json', 'x-luma-api-key': process.env.LUMA_API_KEY || '' }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return { status: 'open', left: null, startsAt: null, endsAt: null };
    const e = ((await r.json()) as { event?: LumaEvent }).event || {};
    const cap = e.max_capacity ?? null, left = e.spots_remaining ?? null, startsAt = startOf(e.start_at), ends = startOf(e.end_at), endsAt = startsAt != null && ends != null && ends > startsAt ? ends : null;
    if (e.registration_open === false) return { status: 'sold', left, startsAt, endsAt };
    if (cap && left != null) { if (left <= 0) return { status: 'full', left, startsAt, endsAt }; if (left / cap < 0.15) return { status: 'nearing', left, startsAt, endsAt }; }
    return { status: 'open', left, startsAt, endsAt };
  } catch { return { status: 'open', left: null, startsAt: null, endsAt: null }; }
}

async function read(): Promise<Record<string, Signup>> {
  const db = admin();
  const { data: cities, error: cityError } = await db.from('cities').select('id, luma_event_id, planned_start, build_start').eq('event', EVENT.id);
  if (cityError) throw new Error(cityError.message);
  /* one exact count per city, in parallel: no rows come back, so it holds past the API's 1000-row page */
  const out: Record<string, Signup> = {};
  await Promise.all((cities || []).map(async (c: { id: string; luma_event_id: string | null; planned_start: string | null; build_start: string | null }) => {
    const [{ count, error }, luma] = await Promise.all([
      db.from('passes').select('id', { count: 'exact', head: true }).eq('event', EVENT.id).eq('city', c.id),
      lumaOn() && c.luma_event_id ? lumaStatus(c.luma_event_id) : Promise.resolve<Luma>({ status: 'open', left: null, startsAt: null, endsAt: null }),
    ]);
    if (error) throw new Error(error.message);
    /* Luma moved the start: follow it, unless the room has started (a failed write leaves the old time, tried again next read) */
    const planned = c.planned_start ? Date.parse(c.planned_start) : NaN;
    if (luma.startsAt != null && !c.build_start && luma.startsAt !== planned) {
      const { error: moveError } = await db.from('cities').update({ planned_start: new Date(luma.startsAt).toISOString() }).eq('id', c.id).is('build_start', null);
      if (!moveError) forgetGate();
    }
    out[c.id] = { people: count || 0, status: luma.status, left: luma.left, startsAt: luma.startsAt, endsAt: luma.endsAt };
  }));
  return out;
}

export const signups = unstable_cache(async () => { try { return await read(); } catch { return null; } }, ['signups'], { revalidate: 300 });
