/* registrations.ts: what one Luma registration does to a city's list. The webhook,
   the desk's Sync and the check of one email all come through applyGuest, so they agree.
   - approved: the place is made (or brought up to date), matched on the address it is listed under; a registration
     for another city moves it only when it is the later one, and never once the person is checked in. No email goes
     out (owner, 2026-11-25): people sign in with their Supabase account and find their place there.
   - anything else (pending, waitlist, declined, invited): no place. A place that came from Luma for that city goes,
     unless the person is checked in. The account always stays. */
import { admin } from './supabase';
import { dropLumaPass, ensurePass, ensurePerson, norm, type Pass } from './people';
import { eventOfCity } from './events';
import { guestStatus, lumaBusy, lumaOn } from './luma';
import { forget } from './snapshot';
import { EVENT } from '@/lib/day-data';

export type CityLite = { id: string; name: string; planned_start: string; offset_min: number; luma_event_id?: string | null };
export type Registration = { email: string; name?: string | null; id?: string | null; status: string; registeredAt?: string | null; checkedInAt?: string | null };
export type Applied = 'made' | 'updated' | 'moved' | 'kept-later' | 'kept-held' | 'kept-checked-in' | 'gone' | 'stays-checked-in' | 'none';

const CITY_COLS = 'id, name, planned_start, offset_min, luma_event_id';
export async function cityByLumaEvent(eventId: string): Promise<CityLite | null> {
  const { data } = await admin().from('cities').select(CITY_COLS).eq('luma_event_id', eventId).maybeSingle();
  return data as CityLite | null;
}

export async function applyGuest(city: CityLite, g: Registration, how: 'hook' | 'sync' | 'check', opts: { by?: string | null } = {}): Promise<{ result: Applied; pass: Pass | null }> {
  const db = admin(), email = norm(g.email);
  if (!email || email.indexOf('@') < 1) return { result: 'none', pass: null };
  const say = (what: string, target?: string | null, data?: Record<string, unknown>) => db.from('log').insert({ who: opts.by || null, what, city: city.id, target: target || null, data: { how, ...(data || {}) } });

  /* an update that does not say the status (a name changed) changes no place */
  if (!g.status) return { result: 'none', pass: null };
  if (g.status !== 'approved') {
    const r = await dropLumaPass(email, city.id);
    if (r === 'gone') {
      await say('off the list (Luma: ' + g.status + ')', null, { email }); forget(city.id);
      /* registered in another city too: that place comes back from Luma */
      if (how === 'hook') { try { await lookUpOnLuma(email); } catch (e) { console.error('Luma look-up after a cancel failed:', e instanceof Error ? e.message : e); } }
      return { result: 'gone', pass: null };
    }
    if (r === 'checked-in') {
      await db.from('passes').update({ luma_status: g.status }).eq('event', await eventOfCity(city.id)).eq('list_email', email);
      await say('kept on the list: checked in (Luma: ' + g.status + ')', null, { email });
      return { result: 'stays-checked-in', pass: null };
    }
    return { result: 'none', pass: null };
  }

  const p = await ensurePerson(email, g.name || null);
  const r = await ensurePass(p, city.id, 'luma', opts.by || null, { guestId: g.id, status: g.status, registeredAt: g.registeredAt });
  if (r.kept) {
    await say(r.kept === 'held' ? 'second registration under another email; place kept' : r.kept === 'later' ? 'earlier registration; place kept in ' + r.pass.city : 'checked in elsewhere; place kept in ' + r.pass.city, p.id);
    return { result: r.kept === 'held' ? 'kept-held' : r.kept === 'later' ? 'kept-later' : 'kept-checked-in', pass: r.pass };
  }
  const result: Applied = r.made ? 'made' : r.moved ? 'moved' : 'updated';
  if (r.made) await say('on the list from Luma', p.id);
  if (r.moved) await say('moved from ' + r.moved + ' (later Luma registration)', p.id);
  if (r.made || r.moved) forget(city.id);
  if (g.checkedInAt) await lumaCheckIns(city, [{ email, checkedInAt: g.checkedInAt }], how, opts.by || null);
  return { result, pass: r.pass };
}

/* Checked in at Luma's door (its app scans the ticket): checked in here too, at Luma's time, as a host's check-in
   (submit opens for them). Only a place on this city's list that is not checked in yet; Luma taking a check-in back
   changes nothing here (a host may have checked them in). Returns how many were checked in. */
export async function lumaCheckIns(city: CityLite, guests: { email: string; checkedInAt?: string | null }[], how: 'hook' | 'sync' | 'check', by: string | null = null): Promise<number> {
  const at = new Map(guests.filter((g) => g.checkedInAt && !isNaN(Date.parse(g.checkedInAt))).map((g) => [norm(g.email), g.checkedInAt as string]));
  if (!at.size) return 0;
  const db = admin(), emails = Array.from(at.keys());
  let n = 0;
  for (let i = 0; i < emails.length; i += 200) {
    const { data } = await db.from('passes').select('id, list_email, person').eq('city', city.id).in('list_email', emails.slice(i, i + 200)).is('checked_in_at', null);
    for (const p of data || []) {
      const t = at.get(p.list_email as string)!;
      const { data: done } = await db.from('passes').update({ checked_in_at: new Date(t).toISOString(), checked_in_how: 'host', checked_in_by: null }).eq('id', p.id).is('checked_in_at', null).select('id').maybeSingle();
      if (done) { n++; await db.from('log').insert({ who: by, what: 'checked in on Luma', city: city.id, target: p.person, data: { how, at: t } }); }
    }
  }
  if (n) forget(city.id);
  return n;
}

/* Sign-in found no place for this email: ask each city's Luma event about it, once, and make the place from the
   latest approved registration (registered minutes ago, the webhook not here yet). Only with LUMA_API_KEY. */
export async function lookUpOnLuma(email: string): Promise<Pass | null> {
  if (!lumaOn() || lumaBusy()) return null;
  /* only this site's event: a run-through and Builder Day share the database, and a person on both lists gets this one;
     a city whose voting has closed is not asked (a place there changes nothing now), which spares Luma's limit */
  const { data } = await admin().from('cities').select('id, name, planned_start, offset_min, luma_event_id, vote_end').eq('event', EVENT.id).not('luma_event_id', 'is', null);
  const now = Date.now();
  const cities = ((data || []) as (CityLite & { vote_end: string | null })[]).filter((c) => !c.vote_end || Date.parse(c.vote_end) > now);
  if (!cities.length) return null;
  const found = await Promise.all(cities.map(async (c) => ({ c, g: await guestStatus(c.luma_event_id as string, email) })));
  const ok = found.filter((f) => f.g.status === 'approved').sort((a, b) => Date.parse(b.g.registeredAt || '0') - Date.parse(a.g.registeredAt || '0'));
  if (!ok.length) return null;
  const { c, g } = ok[0];
  const a = await applyGuest(c, { email, name: g.name, id: g.id, status: 'approved', registeredAt: g.registeredAt }, 'check');
  return a.pass;
}
