/* final-vote.ts: the Supabase team's vote on the finalists (2026-12-10). Private to the team (Tomás, 2026-12-11: "only
   for supabase.io accounts ... still private for us only"): /final, its API and the vote are for Supabase accounts
   only (isStaff). Every closed place's top N in one list, in a city ranking's look, FINAL_VOTES votes each, one a
   project, never their own. No timer (2026-12-11): the vote is open until the winners are published, and publishing
   closes it. Only the pickers (FINAL_PICKERS: Jonny, Tomás and Dion) enter the global 1st to 3rd and publish them, on
   the desk's Final tab. (final_vote_window, from an earlier timed version, is no longer read.) The tables have no policy: only the server reads and writes them. */
import { admin, asUser } from './supabase';
import { eventById } from './events';
import { ENTRY_COLS, entryOfRow } from './desk';
import { ranked, rankValue } from '@/lib/event/format';
import { EVENT } from '@/lib/day-data';
import { FINAL_VOTES } from '@/lib/event/desk';
import { isStaff } from '@/lib/signin';

/* who runs the final: sees the desk's Final tab, enters 1st to 3rd and publishes (Tomás, 2026-12-11). The people named
   here always do; they add others on the tab (final_pickers), who may add and remove more. Read once a few seconds a
   server; a change on this server is seen at once. */
const BASE = (process.env.FINAL_PICKERS || 'dion.zeneli@supabase.io,jonny@supabase.io,tomas.pozo@supabase.io').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
const norm = (e: string) => e.trim().toLowerCase();
const kept = new Map<string, { at: number; list: string[] }>();
async function added(event: string): Promise<string[]> {
  const k = kept.get(event);
  if (k && Date.now() - k.at < 15000) return k.list;
  const { data } = await admin().from('final_pickers').select('email').eq('event', event).order('at');
  const list = ((data || []) as Row[]).map((r) => r.email as string);
  kept.set(event, { at: Date.now(), list });
  return list;
}
export type Picker = { email: string; base: boolean };
export async function finalPickers(event: string = EVENT.id): Promise<Picker[]> {
  const more = await added(event);
  return BASE.map((email) => ({ email, base: true })).concat(more.filter((e) => !BASE.includes(e)).map((email) => ({ email, base: false })));
}
export async function isPicker(email: string | null | undefined, event: string = EVENT.id): Promise<boolean> {
  if (!email) return false;
  const e = norm(email);
  return BASE.includes(e) || (await added(event)).includes(e);
}
export async function addPicker(event: string, email: string, by: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const e = norm(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false, error: 'Check the email. It needs an @ and a domain.', status: 400 };
  if (!isStaff(e)) return { ok: false, error: 'Only a Supabase email can run the final.', status: 400 };
  if (await isPicker(e, event)) return { ok: false, error: e + ' already runs the final.', status: 409 };
  const { error } = await admin().from('final_pickers').insert({ event, email: e, added_by: by });
  kept.delete(event);
  return error && error.code !== '23505' ? { ok: false, error: 'That was not saved. Try again.', status: 500 } : { ok: true };
}
export async function removePicker(event: string, email: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const e = norm(email);
  if (BASE.includes(e)) return { ok: false, error: e + ' always runs the final.', status: 409 };
  await admin().from('final_pickers').delete().eq('event', event).eq('email', e);
  kept.delete(event);
  return { ok: true };
}

type Row = Record<string, unknown>;
export type FinalRow = {
  city: string; cityName: string; no: number; slug: string; name: string; pitch: string; by: string;
  picture: string | null; favicon: string | null; clip: string | null; url: string; repo: string; products: string[];
  /* its place in its city (1 to 3) and the votes that put it there */
  place: number; votes: number;
  /* the votes on it here, whether the one asking gave one, and whether it is theirs (no vote for your own) */
  team: number; mine: boolean; own: boolean;
};
/* the vote's state: open until the winners are published (events.picks_shown_at), closed from then */
export type FinalWindow = { state: 'open' | 'closed'; closedAt: number | null };
/* me: out (not signed in), ok (may vote), no (signed in, may not vote: why says what to do) */
export type FinalBoard = { budget: number; used: number; rows: FinalRow[]; closed: number; places: number; waiting: { name: string; voteEnd: number | null }[]; me: 'out' | 'ok' | 'no'; why?: string; window: FinalWindow };

export async function finalWindow(event: string = EVENT.id): Promise<FinalWindow> {
  const { data } = await admin().from('events').select('picks_shown_at').eq('id', event).maybeSingle();
  const at = data?.picks_shown_at ? Date.parse(data.picks_shown_at as string) : null;
  return { state: at ? 'closed' : 'open', closedAt: at };
}

export type Voter = { id: string; may: boolean; why?: string };

