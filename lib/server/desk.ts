/* desk.ts: what the desk reads and does. Every action names what it needs (roles.ts) and is written to the log.
   The guest list holds emails, so it is only ever read here, by the server, after the role check. */
import { admin, asUser } from './supabase';
import { allRows } from './all-rows';
import { addRefusal } from './added-time';
import { allowed, type Desk, type Need } from './roles';
import { EVENT_ID, ensurePass, ensurePerson, norm, passOf } from './people';
import { checkIn, uncheck } from './room';
import { send } from './mail';
import { forget } from './snapshot';
import { nudgeStage } from './stage-nudge';
import { captureEntry, captureOn } from './capture';
import { publish } from './submit-job';
import { checkEntry, setHeld } from './checks';
import { deskCheck } from './check-view';
import { waiting, standingOf } from '@/lib/event/checks';
import type { Parsed } from '@/lib/luma';
import { approvedGuests, lumaOn } from './luma';
import { emailOK } from '@/lib/forms';
import { mailDriver } from './mail';
import { devMail, siteUrl } from './env';
import { dayGate, forgetGate } from './gate';
import { replaceEditorKey } from './repo-key';
import { applyGuest, lumaCheckIns, type CityLite } from './registrations';
import type { DeskState, DeskGuest, DeskEntry, DeskCity, DeskPerson, DeskOutbox, DeskLog, DeskScene, DeskEvent } from '@/lib/event/desk';
import { addPicker, finalPickers, finalVote, finalWindow, isPicker, removePicker } from './final-vote';
import { isStaff } from '@/lib/signin';
import { events, eventById, forgetEvents, placeEvents as placeMap } from './events';
import { makeEvent, makePlace, removePlace, offsetIn, zoneOK } from './places';
import { calendarEvents } from './luma';
import { formatProblem, formatRow, publicVotes, rankValue, ranked, PRESETS, type Format } from '@/lib/event/format';
import { EVENT, RUN } from '@/lib/day-data';
import { ord } from '@/lib/format';
import { partnerH, partnersOf } from '@/lib/stage/rows';
import { MAX_PARTNERS } from '@/lib/stage/types';
import { stageFiles } from './uploads';
const EVENT_DAY = EVENT.year + '-12-' + String(EVENT.day).padStart(2, '0');

/* a list read in pages (the API answers 1000 rows at most), shaped like one answer */
const paged = (page: (a: number, b: number) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>) => allRows<Row>(page).then((data) => ({ data, count: null as number | null }));
type Row = Record<string, unknown>;
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);

/* the event is filled from the place by the database; an event-wide line names its event */
async function log(d: Desk, what: string, city: string | null, target?: string | null, data?: Record<string, unknown>, event?: string | null) {
  await admin().from('log').insert({ who: d.person.id, what, city, target: target || null, data: data || {}, ...(event ? { event } : {}) });
}

function cityOf(r: Row): DeskCity {
  return {
    id: r.id as string, event: r.event as string, prize: (r.prize as string) || '', name: r.name as string, offset: r.offset_min as number, zone: r.zone as string, venue: (r.venue as string) || '', luma: (r.luma_url as string) || '', lumaEvent: (r.luma_event_id as string) || '', editor: (r.editor_name as string) || '', partners: partnersOf(r.partners),
    planned: ms(r.planned_start)!, buildMin: r.build_min as number, voteAfter: r.vote_after as number,
    buildStart: ms(r.build_start), buildEnd: ms(r.build_end), voteEnd: ms(r.vote_end),
    submissionsPaused: !!r.submissions_paused, votingPaused: !!r.voting_paused,
  };
}

/* the role words for the desk ("Host, London", "Scout, every place") */
function roleWords(d: Desk, ev: string, names: Map<string, string>): string {
  if (d.super) return 'Super admin';
  const mine = d.roles.filter((r) => r.event === ev);
  if (mine.some((r) => r.role === 'admin')) return 'Admin';
  return mine.map((r) => (r.role === 'host' ? 'Host' : 'Scout') + ', ' + (r.city ? names.get(r.city) || r.city : 'every place')).join(' · ');
}

export const ENTRY_COLS = 'id, no, city, slug, name, pitch, url, repo, picture, picture_from, clip, favicon, products, via, flags, hidden_at, held_at, final_rank, created_at, tie_rank, with_names, people!entries_owner_fkey(name, email), tally(votes, scout_votes, score_sum, score_n, reached_at), entry_checks(score, signals, notes, pushes, commits, checked_at, swept_at, review, review_sig, review_note, review_at, builder_note, people!entry_checks_review_by_fkey(name, email))';
export function entryOfRow(e: Row, host: boolean): DeskEntry {
  const t = (Array.isArray(e.tally) ? e.tally[0] : e.tally) as Row | null, p = e.people as Row | null;
  return { no: e.no as number, slug: e.slug as string, name: e.name as string, pitch: e.pitch as string, url: (e.url as string) || '', repo: (e.repo as string) || '', picture: (e.picture as string) || null,
    pictureFrom: (e.picture_from as string) || null, via: e.via as string, by: (e.with_names as string) || (p?.name as string) || '', byEmail: host ? String(p?.email || '') : '', city: e.city as string,
    hidden: !!e.hidden_at, held: !!e.held_at, fin: e.final_rank == null ? null : Number(e.final_rank), created: ms(e.created_at)!, votes: (t?.votes as number) || 0, scout: (t?.scout_votes as number) || 0,
    scoreSum: (t?.score_sum as number) || 0, scoreN: (t?.score_n as number) || 0, reached: ms(t?.reached_at) || ms(e.created_at)!, tie: e.tie_rank == null ? null : Number(e.tie_rank),
    check: deskCheck(e.entry_checks),
    clip: (e.clip as string) || null, favicon: (e.favicon as string) || null, products: (e.products as string[]) || [] };
}

/* which heavy parts each tab needs; everything else is small and always read. A tab not named here reads none. */
type Slice = 'votes' | 'log' | 'standings';
function slicesFor(tab: string | null): Slice[] {
  if (tab === 'all') return ['votes', 'log', 'standings'];
  if (tab === 'entries') return ['votes'];
  if (tab === 'log') return ['log'];
  if (tab === 'overview' || tab === 'final' || tab === 'places') return ['standings'];
  return [];
}

/* want: the event and place asked for. Someone who sees one event goes straight to it, and someone who sees one place
   of it (or an event with one place) straight to that place. Every read below runs in one wave (Promise.all), so a
   state costs the slowest query, not the sum of them. */
export const ONE_EVENT = true;

/* the outbox the desk shows: role and claim emails apart from sign-in codes, so a busy hour of codes never pushes a
   failed role email off its person's row */
const OUT_COLS = 'id, to_email, template, city, data, status, error, created_at';
async function outboxRows(n: number): Promise<{ data: Row[] | null }> {
  const db = admin();
  const [a, b] = await Promise.all([
    db.from('outbox').select(OUT_COLS).in('template', ['role', 'claim']).order('created_at', { ascending: false }).limit(n),
    db.from('outbox').select(OUT_COLS).eq('template', 'code').order('created_at', { ascending: false }).limit(n),
  ]);
  const all = [...((a.data || []) as Row[]), ...((b.data || []) as Row[])].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
  return { data: all };
}

