/* final-vote.ts: the vote on the finalists (2026-12-10). /final shows every closed place's top N in one list, in a
   city ranking's look; anyone signed in votes there, no place on a list needed (owner, 2026-12-10: "public for
   anyone"), with FINAL_VOTES votes, one a project, never their own. It is open only while an admin has it open on the
   desk's Final tab (final_vote_window: from, until; more time or an early close). Only the finalists of a place whose
   voting has closed take votes. The ranking helps the super admins enter the global 1st to 3rd on the desk's
   Final tab, which stays by hand. The table has no policy: only the server reads and writes it. */
import { admin, asUser } from './supabase';
import { eventById } from './events';
import { ENTRY_COLS, entryOfRow } from './desk';
import { ranked, rankValue } from '@/lib/event/format';
import { EVENT } from '@/lib/day-data';
import { FINAL_VOTES } from '@/lib/event/desk';

type Row = Record<string, unknown>;
export type FinalRow = {
  city: string; cityName: string; no: number; slug: string; name: string; pitch: string; by: string;
  picture: string | null; favicon: string | null; clip: string | null; url: string; repo: string; products: string[];
  /* its place in its city (1 to 3) and the votes that put it there */
  place: number; votes: number;
  /* the votes on it here, whether the one asking gave one, and whether it is theirs (no vote for your own) */
  team: number; mine: boolean; own: boolean;
};
/* the vote's window: not opened yet, open until endsAt, or closed at endsAt; now: the server's clock, for countdowns */
export type FinalWindow = { state: 'not' | 'open' | 'closed'; opensAt: number | null; endsAt: number | null; now: number };
/* me: out (not signed in), ok (may vote), no (signed in, may not vote: why says what to do) */
export type FinalBoard = { budget: number; used: number; rows: FinalRow[]; closed: number; places: number; waiting: { name: string; voteEnd: number | null }[]; me: 'out' | 'ok' | 'no'; why?: string; window: FinalWindow };

export async function finalWindow(event: string = EVENT.id): Promise<FinalWindow> {
  const now = Date.now();
  const { data } = await admin().from('final_vote_window').select('opens_at, ends_at').eq('event', event).maybeSingle();
  if (!data) return { state: 'not', opensAt: null, endsAt: null, now };
  const a = Date.parse(data.opens_at as string), b = Date.parse(data.ends_at as string);
  return { state: now < a ? 'not' : now < b ? 'open' : 'closed', opensAt: a, endsAt: b, now };
}

/* the desk's keys. set: a start (null: now) and an end, ms; on an open vote only its end moves. more: minutes on an open
   vote. close: end an open vote now. cancel: drop a vote that has not opened yet. Opening again after a close keeps the
   votes given so far. */
export async function setFinalWindow(event: string, by: string, how: { set?: { opens: number | null; ends: number }; more?: number; close?: boolean; cancel?: boolean }): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = admin(), w = await finalWindow(event), now = Date.now(), stamp = { set_by: by, at: new Date(now).toISOString() };
  const iso = (t: number) => new Date(t).toISOString();
  if (how.close) {
    if (w.state !== 'open') return { ok: false, error: 'The vote is not open.', status: 409 };
    await db.from('final_vote_window').update({ ends_at: iso(now), ...stamp }).eq('event', event);
    return { ok: true };
  }
  if (how.cancel) {
    if (w.state !== 'not' || w.opensAt == null) return { ok: false, error: 'Only a vote that has not opened yet can be cancelled.', status: 409 };
    await db.from('final_vote_window').delete().eq('event', event);
    return { ok: true };
  }
  if (how.more != null) {
    if (w.state !== 'open') return { ok: false, error: 'Open the vote first.', status: 409 };
    const m = Math.max(1, Math.min(24 * 60, Math.round(Number(how.more) || 0)));
    await db.from('final_vote_window').update({ ends_at: iso(w.endsAt! + m * 60000), ...stamp }).eq('event', event);
    return { ok: true };
  }
  if (how.set) {
    const ends = Number(how.set.ends), wanted = how.set.opens == null ? null : Number(how.set.opens);
    if (!Number.isFinite(ends) || (wanted != null && !Number.isFinite(wanted))) return { ok: false, error: 'Check the times.', status: 400 };
    /* an open vote keeps its start; otherwise the start is now or later (a minute's grace for a slow press) */
    const opens = w.state === 'open' ? w.opensAt! : wanted == null ? now : wanted;
    if (w.state !== 'open' && opens < now - 60000) return { ok: false, error: 'The start is in the past. Leave it empty to open now.', status: 400 };
    if (ends <= Math.max(opens, now) + 30000) return { ok: false, error: 'The end has to be after the start, and still to come.', status: 400 };
    if (ends - opens > 24 * 3600000) return { ok: false, error: 'A vote runs 24 hours at most.', status: 400 };
    const { error } = await db.from('final_vote_window').upsert({ event, opens_at: iso(opens), ends_at: iso(ends), ...stamp }, { onConflict: 'event' });
    return error ? { ok: false, error: 'That was not saved. Try again.', status: 500 } : { ok: true };
  }
  return { ok: false, error: 'Say what to do.', status: 400 };
}
export type Voter = { id: string; may: boolean; why?: string };

/* the person asking, if signed in; anyone signed in may vote here */
export async function finalVoter(): Promise<Voter | null> {
  const sb = await asUser();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u) return null;
  const { data: p } = await admin().from('people').select('id').eq('auth_user', u.id).maybeSingle();
  return p ? { id: p.id as string, may: true } : null;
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
  if (w.state !== 'open') return { ok: false, error: w.state === 'not' ? 'The vote on the finalists has not opened yet.' : 'The vote on the finalists has closed.', status: 409 };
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