/* the person asking, if signed in with a Supabase account; anyone else is no one here */
export async function finalVoter(): Promise<Voter | null> {
  const sb = await asUser();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u || !isStaff(u.email)) return null;
  const { data: p } = await admin().from('people').select('id, email').eq('auth_user', u.id).maybeSingle();
  return p && isStaff(p.email as string) ? { id: p.id as string, may: true } : null;
}

/* every closed place's top N by its own order (the hosts' 1st to 3rd once set, else votes), with the votes here */
export async function finalBoard(v: Voter | null, event: string = EVENT.id): Promise<FinalBoard> {
  const db = admin(), ev = await eventById(event), now = Date.now(), person = v?.id ?? null;
  const me: FinalBoard['me'] = !v ? 'out' : v.may ? 'ok' : 'no';
  const none = Promise.resolve({ data: [] as Row[] });
  const [window, cityRes, entryRes, voteRes, ownRes] = await Promise.all([
    finalWindow(event),
    db.from('cities').select('id, name, vote_end').eq('event', event).order('i'),
    db.from('entries').select(ENTRY_COLS).eq('event', event).is('hidden_at', null).is('held_at', null).limit(5000),
    db.from('final_votes').select('person, entries!inner(no, city)').eq('event', event),
    person ? db.from('entries').select('no, city').eq('event', event).eq('owner', person) : none,
  ]);
  if (!ev) return { budget: FINAL_VOTES, used: 0, rows: [], closed: 0, places: 0, waiting: [], me, why: v?.why, window };
  const cities = (cityRes.data || []) as Row[];
  const closed = cities.filter((c) => c.vote_end && Date.parse(c.vote_end as string) <= now);
  const list = ((entryRes.data || []) as Row[]).map((e) => entryOfRow(e, false));
  const own = new Set(((ownRes.data || []) as Row[]).map((e) => (e.city as string) + ':' + e.no));
  const per = new Map<string, { n: number; mine: boolean }>();
  let used = 0;
  ((voteRes.data || []) as Row[]).forEach((x) => {
    const e = x.entries as Row, k = (e.city as string) + ':' + e.no, t = per.get(k) || { n: 0, mine: false };
    t.n++; if (person && x.person === person) { t.mine = true; used++; }
    per.set(k, t);
  });
  const rows: FinalRow[] = closed.flatMap((c) => ranked(list.filter((e) => e.city === c.id), ev.f).slice(0, ev.f.finalists).map((e, i) => {
    const k = e.city + ':' + e.no, t = per.get(k);
    return { city: e.city, cityName: c.name as string, no: e.no, slug: e.slug, name: e.name, pitch: e.pitch, by: e.by, picture: e.picture, favicon: e.favicon ?? null, clip: e.clip ?? null,
      url: e.url, repo: e.repo, products: e.products ?? [], place: i + 1, votes: rankValue(e, ev.f), team: t?.n || 0, mine: !!t?.mine, own: own.has(k) };
  }));
  const waiting = cities.filter((c) => !closed.includes(c)).map((c) => ({ name: c.name as string, voteEnd: c.vote_end ? Date.parse(c.vote_end as string) : null }));
  return { budget: FINAL_VOTES, used, rows, closed: closed.length, places: cities.length, waiting, me, why: v?.why, window };
}

/* a vote, or taking it back (always allowed). The finalist must be one now: its place closed and in its top N */
export async function finalVote(v: Voter, city: string, no: number, on: boolean, event: string = EVENT.id): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = admin();
  const { data: e } = await db.from('entries').select('id, event, owner').eq('city', city).eq('no', no).maybeSingle();
  if (!e || e.event !== event) return { ok: false, error: 'That project is not in this event.', status: 404 };
  const w = await finalWindow(event);
  if (w.state !== 'open') return { ok: false, error: 'The vote has closed: the winners are published.', status: 409 };
  if (!on) {
    await db.from('final_votes').delete().eq('event', event).eq('entry', e.id).eq('person', v.id);
    return { ok: true };
  }
  if (!v.may) return { ok: false, error: v.why || 'You can’t vote here.', status: 403 };
  if (e.owner === v.id) return { ok: false, error: 'You can’t vote for your own project.', status: 409 };
  const board = await finalBoard(v, event);
  const row = board.rows.find((r) => r.city === city && r.no === no);
  if (!row) return { ok: false, error: 'Only a finalist of a place whose voting has closed can get a vote here.', status: 409 };
  if (row.mine) return { ok: true };
  if (board.used >= FINAL_VOTES) return { ok: false, error: 'You have used all ' + FINAL_VOTES + ' of your votes. Take one back to vote for this one.', status: 409 };
  const { error } = await db.from('final_votes').insert({ event, entry: e.id, person: v.id });
  if (error && error.code !== '23505') return { ok: false, error: 'Your vote was not saved. Try again.', status: 500 };
  return { ok: true };
}