export async function deskState(d: Desk, want: { event?: string | null; city?: string | null; tab?: string | null }): Promise<DeskState> {
  const db = admin(), now = Date.now(), slices = slicesFor(want.tab ?? null);
  /* Builder Day only until after the day (owner, 2026-12-01: "only see builderday not a select"); ONE_EVENT off
     brings the other events and the list of events back */
  const all = (await events()).filter((e) => d.sees(e.id) && (!ONE_EVENT || e.id === EVENT.id));
  let evId: string | null = want.city ? d.eventOf(want.city) : want.event || null;
  if (evId && !all.some((e) => e.id === evId)) evId = null;
  const live = all.filter((e) => !e.archived);
  /* the desk opens on the one event a person has; a super admin opens on Builder Day too, with the list a step up */
  if (!evId && want.event == null && !want.city) evId = (live.length === 1 ? live[0].id : null) ?? (d.super && all.some((e) => e.id === EVENT.id) ? EVENT.id : null);
  const ev = evId ? all.find((e) => e.id === evId)! : null;
  const isAdmin = !!evId && d.admins(evId);
  const scope = evId ? d.placesIn(evId) : [];
  /* the place: decided from the cached map of places, so its reads can join the same wave */
  const inEv = evId ? Array.from((await placeMap()).entries()).filter(([, e]) => e === evId).map(([c]) => c) : [];
  const mineIds = inEv.filter((c) => scope === 'all' || scope.indexOf(c) >= 0);
  let cur = want.city && mineIds.indexOf(want.city) >= 0 ? want.city : null;
  if (!cur && mineIds.length === 1 && (want.event == null || inEv.length === 1)) cur = mineIds[0];
  const host = cur ? d.hosts(cur) : false, scout = cur ? d.scouts(cur) : false;
  const seesAll = isAdmin || scope === 'all';
  const none = Promise.resolve({ data: null as Row[] | null, count: null as number | null });

  const [cityRes, gate, supers, counts, evEntries, roleRes, outRes, logRes, pickRes, jvRes, scRes, placeEntries, scoresRes, scouting, guestRes, sceneRes, evCounts, stageRes, fwRes, teamRes] = await Promise.all([
    db.from('cities').select('*').order('i'),
    d.super && evId === EVENT.id ? dayGate(Date.now(), true) : Promise.resolve(null),
    d.super ? db.from('roles').select('id, role, event, city, budget, people!roles_person_fkey(id, email, name, auth_user)').eq('role', 'super').order('created_at') : none,
    evId && (seesAll || cur) ? db.rpc('desk_counts', { ev: evId }) : none,
    ev && seesAll && slices.indexOf('standings') >= 0 ? paged((a, b) => db.from('entries').select(ENTRY_COLS).eq('event', ev.id).is('hidden_at', null).is('held_at', null).order('id').range(a, b)) : none,
    isAdmin ? db.from('roles').select('id, role, event, city, budget, created_at, people!roles_person_fkey(id, email, name, auth_user)').eq('event', evId!).order('created_at', { ascending: false }) : none,
    isAdmin ? outboxRows(slices.indexOf('log') >= 0 ? 200 : 60) : none,
    isAdmin && slices.indexOf('log') >= 0 ? db.from('log').select('id, what, city, target, data, at, people(name, email)').eq('event', evId!).order('at', { ascending: false }).limit(200) : none,
    isAdmin ? db.from('pick').select('place, at, entries(no, name, city)').eq('event', evId!).order('place') : none,
    isAdmin ? db.from('votes').select('person, n, entries!inner(event)').eq('kind', 'scout').eq('entries.event', evId!) : none,
    isAdmin && ev?.f.scouting === 'scores' ? db.from('scores').select('scout, entry, entries!inner(event)').eq('entries.event', evId!) : none,
    cur && (host || scout) ? db.from('entries').select(ENTRY_COLS).eq('city', cur).order('created_at', { ascending: false }) : none,
    cur && scout && ev?.f.scouting === 'scores' ? db.from('scores').select('criterion, score, entries!inner(no, city)').eq('scout', d.person.id).eq('entries.city', cur) : none,
    /* where votes and scouts decide together, a scout votes on the city page like anyone: no votes here */
    cur && scout && ev?.f.scouting !== 'scores' && ev?.f.decide !== 'both' ? asUser().then((sb) => sb.rpc('my_scouting', { c: cur })) : none,
    cur && host ? db.from('passes').select('id, source, created_at, checked_in_at, checked_in_how, list_email, editor_seen_at, people!passes_person_fkey(id, email, name, auth_user, entries!entries_owner_fkey(no, event))').eq('city', cur).order('created_at', { ascending: false }).limit(5000) : none,
    cur && host ? db.from('scenes').select('id, position, kind, title, data, notes, hidden, event').eq('city', cur).order('position') : none,
    d.super && all.length > 1 ? paged((a, b) => db.from('passes').select('event').order('id').range(a, b)) : none,
    cur && host ? db.from('stage').select('scene').eq('city', cur).maybeSingle() : none,
    /* the votes on the finalists from /final, for the Final tab */
    isAdmin && ev?.f.finalOn && slices.indexOf('standings') >= 0 ? finalWindow(evId!) : null,
    isAdmin && ev?.f.finalOn && slices.indexOf('standings') >= 0 ? db.from('final_votes').select('person, entries!inner(no, city), people!final_votes_person_fkey(name, email)').eq('event', evId!).order('at') : none,
  ]);

  /* the people running the final see its tab; their list comes with it */
  const canPick = !!evId && evId === EVENT.id && await isPicker(d.person.email, evId);
  const allCities = (cityRes.data || []) as Row[];
  const names = new Map(allCities.map((c) => [c.id as string, c.name as string]));
  /* the list of events, for a super admin (or anyone with more than one) */
  const listed = new Map<string, number>(); ((evCounts.data || []) as Row[]).forEach((r) => listed.set(r.event as string, (listed.get(r.event as string) || 0) + 1));
  const list: DeskEvent[] = all.map((e) => {
    const cs = allCities.filter((c) => c.event === e.id);
    const starts = cs.map((c) => ms(c.planned_start)!).filter(Boolean), first = starts.length ? Math.min(...starts) : null;
    const done = cs.length > 0 && cs.every((c) => c.vote_end && ms(c.vote_end)! <= now);
    const running = cs.some((c) => c.build_start && (!c.vote_end || ms(c.vote_end)! > now));
    return { id: e.id, name: e.name, short: e.short, day: e.day, archived: e.archived, f: e.f, places: cs.length, listed: listed.get(e.id) || 0, entries: 0,
      phase: done ? 'done' : running ? 'live' : 'next', first, mine: roleWords(d, e.id, names) };
  });
  list.sort((a, b) => Number(a.archived) - Number(b.archived) || a.day.localeCompare(b.day));

  const mine = allCities.filter((c) => c.event === evId && (scope === 'all' || scope.indexOf(c.id as string) >= 0)).map(cityOf);
  const per = new Map(((counts.data || []) as Row[]).map((r) => [r.city as string, r]));
  const n = (r: Row | undefined, k: string) => Number(r?.[k] || 0);
  const state: DeskState = {
    me: { email: d.person.email, name: d.person.name, super: d.super, roles: d.roles.map((r) => ({ role: r.role, event: r.event, city: r.city, budget: r.budget })) },
    events: list, event: evId, city: cur, cities: mine, can: { host, scout, super: d.super, admin: isAdmin, pick: canPick,
      /* Builder Day's hosts and admins may open the test run (lib/test-run.ts); not from a run-through's own desk */
      test: !RUN && (d.super || d.roles.some((r) => (r.role === 'admin' || r.role === 'host') && r.event === EVENT.id)) },
    overview: [], finalists: [], scouting: null, supers: ((supers.data || []) as Row[]).map((r) => personOf(r, new Map())),
    counts: null, guests: [], entries: [], scenes: [], onStage: null, people: [], outbox: [], log: [], scouts: [], hosts: [], picks: [], picksShown: null,
    mail: mailDriver(), devCodes: devMail(), luma: lumaOn(), hook: !!process.env.LUMA_WEBHOOK_SECRET,
    gate, has: slices,
  };
  if (!ev) return state;

  /* the event: its places at a glance; standings and finalists only on the tabs that show them */
  if (seesAll) {
    const evE = ((evEntries.data || []) as Row[]).map((e) => entryOfRow(e, false));
    const loaded = slices.indexOf('standings') >= 0;
    state.overview = mine.map((c) => {
      const here = loaded ? ranked(evE.filter((e) => e.city === c.id), ev.f) : null, r = per.get(c.id);
      return { id: c.id, listed: n(r, 'listed'), inRoom: n(r, 'in_room'), editors: n(r, 'editors'),
        entries: here ? here.length : null, votes: here ? here.reduce((a, e) => a + publicVotes(e), 0) : null, leader: here ? (here[0] && rankValue(here[0], ev.f) > 0 ? here[0].name : null) : undefined };
    });
    if (loaded && ev.f.finalOn) state.finalists = mine.flatMap((c) => ranked(evE.filter((e) => e.city === c.id), ev.f).slice(0, ev.f.finalists)
      .map((e, i) => ({ no: e.no, name: e.name, city: c.id, by: e.by, value: rankValue(e, ev.f), place: i + 1, picture: e.picture, url: e.url, repo: e.repo, clip: e.clip ?? null, products: e.products ?? [] })));
  }
  if (isAdmin) {
    const used = new Map<string, number>(); ((jvRes.data || []) as Row[]).forEach((v) => used.set(v.person as string, (used.get(v.person as string) || 0) + (v.n as number)));
    const scored = new Map<string, Set<string>>(); ((scRes.data || []) as Row[]).forEach((v) => { const s = scored.get(v.scout as string) || new Set(); s.add(v.entry as string); scored.set(v.scout as string, s); });
    const out = ((outRes.data || []) as Row[]).map(outOf(state.devCodes));
    /* the last role email to each address, so a failed one shows on that person's row */
    const lastRole = new Map<string, DeskOutbox>(); out.forEach((o) => { if (o.template === 'role' && !lastRole.has(o.to)) lastRole.set(o.to, o); });
    state.people = ((roleRes.data || []) as Row[]).map((r) => { const p = personOf(r, used, scored), m = lastRole.get(p.email); return m && m.status === 'failed' ? { ...p, mailFailed: m.error || 'not delivered' } : p; });
    if (slices.indexOf('log') >= 0) {
      state.outbox = out;
      state.log = ((logRes.data || []) as Row[]).map((l): DeskLog => { const p = l.people as Row | null; return { id: l.id as number, what: l.what as string, city: (l.city as string) || null, target: (l.target as string) || '', at: ms(l.at)!, who: (p?.name as string) || (p?.email as string) || '' }; });
    }
    state.picks = ((pickRes.data || []) as Row[]).map((r) => { const e = r.entries as Row; return { place: r.place as number, no: e.no as number, name: e.name as string, city: e.city as string, at: ms(r.at)! }; });
    state.picksShown = ev.picksShown;
    /* the team's vote on each finalist; a vote on a project that is no longer a finalist still counts against its giver */
    const tv = (teamRes.data || []) as Row[];
    if (state.finalists.length || tv.length) {
      const per = new Map<string, { n: number; who: string[]; mine: boolean }>();
      tv.forEach((v) => {
        const e = v.entries as Row, p = v.people as Row | null, k = (e.city as string) + ':' + e.no;
        const x = per.get(k) || { n: 0, who: [], mine: false };
        x.n++; x.who.push((p?.name as string) || String(p?.email || '').split('@')[0]); if (v.person === d.person.id) x.mine = true;
        per.set(k, x);
      });
      state.finalists = state.finalists.map((f) => { const x = per.get(f.city + ':' + f.no); return { ...f, team: x?.n || 0, voters: x?.who || [], mine: !!x?.mine }; });
      state.teamUsed = tv.filter((v) => v.person === d.person.id).length;
    }
    if (fwRes) state.finalWindow = fwRes;
    if (canPick && slices.indexOf('standings') >= 0) state.finalPickers = await finalPickers(evId!);
  }
  if (!cur) return state;

  /* the place */
  if (host || scout) {
    state.entries = ((placeEntries.data || []) as Row[]).map((e) => entryOfRow(e, host)).filter((e) => host || !e.held);
    /* the submits still being checked or kept for a host, on their entries */
    if (host) {
      const { data: subs } = await db.from('submissions').select('id, entry, state, note, draft').eq('city', cur).in('state', ['checking', 'held']);
      const byEntry = new Map((subs || []).map((x) => [x.entry as string, x]));
      const ids = new Map(((placeEntries.data || []) as Row[]).map((e) => [e.no as number, e.id as string]));
      state.entries.forEach((e) => { const x = byEntry.get(ids.get(e.no) || ''); if (x) { const dr = (x.draft || {}) as Row; e.pending = { id: x.id as string, state: x.state as 'checking' | 'held', note: (x.note as string) || null, name: (dr.name as string) || null, url: (dr.url as string) || null }; } });
    }
    /* entries their builders deleted, kept (2026-12-08): a host can put one back */
    if (host) {
      const { data: del } = await db.from('deleted_entries').select('id, no, name, owner, votes_n, deleted_at').eq('city', cur).is('restored_at', null).order('deleted_at', { ascending: false }).limit(100);
      const owners = [...new Set(((del || []) as Row[]).map((x) => x.owner as string).filter(Boolean))];
      const { data: ps } = owners.length ? await db.from('people').select('id, name, email').in('id', owners) : { data: [] };
      const who = new Map(((ps || []) as Row[]).map((p) => [p.id as string, (p.name as string) || (p.email as string)]));
      state.deleted = ((del || []) as Row[]).map((x) => ({ id: x.id as string, no: (x.no as number) ?? null, name: x.name as string, by: who.get(x.owner as string) || '', votes: (x.votes_n as number) || 0, at: ms(x.deleted_at)! }));
    }
    /* the place's own scouts, named by its hosts (2026-12-07); the role row's id, to remove one */
    if (host) {
      const { data: jr } = await db.from('roles').select('id, budget, people!roles_person_fkey(email, name, auth_user)').eq('role', 'scout').eq('city', cur).order('created_at');
      state.scouts = ((jr || []) as Row[]).map((x) => { const p = x.people as Row; return { id: x.id as string, email: p.email as string, name: (p.name as string) || null, signedIn: !!p.auth_user, budget: x.budget as number }; });
      const { data: hr } = await db.from('roles').select('id, city, person, people!roles_person_fkey(email, name, auth_user)').eq('role', 'host').eq('event', d.eventOf(cur)!).or('city.eq.' + cur + ',city.is.null').order('created_at');
      state.hosts = ((hr || []) as Row[]).map((x) => { const p = x.people as Row; return { id: x.id as string, email: p.email as string, name: (p.name as string) || null, signedIn: !!p.auth_user, wide: !x.city, me: x.person === d.person.id }; });
    }
    const r = per.get(cur);
    state.counts = { listed: n(r, 'listed'), signedIn: n(r, 'signed_in'), inRoom: n(r, 'in_room'), editors: n(r, 'editors'), entries: state.entries.filter((e) => !e.hidden && !e.held).length, votes: state.entries.reduce((a, e) => a + e.votes, 0), scout: state.entries.reduce((a, e) => a + e.scout, 0) };
  }
  if (scout) {
    if (ev.f.scouting === 'scores') {
      const sc: Record<string, Record<string, number>> = {};
      ((scoresRes.data || []) as Row[]).forEach((r) => { const no = String((r.entries as Row).no); (sc[no] = sc[no] || {})[r.criterion as string] = r.score as number; });
      state.scouting = { scores: sc };
    } else {
      const jr = (scouting as { data: unknown }).data, r = (Array.isArray(jr) ? jr[0] : jr) as Row | null;
      if (r) state.scouting = { budget: r.budget as number, used: r.used as number, per: (r.per as Record<string, number>) || {} };
    }
  }
  if (host) {
    state.guests = ((guestRes.data || []) as Row[]).map((g): DeskGuest => {
      const p = g.people as Row, en = ([] as Row[]).concat((p.entries as Row[] | Row | null) || []).filter((x) => x.event === ev.id);
      const listedAs = String(g.list_email || '');
      return { person: p.id as string, email: p.email as string, name: (p.name as string) || '', source: g.source as DeskGuest['source'], signedIn: !!p.auth_user, inRoom: ms(g.checked_in_at), inRoomHow: (g.checked_in_how as DeskGuest['inRoomHow']) || null, entry: en.length > 0,
        listedAs: listedAs && listedAs !== p.email ? listedAs : null, editor: ms(g.editor_seen_at) };
    });
    state.scenes = ((sceneRes.data || []) as DeskScene[]).filter((x) => x.kind !== 'tombola');
    state.onStage = ((stageRes.data as Row | null)?.scene as string | null) ?? null;
  }
  return state;
}

