/* final-vote.ts: the vote on the finalists (2026-12-10). /final shows every closed place's top N in one list, in a
   city ranking's look; anyone who may vote on the city pages may vote here, with FINAL_VOTES votes, one a project.
   The same rules as the city pages' vote (cast_vote): signed in, never your own project, and an account signed in with
   an email code only votes with a place on a list (unless the event opens code votes). Only the finalists of a place
   whose voting has closed take votes. The ranking helps the super admins enter the global 1st to 3rd on the desk's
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
/* me: out (not signed in), ok (may vote), no (signed in, may not vote: why says what to do) */
export type FinalBoard = { budget: number; used: number; rows: FinalRow[]; closed: number; places: number; waiting: { name: string; voteEnd: number | null }[]; me: 'out' | 'ok' | 'no'; why?: string };
export type Voter = { id: string; may: boolean; why?: string };

/* the person asking, if signed in, and whether they may vote */
export async function finalVoter(event: string = EVENT.id): Promise<Voter | null> {
  const sb = await asUser();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u) return null;
  const db = admin();
  const { data: p } = await db.from('people').select('id, signed_in_via').eq('auth_user', u.id).maybeSingle();
  if (!p) return null;
  if (p.signed_in_via === 'supabase') return { id: p.id as string, may: true };
  const [{ data: ev }, { count }] = await Promise.all([
    db.from('events').select('code_votes_open').eq('id', event).maybeSingle(),
    db.from('passes').select('id', { count: 'exact', head: true }).eq('person', p.id).eq('event', event),
  ]);
  if (ev?.code_votes_open || (count || 0) > 0) return { id: p.id as string, may: true };
  return { id: p.id as string, may: false, why: 'Sign in with your Supabase account to vote.' };
}

/* every closed place's top N by its own order (the hosts' 1st to 3rd once set, else votes), with the votes here */
export async function finalBoard(v: Voter | null, event: string = EVENT.id): Promise<FinalBoard> {
  const db = admin(), ev = await eventById(event), now = Date.now(), person = v?.id ?? null;
  const me: FinalBoard['me'] = !v ? 'out' : v.may ? 'ok' : 'no';
  if (!ev) return { budget: FINAL_VOTES, used: 0, rows: [], closed: 0, places: 0, waiting: [], me, why: v?.why };
  const none = Promise.resolve({ data: [] as Row[] });
  const [cityRes, entryRes, voteRes, ownRes] = await Promise.all([
    db.from('cities').select('id, name, vote_end').eq('event', event).order('i'),
    db.from('entries').select(ENTRY_COLS).eq('event', event).is('hidden_at', null).is('held_at', null).limit(5000),
    db.from('final_votes').select('person, entries!inner(no, city)').eq('event', event),
    person ? db.from('entries').select('no, city').eq('event', event).eq('owner', person) : none,
  ]);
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
  return { budget: FINAL_VOTES, used, rows, closed: closed.length, places: cities.length, waiting, me, why: v?.why };
}

/* a vote, or taking it back (always allowed). The finalist must be one now: its place closed and in its top N */
export async function finalVote(v: Voter, city: string, no: number, on: boolean, event: string = EVENT.id): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = admin();
  const { data: e } = await db.from('entries').select('id, event, owner').eq('city', city).eq('no', no).maybeSingle();
  if (!e || e.event !== event) return { ok: false, error: 'That project is not in this event.', status: 404 };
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
