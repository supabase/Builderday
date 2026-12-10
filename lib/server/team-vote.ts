/* team-vote.ts: the Supabase team's own vote on the finalists (2026-12-10). Anyone signed in with a Supabase team email
   votes for up to TEAM_VOTES finalists, one vote a project, on /final (the same rows as a city's ranking, every place's
   top 3 in one list). Only the finalists of a place whose voting has closed take votes. The ranking helps the super
   admins enter the global 1st to 3rd on the desk's Final tab, which stays by hand. Nothing here reaches the public site:
   the table has no policy, so only the server reads it. */
import { admin, asUser } from './supabase';
import { eventById } from './events';
import { ENTRY_COLS, entryOfRow } from './desk';
import { ranked, rankValue } from '@/lib/event/format';
import { EVENT } from '@/lib/day-data';
import { isStaff } from '@/lib/signin';
import { TEAM_VOTES } from '@/lib/event/desk';

type Row = Record<string, unknown>;
export type TeamRow = {
  city: string; cityName: string; no: number; slug: string; name: string; pitch: string; by: string;
  picture: string | null; favicon: string | null; clip: string | null; url: string; repo: string; products: string[];
  /* its place in its city (1 to 3) and the votes that put it there */
  place: number; votes: number;
  /* the team's votes on it, and whether the one asking gave one */
  team: number; mine: boolean;
};
export type TeamBoard = { budget: number; used: number; rows: TeamRow[]; closed: number; places: number; waiting: { name: string; voteEnd: number | null }[] };

/* the person asking, when signed in with a team email; null otherwise */
export async function teamPerson(): Promise<{ id: string; email: string } | null> {
  const sb = await asUser();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u?.email || !isStaff(u.email)) return null;
  const { data: p } = await admin().from('people').select('id, email').eq('auth_user', u.id).maybeSingle();
  return p && isStaff(p.email as string) ? { id: p.id as string, email: p.email as string } : null;
}

/* every closed place's top N by its own order (the hosts' 1st to 3rd once set, else votes), with the team's votes */
export async function teamBoard(person: string | null, event: string = EVENT.id): Promise<TeamBoard> {
  const db = admin(), ev = await eventById(event), now = Date.now();
  if (!ev) return { budget: TEAM_VOTES, used: 0, rows: [], closed: 0, places: 0, waiting: [] };
  const [cityRes, entryRes, voteRes] = await Promise.all([
    db.from('cities').select('id, name, vote_end, planned_start').eq('event', event).order('i'),
    db.from('entries').select(ENTRY_COLS).eq('event', event).is('hidden_at', null).is('held_at', null).limit(5000),
    db.from('team_votes').select('person, entries!inner(no, city)').eq('event', event),
  ]);
  const cities = (cityRes.data || []) as Row[];
  const closed = cities.filter((c) => c.vote_end && Date.parse(c.vote_end as string) <= now);
  const list = ((entryRes.data || []) as Row[]).map((e) => entryOfRow(e, false));
  const per = new Map<string, { n: number; mine: boolean }>();
  let used = 0;
  ((voteRes.data || []) as Row[]).forEach((v) => {
    const e = v.entries as Row, k = (e.city as string) + ':' + e.no, x = per.get(k) || { n: 0, mine: false };
    x.n++; if (v.person === person) { x.mine = true; used++; }
    per.set(k, x);
  });
  const rows: TeamRow[] = closed.flatMap((c) => ranked(list.filter((e) => e.city === c.id), ev.f).slice(0, ev.f.finalists).map((e, i) => {
    const t = per.get(e.city + ':' + e.no);
    return { city: e.city, cityName: c.name as string, no: e.no, slug: e.slug, name: e.name, pitch: e.pitch, by: e.by, picture: e.picture, favicon: e.favicon ?? null, clip: e.clip ?? null,
      url: e.url, repo: e.repo, products: e.products ?? [], place: i + 1, votes: rankValue(e, ev.f), team: t?.n || 0, mine: !!t?.mine };
  }));
  const waiting = cities.filter((c) => !closed.includes(c)).map((c) => ({ name: c.name as string, voteEnd: c.vote_end ? Date.parse(c.vote_end as string) : null }));
  return { budget: TEAM_VOTES, used, rows, closed: closed.length, places: cities.length, waiting };
}

/* a team vote, or taking it back (always allowed). The finalist must be one now: its place closed and in its top N */
export async function teamVote(person: string, city: string, no: number, on: boolean, event: string = EVENT.id): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const db = admin();
  const { data: e } = await db.from('entries').select('id, event').eq('city', city).eq('no', no).maybeSingle();
  if (!e || e.event !== event) return { ok: false, error: 'That project is not in this event.', status: 404 };
  if (!on) {
    await db.from('team_votes').delete().eq('event', event).eq('entry', e.id).eq('person', person);
    return { ok: true };
  }
  const board = await teamBoard(person, event);
  if (!board.rows.some((r) => r.city === city && r.no === no)) return { ok: false, error: 'Only a finalist of a place whose voting has closed can get a team vote.', status: 409 };
  if (board.rows.some((r) => r.city === city && r.no === no && r.mine)) return { ok: true };
  if (board.used >= TEAM_VOTES) return { ok: false, error: 'You have given all ' + TEAM_VOTES + ' of your votes. Take one back to vote for this one.', status: 409 };
  const { error } = await db.from('team_votes').insert({ event, entry: e.id, person });
  if (error && error.code !== '23505') return { ok: false, error: 'Your vote was not saved. Try again.', status: 500 };
  return { ok: true };
}