/* the email for a role: the desk for a host, admin or super admin; for a scout the city page (the site for the whole
   event), never the desk: a scout votes on the city page */
function roleMail(kind: string, event: string | null, rc: string | null, city: string | undefined, name: string | undefined, base: string) {
  const role = (kind === 'admin' ? 'host' : kind) as 'host' | 'scout' | 'super';
  const link = role === 'scout' ? base + (rc ? '/city/' + rc : '/') : base + '/desk' + (event ? '?event=' + event + (rc ? '&city=' + rc : '') : '');
  return { role, city, name, link };
}

function personOf(r: Row, used: Map<string, number>, scored?: Map<string, Set<string>>): DeskPerson {
  const p = r.people as Row;
  return { role: r.id as string, kind: r.role as DeskPerson['kind'], event: (r.event as string) || null, city: (r.city as string) || null, budget: r.budget as number, person: p.id as string, email: p.email as string, name: (p.name as string) || '', signedIn: !!p.auth_user, used: used.get(p.id as string) || 0, scored: scored?.get(p.id as string)?.size || 0 };
}
const outOf = (codes: boolean) => (o: Row): DeskOutbox => ({ id: o.id as string, to: o.to_email as string, template: o.template as string, city: (o.city as string) || null, status: o.status as string, error: (o.error as string) || '', at: ms(o.created_at)!,
  link: o.template === 'code' ? '' : ((o.data as Row)?.link as string) || '', code: codes ? (((o.data as Row)?.code as string) || '') : '' });

/* ---------------- actions ---------------- */
type Act = { action: string; city?: string | null; [k: string]: unknown };
export type ActResult = { ok: true; [k: string]: unknown } | { ok: false; error: string; status?: number };
const NEEDS: Record<string, Need> = {
  'import.preview': 'host', 'import.commit': 'host', 'guest.add': 'host', 'guest.remove': 'host', 'guest.in': 'host', 'guest.out': 'host',
  'guest.editor': 'host',
  'entry.hide': 'host', 'entry.show': 'host', 'submission.publish': 'host', 'entry.check': 'host', 'entry.clear': 'host', 'entry.remove': 'host', 'entry.hold': 'host', 'entry.reopen': 'host', 'entry.restore': 'host', 'tie.settle': 'host', 'tie.clear': 'host', 'final.order': 'host', 'final.clear': 'host', 'entry.picture': 'host', 'clock.add': 'host', 'clock.start': 'host',
  /* scene.move: a host moves speaker slides only; the rest of the order is an admin's (checked in the action) */
  'scene.add': 'host', 'scene.update': 'host', 'scene.move': 'host', 'scene.remove': 'host',
  'scout.vote': 'scout-or-host', 'scout.score': 'scout-or-host',
  'import.all': 'admin', 'clock.end': 'super', 'city.update': 'admin', 'role.add': 'admin', 'role.remove': 'admin', 'role.again': 'admin', 'scout.add': 'host', 'scout.remove': 'host', 'host.add': 'host', 'host.remove': 'host', 'switch': 'admin',
  'pick.set': 'admin', 'pick.clear': 'admin', 'team.vote': 'admin', 'picker.add': 'admin', 'picker.remove': 'admin', 'picks.show': 'admin', 'outbox.retry': 'admin', 'event.update': 'admin', 'place.add': 'admin', 'place.remove': 'admin', 'luma.events': 'admin',
  'gate.set': 'super', 'event.create': 'super', 'event.archive': 'super',
};

/* shown once a host clears it: a submit still waiting on the hosts is published (its name, link and picture with it);
   one still being checked publishes itself when its checks finish; otherwise the entry is simply shown */
async function release(entry: string, by: string): Promise<void> {
  const { data: sub } = await admin().from('submissions').select('id, state').eq('entry', entry).in('state', ['checking', 'held']).order('pressed_at', { ascending: false }).limit(1).maybeSingle();
  if (sub?.state === 'held') { await publish(sub.id as string, null, null, { by }); return; }
  if (sub?.state === 'checking') return;
  await setHeld(entry, false);
}

async function cityRow(id: string): Promise<Row | null> { const { data } = await admin().from('cities').select('*').eq('id', id).maybeSingle(); return data as Row | null; }

export async function deskAct(d: Desk, a: Act, req: Request): Promise<ActResult> {
  const need = NEEDS[a.action];
  if (!need) return { ok: false, error: 'Unknown action.', status: 400 };
  const db = admin();
  const city = typeof a.city === 'string' && a.city ? a.city : null;
  /* the event: named, or the place's; a role's own event for the role's actions */
  let event = typeof a.event === 'string' && a.event ? a.event : city ? d.eventOf(city) : null;
  if (city && d.eventOf(city) !== event) return { ok: false, error: 'That place is not in this event.', status: 404 };
  /* a role for one place belongs to that place's event */
  const roleCity = a.action === 'role.add' && typeof a.roleCity === 'string' && a.roleCity ? a.roleCity : null;
  if (roleCity) {
    const rcEvent = d.eventOf(roleCity);
    if (!rcEvent) return { ok: false, error: 'That place was not found.', status: 404 };
    if (event && event !== rcEvent) return { ok: false, error: 'That place is not in this event.', status: 404 };
    event = rcEvent;
  }
  let superRole = false;
  if (a.action === 'role.remove' || a.action === 'role.again') {
    const { data: r } = await db.from('roles').select('role, event').eq('id', String(a.id || '')).maybeSingle();
    if (!r) return { ok: false, error: 'That role is already gone.', status: 404 };
    event = (r.event as string) || null; superRole = r.role === 'super';
  }
  if (a.action === 'role.add' && a.role === 'super') superRole = true;
  const needNow: Need = superRole ? 'super' : need;
  if ((needNow === 'host' || needNow === 'scout-or-host') && !city) return { ok: false, error: 'Choose a place first.', status: 400 };
  if (!allowed(d, needNow, event, city)) return { ok: false, error: needNow === 'super' ? 'Only a super admin can do that.' : needNow === 'admin' ? 'Only an admin of this event can do that.' : 'Only a host for this place can do that.', status: 403 };
  const evRec = event ? await eventById(event) : null;
  /* the final is run by its named pickers only (final-vote.ts FINAL_PICKERS); its vote is the Supabase team's */
  if (['pick.set', 'pick.clear', 'picks.show', 'team.vote', 'picker.add', 'picker.remove'].includes(a.action) && !(await isPicker(d.person.email, event || EVENT.id))) return { ok: false, error: 'Only the people running the final can do that.', status: 403 };
  if (a.action === 'team.vote' && !isStaff(d.person.email)) return { ok: false, error: 'The vote on the finalists is for Supabase accounts.', status: 403 };

  switch (a.action) {
    case 'import.preview':
    case 'import.commit': {
      let parsed: Parsed;
      if (a.from === 'luma') {
        /* the same preview and the same import, with the list read from the city's Luma event */
        if (!lumaOn()) return { ok: false, error: 'Luma is not connected on this server. Add people one at a time instead.' };
        const cr = await cityRow(city!), ev = cr?.luma_event_id as string | undefined;
        if (!ev) return { ok: false, error: 'This city has no Luma event yet. A super admin sets it under Cities.' };
        try {
          const seen = new Set<string>(); let repeats = 0;
          const guests = (await approvedGuests(ev)).filter((g) => { if (seen.has(g.email)) { repeats++; return false; } seen.add(g.email); return emailOK(g.email); });
          parsed = { guests, bad: [], skipped: 0, repeats };
        } catch (e) { return { ok: false, error: (e instanceof Error ? e.message : 'Luma did not answer.') + ' Try again, or add people one at a time.' }; }
      } else return { ok: false, error: 'Sync from Luma, or add one person.' };
      const emails = parsed.guests.map((g) => g.email);
      /* places are matched on the address they were listed under, whoever holds them now */
      const { data: known } = emails.length ? await db.from('passes').select('list_email, city').eq('event', event!).in('list_email', emails) : { data: [] };
      const here = new Set<string>(), elsewhere = new Map<string, string>();
      (known || []).forEach((p: Row) => { if (p.city === city) here.add(p.list_email as string); else elsewhere.set(p.list_email as string, p.city as string); });
      const fresh = parsed.guests.filter((g) => !here.has(g.email));
      const preview = { fresh: fresh.length, already: here.size, elsewhere: fresh.filter((g) => elsewhere.has(g.email)).length, bad: parsed.bad.length, badList: parsed.bad.slice(0, 5), skipped: parsed.skipped, repeats: parsed.repeats };
      if (a.action === 'import.preview') return { ok: true, preview };
      let added = 0;
      for (const g of fresh) {
        /* on another city's list: a Luma sync moves it only when this registration is the later one */
        if (elsewhere.has(g.email) && !g.registeredAt) continue;
        const p = await ensurePerson(g.email, g.name);
        const { made, kept } = await ensurePass(p, city!, 'luma', d.person.id, { status: 'approved', guestId: g.id, registeredAt: g.registeredAt });
        if (kept === 'held') await log(d, 'second registration under another email; place kept', city, p.id);
        if (made) added++;
      }
      /* who Luma's door already checked in, checked in here too */
      const inRoom = await lumaCheckIns({ id: city! } as CityLite, parsed.guests, 'sync', d.person.id);
      await log(d, 'import guests', city, null, { added, inRoom, ...preview });
      return { ok: true, added, preview };
    }
    case 'guest.add': {
      const email = norm(String(a.email || '')), name = String(a.name || '').trim().slice(0, 60) || null;
      if (!emailOK(email)) return { ok: false, error: 'Check the email. It needs an @ and a domain.' };
      const p = await ensurePerson(email, name);
      const { pass, moved, kept } = await ensurePass(p, city!, 'host', d.person.id);
      if (kept === 'held') return { ok: false, error: email + ' already holds a place listed under another email (in ' + ((await cityRow(pass.city))?.name || pass.city) + '). Remove that one first.' };
      if (kept === 'checked-in') return { ok: false, error: email + ' is already checked in at ' + ((await cityRow(pass.city))?.name || pass.city) + ', so the place was not moved.' };
      await log(d, 'add guest', city, p.id, { moved });
      /* a walk-in at the door: added and checked in with one press */
      if (a.checkIn === true && !pass.checked_in_at) await checkIn(pass, d.person.id);
      return { ok: true, moved, person: p.id };
    }
    /* the door: a host checks a guest in (the only way in now; owner, 2026-11-25), or takes it back; both go in the
       log (lib/server/room.ts) */
    case 'guest.in':
    case 'guest.out': {
      const pass = await passOf(String(a.person || ''), event!);
      if (!pass || pass.city !== city) return { ok: false, error: 'That person is not on this city’s list.', status: 404 };
      if (a.action === 'guest.in') await checkIn(pass, d.person.id);
      else if (pass.checked_in_at) await uncheck(pass, d.person.id);
      return { ok: true };
    }
    case 'guest.remove': {
      const person = String(a.person || '');
      const { data: pass } = await db.from('passes').select('id, city').eq('event', event!).eq('person', person).maybeSingle();
      if (!pass || pass.city !== city) return { ok: false, error: 'That person is not on this city’s list.', status: 404 };
      /* off the list, and their editor line ends; their entry (if any) stays for the host to hide */
      await db.from('passes').delete().eq('id', pass.id);
      await log(d, 'remove guest', city, person);
      return { ok: true };
    }
    /* a host ends one person's editor line (a lost laptop, a line posted somewhere); they copy a new one from their account */
    case 'guest.editor': {
      const pass = await passOf(String(a.person || ''), event!);
      if (!pass || pass.city !== city) return { ok: false, error: 'That person is not on this city’s list.', status: 404 };
      await replaceEditorKey(pass, 'editor line ended at the desk', d.person.id);
      return { ok: true };
    }
    /* every city with a Luma event, synced at once: the same rules as the webhook (the later registration wins) */
    case 'import.all': {
      if (!lumaOn()) return { ok: false, error: 'Luma is not connected on this server.' };
      const { data: cs } = await db.from('cities').select('id, name, planned_start, offset_min, luma_event_id').eq('event', event!).not('luma_event_id', 'is', null).order('i');
      const per: { city: string; added: number; error?: string }[] = [];
      for (const cr of (cs || []) as CityLite[]) {
        try {
          const guests = await approvedGuests(cr.luma_event_id as string);
          let added = 0;
          for (const g of guests) {
            if (!emailOK(g.email)) continue;
            const r = await applyGuest(cr, { email: g.email, name: g.name, id: g.id, status: 'approved', registeredAt: g.registeredAt }, 'sync', { by: d.person.id });
            if (r.result === 'made' || r.result === 'moved') added++;
          }
          await lumaCheckIns(cr, guests, 'sync', d.person.id);
          per.push({ city: cr.name, added });
        } catch (e) { per.push({ city: cr.name, added: 0, error: e instanceof Error ? e.message : 'Luma did not answer.' }); }
      }
      await log(d, 'sync every place from Luma', null, null, { per }, event);
      return { ok: true, per };
    }
    /* when the day pages open: the time, and the override that wins over it */
    case 'gate.set': {
      const patch: Row = { updated_at: new Date().toISOString(), updated_by: d.person.id };
      if (a.open === 'auto' || a.open === 'open' || a.open === 'closed') patch.open = a.open;
      if (a.opensAt === null) patch.opens_at = null;
      else if (typeof a.opensAt === 'string' || typeof a.opensAt === 'number') { const t = new Date(a.opensAt); if (isNaN(t.getTime())) return { ok: false, error: 'Check the opening time.' }; patch.opens_at = t.toISOString(); }
      await db.from('events').update(patch).eq('id', EVENT_ID);
      forgetGate();
      await log(d, 'day pages: ' + (patch.open || 'time'), null, null, patch, EVENT_ID);
      return { ok: true, gate: await dayGate() };
    }
    /* a submit kept for a host (a flag, or a page that could not be read): the host shows it */
    case 'submission.publish': {
      const { data: sub } = await db.from('submissions').select('id, city, entry').eq('id', String(a.id || '')).eq('city', city!).maybeSingle();
      if (!sub) return { ok: false, error: 'That submit is not in this city.', status: 404 };
      const r = await publish(sub.id as string, null, null, { by: d.person.name || d.person.email });
      if (!r.ok) return { ok: false, error: r.error || 'It could not be shown.', status: 409 };
      await log(d, 'show submit', city, sub.entry as string);
      return { ok: true };
    }
    /* an entry its builder deleted, back with its number, votes, reactions and check (deleted_entries) */
    case 'entry.restore': {
      const kid = typeof a.id === 'string' ? a.id : '';
      const { data: k } = await db.from('deleted_entries').select('id, city, name').eq('id', kid).maybeSingle();
      if (!k || k.city !== city) return { ok: false, error: 'That deleted entry is not in this city.', status: 404 };
      const r = await db.rpc('restore_entry', { kept_id: kid, by_person: d.person.id });
      if (r.error) return { ok: false, error: /builder has an entry/.test(r.error.message) ? 'Its builder has submitted another project since. That one has to be deleted first.' : /already restored/.test(r.error.message) ? 'It is back already.' : 'It could not be restored. Try again.', status: 409 };
      forget(city!); await log(d, 'restore entry', city, r.data as string, { name: k.name });
      return { ok: true };
    }
    case 'entry.hide':
    case 'entry.show': {
      if (a.action === 'entry.show') {
        const { data: k } = await db.from('entries').select('id, entry_checks(review)').eq('city', city!).eq('no', Number(a.no)).maybeSingle();
        const ck = k ? (Array.isArray(k.entry_checks) ? k.entry_checks[0] : k.entry_checks) as Row | null : null;
        if (ck?.review === 'removed') await db.from('entry_checks').update({ review: null, review_sig: [], review_note: null, review_by: null, review_at: null }).eq('entry', k!.id as string);
      }
      const { data, error } = await db.from('entries').update({ hidden_at: a.action === 'entry.hide' ? new Date().toISOString() : null }).eq('city', city!).eq('no', Number(a.no)).select('id').maybeSingle();
      if (error || !data) return { ok: false, error: 'That entry is not in this city.', status: 404 };
      forget(city!); await log(d, a.action === 'entry.hide' ? 'hide entry' : 'show entry', city, data.id);
      return { ok: true };
    }
    /* the checks: read again now; a host's decision (cleared covers the reasons it saw; removed hides the entry and
       tells the builder why); a host takes a decision back */
    case 'entry.check':
    case 'entry.clear':
    case 'entry.remove':
    case 'entry.hold':
    case 'entry.reopen': {
      const { data: e } = await db.from('entries').select('id, entry_checks(signals, review)').eq('city', city!).eq('no', Number(a.no)).maybeSingle();
      if (!e) return { ok: false, error: 'That entry is not in this city.', status: 404 };
      const ck = (Array.isArray(e.entry_checks) ? e.entry_checks[0] : e.entry_checks) as Row | null;
      if (a.action === 'entry.check') {
        const r = await checkEntry(e.id as string, { force: true });
        if (!r.ok) return { ok: false, error: r.why === 'not started' ? 'Checks start when building starts.' : 'GitHub could not be read. Try again in a minute.', status: 502 };
        await log(d, 'check entry', city, e.id as string);
        return { ok: true };
      }
      const note = typeof a.note === 'string' ? a.note.trim().slice(0, 500) : '';
      const at = new Date().toISOString();
      if (a.action === 'entry.reopen') {
        await db.from('entry_checks').update({ review: null, review_sig: [], review_note: null, review_by: null, review_at: null }).eq('entry', e.id as string);
        if (ck?.review === 'removed') await db.from('entries').update({ hidden_at: null }).eq('id', e.id as string);
        /* back to what the checks alone say: held while they flag it */
        const { data: sc } = await db.from('entry_checks').select('score').eq('entry', e.id as string).maybeSingle();
        if (waiting(standingOf(Number(sc?.score) || 0, null))) await setHeld(e.id as string, true);
        else await release(e.id as string, d.person.name || d.person.email);
        forget(city!); await log(d, 'reopen entry', city, e.id as string);
        return { ok: true };
      }
      if (ck?.review === 'removed') return { ok: false, error: 'This entry was removed. Take the decision back first.', status: 409 };
      /* a host holds an entry by hand: off the public list until someone clears it */
      if (a.action === 'entry.hold') {
        await db.from('entry_checks').upsert({ entry: e.id as string, review: 'held', review_sig: [], review_note: note || null, review_by: d.person.id, review_at: at }, { onConflict: 'entry' });
        await setHeld(e.id as string, true);
        forget(city!); await log(d, 'hold entry', city, e.id as string, note ? { note } : undefined);
        return { ok: true };
      }
      if (a.action === 'entry.remove') {
        if (!note) return { ok: false, error: 'Say why, in a line: the builder reads it.', status: 400 };
        await db.from('entry_checks').upsert({ entry: e.id as string, review: 'removed', review_note: note, review_by: d.person.id, review_at: at }, { onConflict: 'entry' });
        await db.from('entries').update({ hidden_at: at }).eq('id', e.id as string);
        forget(city!); await log(d, 'remove entry', city, e.id as string, { note });
        return { ok: true };
      }
      /* cleared: the reasons seen now never come back */
      const ids = ((ck?.signals as { id: string }[]) || []).map((x) => x.id);
      await db.from('entry_checks').upsert({ entry: e.id as string, review: 'cleared', review_sig: ids, review_note: note || null, review_by: d.person.id, review_at: at }, { onConflict: 'entry' });
      await release(e.id as string, d.person.name || d.person.email);
      forget(city!); await log(d, 'clear entry', city, e.id as string, note ? { note } : undefined);
      return { ok: true };
    }
    case 'entry.picture': {
      const { data } = await db.from('entries').select('id').eq('city', city!).eq('no', Number(a.no)).maybeSingle();
      if (!data) return { ok: false, error: 'That entry is not in this city.', status: 404 };
      /* the page read again, as at the submit: the screenshot, the clip and the icon */
      if (!captureOn()) return { ok: false, error: 'Screenshots are off on this site.', status: 422 };
      const r = await captureEntry(data.id, { wait: 30_000 });
      if (!r.ok) return { ok: false, error: r.why === 'no demo' ? 'This entry has no link to an app to take a screenshot of.' : r.why === 'busy' ? 'No browser is free right now. It is queued, and the screenshot comes within a few minutes.' : 'The page did not load. Check that it is online, then try again.', status: 422 };
      await log(d, 'take the screenshot again', city, data.id);
      return { ok: true };
    }
    case 'clock.start':
    case 'clock.add':
    case 'clock.end': {
      /* the clock goes through the database functions as the person, so their rules hold here too */
      if (a.action === 'clock.add' && !d.super) { const no = await addRefusal(city!, Math.trunc(Number(a.mins) || 5)); if (no) return { ok: false, error: no, status: 409 }; }
      const sb = await asUser();
      const r = a.action === 'clock.start' ? await sb.rpc('start_building', { c: city })
        : a.action === 'clock.add' ? await sb.rpc('add_minutes', { c: city, what: a.what === 'vote' ? 'vote' : 'build', mins: Math.trunc(Number(a.mins) || 5) })
          : await sb.rpc('end_early', { c: city, what: a.what === 'vote' ? 'vote' : 'build' });
      if (r.error) return { ok: false, error: r.error.message, status: 409 };
      forget(city!); await nudgeStage({ city: city! });
      return { ok: true };
    }
    case 'scene.add': {
      /* a host adds speakers only (owner, 2026-12-08) */
      if (String(a.kind) !== 'speaker') return { ok: false, error: 'Only speaker slides can be added.', status: 400 };
      const kind = 'speaker';
      /* a new speaker goes after Welcome and the speakers already there, where speakers come in the evening (a host
         cannot move slides, so it has to land in its place); a deck with neither gets it at the end */
      const { data: deck } = await db.from('scenes').select('position, kind').eq('city', city!).order('position');
      const after = (deck || []).filter((r) => r.kind === 'welcome' || r.kind === 'speaker').pop() ?? (deck || []).at(-1);
      const at = Number.isInteger(a.position) ? Number(a.position) : ((after?.position as number | undefined) ?? 0) + 1;
      const { data: rows } = await db.from('scenes').select('id, position').eq('city', city!).gte('position', at).order('position', { ascending: false });
      for (const r of rows || []) await db.from('scenes').update({ position: (r.position as number) + 1 }).eq('id', r.id);
      const title = String(a.title || '').slice(0, 80) || (kind === 'speaker' ? 'Speaker' : kind === 'link' ? 'Link' : kind === 'product' ? 'Product' : 'Words');
      const { data, error } = await db.from('scenes').insert({ city, position: at, kind, title, data: sceneData(a.data), notes: String(a.notes || '').slice(0, 400), event: false }).select('id').single();
      if (error) return { ok: false, error: 'The slide was not added. Try again.' };
      await log(d, 'add slide', city, data.id);
      return { ok: true, id: data.id };
    }
    case 'scene.update': {
      const patch: Row = {};
      if (typeof a.title === 'string') patch.title = a.title.slice(0, 80);
      if (typeof a.notes === 'string') patch.notes = a.notes.slice(0, 400);
      if (typeof a.hidden === 'boolean') patch.hidden = a.hidden;
      if (a.data && typeof a.data === 'object') patch.data = sceneData(a.data);
      const { data, error } = await db.from('scenes').update(patch).eq('id', String(a.id)).eq('city', city!).select('id').maybeSingle();
      if (error || !data) return { ok: false, error: 'That slide is not in this city.', status: 404 };
      await log(d, 'edit slide', city, data.id, { fields: Object.keys(patch) });
      return { ok: true };
    }
    case 'scene.move': {
      /* the whole order, as a list of ids; anything missing keeps its place after the listed ones */
      const ids = Array.isArray(a.order) ? (a.order as unknown[]).map(String) : [];
      const { data: all } = await db.from('scenes').select('id, kind, event').eq('city', city!).order('position');
      const rest = (all || []).map((r) => r.id as string).filter((id) => ids.indexOf(id) < 0), asked = ids.filter((id) => (all || []).some((r) => r.id === id)).concat(rest);
      /* Doors, the founders' video and Welcome open the deck and stay there, in that order, whatever order comes in */
      const FIXED = ['doors', 'video', 'welcome'];
      const fixed = (all || []).filter((r) => r.event && FIXED.includes(r.kind as string)).sort((x, y) => FIXED.indexOf(x.kind as string) - FIXED.indexOf(y.kind as string)).map((r) => r.id as string);
      const order = fixed.concat(asked.filter((id) => fixed.indexOf(id) < 0));
      /* the order of the deck is the event's (owner, 2026-12-09): a host may move speaker slides, anywhere, but every
         other slide keeps its order unless an admin moves it */
      if (!allowed(d, 'admin', event, city)) {
        const speaker = new Set((all || []).filter((r) => r.kind === 'speaker').map((r) => r.id as string));
        const others = (xs: string[]) => xs.filter((id) => !speaker.has(id)).join();
        if (others(order) !== others((all || []).map((r) => r.id as string))) return { ok: false, error: 'Only an admin moves those slides. You can move speakers.', status: 403 };
      }
      for (const [k, id] of order.entries()) await db.from('scenes').update({ position: k + 1 }).eq('id', id).eq('city', city!);
      await log(d, 'reorder slides', city);
      return { ok: true };
    }
    case 'scene.remove': {
      const { data } = await db.from('scenes').select('id, event').eq('id', String(a.id)).eq('city', city!).maybeSingle();
      if (!data) return { ok: false, error: 'That slide is not in this city.', status: 404 };
      if (data.event) return { ok: false, error: 'The event’s own scenes can be hidden, not deleted.' };
      await db.from('scenes').delete().eq('id', data.id);
      await log(d, 'delete slide', city, data.id);
      return { ok: true };
    }
    case 'city.update': {
      const patch: Row = {};
      if (typeof a.venue === 'string') patch.venue = a.venue.slice(0, 120) || null;
      if (typeof a.luma === 'string') { const v = a.luma.trim(); if (v && !/^https:\/\//.test(v)) return { ok: false, error: 'Use the full Luma address, starting https://.' }; patch.luma_url = v || null; }
      if (typeof a.lumaEvent === 'string') { const v = a.lumaEvent.trim(); if (v && !/^[A-Za-z0-9_-]{3,80}$/.test(v)) return { ok: false, error: 'The Luma event ID is letters, numbers and dashes, like evt-AbC123.' }; patch.luma_event_id = v || null; }
      if (typeof a.editor === 'string') patch.editor_name = a.editor.slice(0, 40) || null;
      if (typeof a.prize === 'string') patch.prize = a.prize.trim().slice(0, 120) || null;
      if (Array.isArray(a.partners)) {
        const list = (a.partners as unknown[]).slice(0, MAX_PARTNERS).map((x) => (x && typeof x === 'object' ? x : {}) as { name?: unknown; logo?: unknown; h?: unknown })
          .map((x) => ({ name: String(x.name || '').trim().slice(0, 60), logo: String(x.logo || '').trim().slice(0, 400), h: partnerH(x.h) }))
          .filter((x) => x.name || x.logo);
        const bad = list.find((x) => !x.logo || !(/^(https:\/\/|\/stage\/partners\/)/.test(x.logo) || x.logo.startsWith(stageFiles())));
        if (bad) return { ok: false, error: (bad.name || 'Each partner') + ' needs a logo: upload one, or give its full address starting https://.' };
        patch.partners = list;
      }
      if (typeof a.name === 'string') { const v = a.name.trim(); if (v.length < 2 || v.length > 60) return { ok: false, error: 'A place’s name is 2 to 60 characters.' }; patch.name = v; }
      if (typeof a.zone === 'string' && a.zone !== '') { if (!zoneOK(a.zone)) return { ok: false, error: 'That time zone is not one we know. Use one like Europe/London.' }; patch.zone = a.zone; patch.offset_min = offsetIn(a.zone, evRec?.day || EVENT_DAY); }
      if (typeof a.planned === 'string') { const t = new Date(a.planned); if (isNaN(t.getTime())) return { ok: false, error: 'Check the start time.' }; patch.planned_start = t.toISOString(); }
      await db.from('cities').update(patch).eq('id', city!);
      forget(city!); forgetEvents(); await log(d, 'edit place', city, null, { fields: Object.keys(patch) });
      return { ok: true };
    }
    case 'role.add': {
      const email = norm(String(a.email || '')), kind = String(a.role), rc = a.roleCity ? String(a.roleCity) : null;
      if (!emailOK(email)) return { ok: false, error: 'Check the email. It needs an @ and a domain.' };
      if (['admin', 'host', 'scout', 'super'].indexOf(kind) < 0) return { ok: false, error: 'Choose admin, host, scout or super admin.' };
      if ((kind === 'super' || kind === 'admin') && rc) return { ok: false, error: kind === 'super' ? 'A super admin is for every event.' : 'An admin is for the whole event.' };
      if (kind !== 'super' && !event) return { ok: false, error: 'Choose the event first.' };
      if (rc && d.eventOf(rc) !== event) return { ok: false, error: 'That place is not in this event.' };
      const p = await ensurePerson(email, String(a.name || '').trim() || null);
      const budget = kind === 'scout' ? Math.max(1, Math.min(1000, Math.trunc(Number(a.budget) || evRec?.f.scoutBudget || 50))) : 50;
      const { error } = await db.from('roles').insert({ person: p.id, role: kind, event: kind === 'super' ? null : event, city: rc, budget, added_by: d.person.id });
      if (error) return { ok: false, error: error.code === '23505' ? email + ' already has that role.' : 'The role was not added. Try again.' };
      const cn = rc ? ((await cityRow(rc))?.name as string) : undefined, base = siteUrl(req);
      await send(p.email, 'role', roleMail(kind, kind === 'super' ? null : event, rc, cn || (kind === 'super' ? undefined : evRec?.short), p.name || undefined, base), rc);
      await log(d, 'add ' + kind, rc, p.id, {}, kind === 'super' ? null : event);
      return { ok: true };
    }
    case 'role.remove': {
      const { data } = await db.from('roles').select('id, role, event, city, person').eq('id', String(a.id)).maybeSingle();
      if (!data) return { ok: false, error: 'That role is already gone.', status: 404 };
      if (data.person === d.person.id && (data.role === 'super' || data.role === 'admin')) return { ok: false, error: 'You can’t remove your own ' + (data.role === 'super' ? 'super admin' : 'admin') + ' role.' };
      await db.from('roles').delete().eq('id', data.id);
      await log(d, 'remove ' + data.role, data.city as string | null, data.person as string, {}, data.event as string | null);
      return { ok: true };
    }
    case 'role.again': {
      const { data } = await db.from('roles').select('role, event, city, people!roles_person_fkey(email, name)').eq('id', String(a.id)).maybeSingle();
      if (!data) return { ok: false, error: 'That role is gone.', status: 404 };
      const p = data.people as unknown as Row, rc = data.city as string | null, base = siteUrl(req);
      await send(p.email as string, 'role', roleMail(data.role as string, (data.event as string) || null, rc, rc ? ((await cityRow(rc))?.name as string) : evRec?.short, (p.name as string) || undefined, base), rc);
      return { ok: true };
    }
    /* a host names the scouts of their own place (owner, 2026-12-07, from PR 18's scouts): about one for every ten on the
       list, a guide the tab shows, never a limit. A scout votes on the city page and has no desk */
    case 'scout.add': {
      const email = norm(String(a.email || ''));
      if (!emailOK(email)) return { ok: false, error: 'Check the email. It needs an @ and a domain.' };
      const p = await ensurePerson(email, String(a.name || '').trim() || null);
      const { error } = await db.from('roles').insert({ person: p.id, role: 'scout', event, city, budget: evRec?.f.scoutBudget || EVENT.scoutVotes, added_by: d.person.id });
      if (error) return { ok: false, error: error.code === '23505' ? email + ' is already a scout here.' : 'The scout was not added. Try again.' };
      const cn = (await cityRow(city!))?.name as string | undefined;
      await send(p.email, 'role', roleMail('scout', event, city, cn, p.name || undefined, siteUrl(req)), city);
      await log(d, 'add scout', city, p.id, {}, event);
      return { ok: true };
    }
    case 'scout.remove': {
      const { data } = await db.from('roles').select('id, person').eq('id', String(a.id || '')).eq('role', 'scout').eq('city', city!).maybeSingle();
      if (!data) return { ok: false, error: 'That scout is already gone.', status: 404 };
      await db.from('roles').delete().eq('id', data.id);
      await log(d, 'remove scout', city, data.person as string, {}, event);
      return { ok: true };
    }
    /* a host adds and removes the other hosts of their own place (owner, 2026-12-09); hosts of the whole event and the
       host's own role stay an admin's to change, so a place is never left without the one who opened it */
    case 'host.add': {
      const email = norm(String(a.email || ''));
      if (!emailOK(email)) return { ok: false, error: 'Check the email. It needs an @ and a domain.' };
      const p = await ensurePerson(email, String(a.name || '').trim() || null);
      const { data: wide } = await db.from('roles').select('id').eq('person', p.id).eq('role', 'host').eq('event', event!).is('city', null).maybeSingle();
      if (wide) return { ok: false, error: email + ' already hosts every place in this event.' };
      const { error } = await db.from('roles').insert({ person: p.id, role: 'host', event, city, budget: 50, added_by: d.person.id });
      if (error) return { ok: false, error: error.code === '23505' ? email + ' is already a host here.' : 'The host was not added. Try again.' };
      const cn = (await cityRow(city!))?.name as string | undefined;
      await send(p.email, 'role', roleMail('host', event, city, cn, p.name || undefined, siteUrl(req)), city);
      await log(d, 'add host', city, p.id, {}, event);
      return { ok: true };
    }
    case 'host.remove': {
      const { data } = await db.from('roles').select('id, person').eq('id', String(a.id || '')).eq('role', 'host').eq('city', city!).maybeSingle();
      if (!data) return { ok: false, error: 'That host is already gone, or hosts every place (an admin changes those).', status: 404 };
      if (data.person === d.person.id) return { ok: false, error: 'You can’t remove yourself. Ask another host or an admin.' };
      await db.from('roles').delete().eq('id', data.id);
      await log(d, 'remove host', city, data.person as string, {}, event);
      return { ok: true };
    }
    case 'switch': {
      const patch: Row = {};
      if (typeof a.submissionsPaused === 'boolean') patch.submissions_paused = a.submissionsPaused;
      if (typeof a.votingPaused === 'boolean') patch.voting_paused = a.votingPaused;
      if (!Object.keys(patch).length) return { ok: false, error: 'Nothing to switch.' };
      if (a.all === true) await db.from('cities').update(patch).eq('event', event!);
      else { if (!city) return { ok: false, error: 'Choose a place.' }; await db.from('cities').update(patch).eq('id', city); }
      forget(a.all === true ? undefined : city!); await nudgeStage(a.all === true ? { event: event! } : { city: city! }); await log(d, 'switch', a.all === true ? null : city, null, patch, event);
      return { ok: true };
    }
    /* the Supabase team's global 1st, 2nd and 3rd, from the finalists of places whose voting has closed */
    case 'pick.set': {
      const place = Math.trunc(Number(a.place));
      if (!(place >= 1 && place <= 3)) return { ok: false, error: 'Choose 1st, 2nd or 3rd.' };
      const { data: cv } = await db.from('cities').select('vote_end').eq('id', city!).maybeSingle();
      if (!cv?.vote_end || Date.parse(cv.vote_end as string) > Date.now()) return { ok: false, error: 'Voting is still open in this place, so its finalists are not final yet.', status: 409 };
      const { data: e } = await db.from('entries').select('id, name').eq('city', city!).eq('no', Number(a.no)).is('hidden_at', null).maybeSingle();
      if (!e) return { ok: false, error: 'That entry is not in this place, or it is hidden.', status: 404 };
      /* only a city's finalists (its top by votes) can be picked */
      if (!(await topByVotes(city!)).top.some((t) => t.no === Number(a.no))) return { ok: false, error: 'Only a top 3 project of its place can be picked.', status: 409 };
      /* a project holds one place; moving it frees the one it had */
      await db.from('pick').delete().eq('event', event!).eq('entry', e.id);
      const { error } = await db.from('pick').upsert({ event, place, entry: e.id, set_by: d.person.id, at: new Date().toISOString() }, { onConflict: 'event,place' });
      if (error) return { ok: false, error: 'That was not saved. Try again.' };
      forget(); forgetEvents(); await log(d, 'enter global ' + ['1st', '2nd', '3rd'][place - 1], city, e.id, { name: e.name, place });
      return { ok: true };
    }
    /* the vote on the finalists (2026-12-10, also on /final): up to FINAL_VOTES finalists each, one vote a project, on the finalists
       of a place whose voting has closed. Taking a vote back is always allowed. Nothing about it reaches the site */
    case 'team.vote': {
      const r = await finalVote({ id: d.person.id, may: true }, city!, Number(a.no), a.on !== false, event!);
      return r.ok ? { ok: true } : r;
    }
    /* the people running the final add and remove others (the ones named in the code stay) */
    case 'picker.add':
    case 'picker.remove': {
      const r = a.action === 'picker.add' ? await addPicker(event!, String(a.email || ''), d.person.id) : await removePicker(event!, String(a.email || ''));
      if (r.ok) await log(d, a.action === 'picker.add' ? 'add someone running the final' : 'remove someone running the final', null, null, { email: String(a.email || '').trim().toLowerCase() }, event);
      return r.ok ? { ok: true } : r;
    }
    case 'pick.clear': {
      const place = Math.trunc(Number(a.place));
      let q = db.from('pick').delete().eq('event', event!);
      if (place >= 1 && place <= 3) q = q.eq('place', place);
      await q;
      forget(); forgetEvents(); await log(d, 'clear global ' + (place >= 1 && place <= 3 ? ['1st', '2nd', '3rd'][place - 1] : 'winners'), null, null, {}, event);
      return { ok: true };
    }
    /* the winners go on the site only when an admin says so, and can be taken off again */
    case 'picks.show': {
      const on = a.on !== false;
      if (on) {
        const { count } = await db.from('pick').select('place', { count: 'exact', head: true }).eq('event', event!);
        if ((count || 0) < 3) return { ok: false, error: 'Enter 1st, 2nd and 3rd first.' };
      }
      await db.from('events').update({ picks_shown_at: on ? new Date().toISOString() : null }).eq('id', event!);
      forget(); forgetEvents(); await log(d, on ? 'publish the global winners' : 'take the global winners off the site', null, null, {}, event);
      return { ok: true };
    }
    /* votes pick the top 3; once voting has closed the hosts set their 1st, 2nd and 3rd (a.order: the three entries'
       numbers, first place first). Only those three, all of them at once, none waiting on a check. */
    case 'final.order':
    case 'final.clear': {
      if (a.action === 'final.clear') {
        await db.from('entries').update({ final_rank: null }).eq('city', city!).not('final_rank', 'is', null);
        forget(city!); await log(d, 'clear 1st to 3rd', city, null);
        return { ok: true };
      }
      const t = await topByVotes(city!);
      if (!t.closed) return { ok: false, error: 'Set the order once voting has closed.', status: 409 };
      if (t.cutTie.length) return { ok: false, error: 'Settle the tie for ' + ord(EVENT.finalists) + ' first: ' + t.cutTie.map((e) => '#' + e.no + ' ' + e.name).join(', ') + ' are level on votes.', status: 409 };
      const wait = t.top.filter((e) => e.check && waiting(e.check.standing));
      if (wait.length) return { ok: false, error: 'Check ' + wait.map((e) => '#' + e.no + ' ' + e.name).join(', ') + ' first.', status: 409 };
      const nos = Array.isArray(a.order) ? (a.order as unknown[]).map((n) => Math.trunc(Number(n))) : [];
      const want = t.top.map((e) => e.no);
      if (nos.length !== want.length || new Set(nos).size !== nos.length || nos.some((n) => want.indexOf(n) < 0))
        return { ok: false, error: 'The order takes the ' + want.length + ' entries with the most votes: ' + t.top.map((e) => '#' + e.no).join(', ') + '.', status: 400 };
      await db.from('entries').update({ final_rank: null }).eq('city', city!).not('final_rank', 'is', null);
      for (let k = 0; k < nos.length; k++) {
        const { error } = await db.from('entries').update({ final_rank: k + 1 }).eq('city', city!).eq('no', nos[k]);
        if (error) return { ok: false, error: 'The order could not be saved. Try again.', status: 500 };
      }
      forget(city!); await log(d, 'set 1st to 3rd', city, null, { order: nos });
      return { ok: true };
    }
    /* a tie at the top, settled by the host once voting has closed: a.order is the tied entries' numbers, first place
       first. As the host, so the database's own rules hold (closed, same count, this place) */
    case 'tie.settle':
    case 'tie.clear': {
      const nos = Array.isArray(a.order) ? (a.order as unknown[]).map((n) => Math.trunc(Number(n))).filter((n) => n > 0) : [];
      let ids: string[] | null = null;
      if (a.action === 'tie.settle') {
        const { data } = await db.from('entries').select('id, no').eq('city', city!).in('no', nos);
        const byNo = new Map((data || []).map((e: Row) => [e.no as number, e.id as string]));
        if (nos.length < 2 || nos.some((n) => !byNo.has(n))) return { ok: false, error: 'Choose two or more tied projects from this place.', status: 400 };
        ids = nos.map((n) => byNo.get(n)!);
      }
      const r = await (await asUser()).rpc('settle_tie', { c: city!, entry_ids: ids });
      if (r.error) return { ok: false, error: r.error.message, status: 409 };
      forget(city!); await nudgeStage({ city: city! });
      return { ok: true };
    }
    /* a scout's press on the desk, as the scout, so the database's own rules hold (budget, scope, the clock) */
    case 'scout.vote':
    case 'scout.score': {
      const { data: e } = await db.from('entries').select('id').eq('city', city!).eq('no', Number(a.no)).maybeSingle();
      if (!e) return { ok: false, error: 'That entry is not in this place.', status: 404 };
      const sb = await asUser();
      const r = a.action === 'scout.vote'
        ? await sb.rpc('scout_vote', { entry_id: e.id, delta: Math.trunc(Number(a.delta) || 0) })
        : await sb.rpc('scout_score', { entry_id: e.id, crit: String(a.crit || ''), val: a.val == null ? null : Math.trunc(Number(a.val)) });
      if (r.error) return { ok: false, error: r.error.message, status: 409 };
      forget(city!); await nudgeStage({ city: city! });
      return { ok: true };
    }
    /* ---- events ---- */
    case 'event.create': {
      const name = String(a.name || '').trim(), short = String(a.short || '').trim() || name, day = String(a.day || '');
      if (name.length < 2 || name.length > 60) return { ok: false, error: 'Give the event a name, 2 to 60 characters.' };
      if (short.length < 2 || short.length > 30) return { ok: false, error: 'The short name is 2 to 30 characters.' };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day))) return { ok: false, error: 'Choose the day.' };
      const preset = PRESETS.find((x) => x.id === a.preset) || PRESETS[0];
      /* a new event names its own prizes; Builder Day's are only its own */
      const r = await makeEvent({ name, short, day, f: { ...preset.f, prize: '', placePrize: '' }, by: d.person.id });
      if (!r.ok) return r;
      await log(d, 'make event', null, null, { name, preset: preset.id }, r.id);
      return { ok: true, id: r.id };
    }
    case 'event.update': {
      const patch: Row = { updated_at: new Date().toISOString(), updated_by: d.person.id };
      if (typeof a.name === 'string') { const v = a.name.trim(); if (v.length < 2 || v.length > 60) return { ok: false, error: 'Give the event a name, 2 to 60 characters.' }; patch.name = v; }
      if (typeof a.short === 'string') { const v = a.short.trim(); if (v.length < 2 || v.length > 30) return { ok: false, error: 'The short name is 2 to 30 characters.' }; patch.short = v; }
      if (typeof a.day === 'string') { if (!/^\d{4}-\d{2}-\d{2}$/.test(a.day)) return { ok: false, error: 'Choose the day.' }; patch.day = a.day; }
      /* the seven settings the desk keeps (owner, 2026-12-01); the rest of the format stays as it is */
      const raw = (a.f && typeof a.f === 'object' ? a.f : {}) as Record<string, unknown>, f: Partial<Format> = {};
      const num = (v: unknown) => (v === null ? null : Math.trunc(Number(v)));
      (['buildMin', 'scoutBudget', 'scoutWeight', 'finalists'] as const).forEach((k) => { if (raw[k] != null) f[k] = num(raw[k]) as number; });
      (['publicAt', 'showAt', 'scoutAt', 'voteBudget'] as const).forEach((k) => { if (raw[k] !== undefined) f[k] = num(raw[k]); });
      if (Object.keys(f).length) {
        const { count: started } = await db.from('cities').select('id', { count: 'exact', head: true }).eq('event', event!).not('build_start', 'is', null);
        if (started) return { ok: false, error: 'A place has started, so the rules are locked until the event is over.' };
      }
      const next: Format = { ...evRec!.f, ...f };
      const why = formatProblem(next);
      if (why) return { ok: false, error: why };
      Object.assign(patch, formatRow(f));
      /* a scout's budget follows the event's, for the scouts who had the event's old one */
      const { error } = await db.from('events').update(patch).eq('id', event!);
      if (error) return { ok: false, error: 'The event was not saved. Check the values and try again.' };
      if (f.scoutBudget != null && f.scoutBudget !== evRec!.f.scoutBudget) await db.from('roles').update({ budget: f.scoutBudget }).eq('event', event!).eq('role', 'scout').eq('budget', evRec!.f.scoutBudget);
      /* every place builds for the event's minutes (none has started: the rules lock once one has) */
      if (f.buildMin != null) await db.from('cities').update({ build_min: f.buildMin, vote_after: 0 }).eq('event', event!).is('build_start', null);
      forgetEvents(); forget(); await log(d, 'edit event', null, null, { fields: Object.keys(patch) }, event);
      return { ok: true };
    }
    case 'event.archive': {
      await db.from('events').update({ archived_at: a.archived === false ? null : new Date().toISOString() }).eq('id', event!);
      forgetEvents(); await log(d, a.archived === false ? 'bring back event' : 'archive event', null, null, {}, event);
      return { ok: true };
    }
    case 'luma.events': {
      if (!lumaOn()) return { ok: false, error: 'Luma is not connected on this server.' };
      try {
        const after = new Date(Date.parse(evRec!.day) - 60 * 86400000).toISOString();
        const { data: used } = await db.from('cities').select('luma_event_id, name, event').not('luma_event_id', 'is', null);
        const taken = new Map((used || []).map((u: Row) => [u.luma_event_id as string, u.name as string]));
        const list = (await calendarEvents(after)).map((e) => ({ ...e, taken: taken.get(e.id) || null }));
        return { ok: true, list };
      } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Luma did not answer.' }; }
    }
    case 'place.add': {
      const name = String(a.name || '').trim();
      if (name.length < 2 || name.length > 60) return { ok: false, error: 'Give the place a name, 2 to 60 characters.' };
      const r = await makePlace({ event: event!, day: evRec!.day, name, zone: String(a.zone || ''), start: String(a.start || ''), lumaEvent: a.lumaEvent ? String(a.lumaEvent) : null, luma: a.luma ? String(a.luma) : null, venue: a.venue ? String(a.venue) : null, buildMin: evRec!.f.buildMin, voteAfter: evRec!.f.voteAfter });
      if (!r.ok) return r;
      await log(d, 'add place', r.id, null, { name });
      return { ok: true, id: r.id };
    }
    case 'place.remove': {
      const id = String(a.place || '');
      if (d.eventOf(id) !== event) return { ok: false, error: 'That place is not in this event.', status: 404 };
      const r = await removePlace(id);
      if (!r.ok) return r;
      await log(d, 'remove place', null, id, {}, event);
      return { ok: true };
    }
    case 'outbox.retry': {
      /* only role and claim emails are sent again: a sign-in email carries a one-time link that no desk may read or reuse */
      const { data: o } = await db.from('outbox').select('to_email, template, city, data').eq('id', String(a.id)).in('template', ['role', 'claim']).maybeSingle();
      if (!o) return { ok: false, error: 'That email is gone.', status: 404 };
      const s = await send(o.to_email as string, o.template as 'code', o.data as Record<string, string>, o.city as string | null);
      return { ok: true, status: s.status };
    }
  }
  return { ok: false, error: 'Unknown action.', status: 400 };
}

function sceneData(v: unknown): Row {
  if (!v || typeof v !== 'object') return {};
  const o = v as Row, out: Row = {};
  (['name', 'role', 'line', 'picture', 'heading', 'url', 'label'] as const).forEach((k) => { if (typeof o[k] === 'string') out[k] = (o[k] as string).slice(0, k === 'url' || k === 'picture' ? 500 : 120); });
  if (Array.isArray(o.lines)) out.lines = (o.lines as unknown[]).filter((x) => typeof x === 'string').slice(0, 3).map((x) => (x as string).slice(0, 120));
  if (typeof out.url === 'string' && out.url && !/^https?:\/\//.test(out.url as string)) delete out.url;
  if (o.lang === 'en' || o.lang === 'es' || o.lang === 'fr') out.lang = o.lang;
  return out;
}

/* The hold before the top 3: the entries in a place's top (by its event's format) that the checks put on the hosts'
   list and no host has decided. The stage will not call the top up while there are any. */
export async function topWaiting(city: string): Promise<{ no: number; name: string }[]> {
  const db = admin();
  const { data: c } = await db.from('cities').select('event').eq('id', city).maybeSingle();
  const f = c ? (await eventById(c.event as string))?.f : null;
  if (!f) return [];
  const { data: rows } = await db.from('entries').select(ENTRY_COLS).eq('city', city).is('hidden_at', null);
  const list = ((rows || []) as Row[]).map((e) => entryOfRow(e, false));
  /* the top as the hosts order it (held entries count, as in topByVotes), so a host's hold stops the call-up rather than
     quietly moving the next entry up */
  return byVotes(list, f).slice(0, f.finalists).filter((e) => e.held || (e.check && waiting(e.check.standing))).map((e) => ({ no: e.no, name: e.name }));
}

/* the place's top by votes as the public pages count them (the scouts' votes at their weight, the host's order in a
   tie), never by the hosts' 1st to 3rd: the three the hosts may order */
function byVotes(list: DeskEntry[], f: Format): DeskEntry[] {
  return ranked(list.map((e) => ({ ...e, fin: null })), f, (e) => e.votes);
}
export async function topByVotes(city: string): Promise<{ top: DeskEntry[]; closed: boolean; ordered: boolean; cutTie: DeskEntry[] }> {
  const db = admin();
  const { data: c } = await db.from('cities').select('event, vote_end').eq('id', city).maybeSingle();
  const f = c ? (await eventById(c.event as string))?.f : null;
  if (!c || !f) return { top: [], closed: false, ordered: false, cutTie: [] };
  const { data: rows } = await db.from('entries').select(ENTRY_COLS).eq('city', city).is('hidden_at', null);
  const list = ((rows || []) as Row[]).map((e) => entryOfRow(e, false));
  const all = byVotes(list, f), top = all.slice(0, f.finalists);
  const closed = !!c.vote_end && new Date(c.vote_end as string).getTime() <= Date.now();
  const at = new Map(list.map((e) => [e.no, e.fin]));
  /* a tie across the cut (the last of the top and the next on the same votes) decides who demos: the host settles it
     (tie.settle) before the three are called up or ordered. A tie inside the top changes nothing: the hosts set 1st to 3rd */
  const last = top[f.finalists - 1], next = all[f.finalists];
  const group = last && next && last.votes === next.votes ? all.filter((e) => e.votes === last.votes) : [];
  const cutTie = group.length && !group.every((e) => e.tie != null) ? group : [];
  return { top, closed, ordered: top.length > 0 && top.every((e) => at.get(e.no) != null), cutTie };
}
