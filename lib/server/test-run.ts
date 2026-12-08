/* test-run.ts (server): the test run's places, its testers, the people a tester can be, and the console's controls
   (lib/test-run.ts says what the test run is).
   - Builder Day's desk gives a host or admin a ticket (ticketFor): a signed note, good for five minutes, naming them and
     the cities they may test. The test run's deploy takes it at /try/in, signs them in and keeps who they really are in
     a signed cookie (ME_COOKIE), so they can be someone else and come back.
   - A test place is a copy of its city's row (name, zone, partners, deck) under the test event, with no Luma event, so
     nothing from Luma reaches it and nothing in it reaches Builder Day. Made the first time someone opens it.
   - The people a tester can be have addresses on persona.test: one builder, one voter and one scout for each tester,
     and the sample builders and voters of each place. Every control checks the place is a test place first. */
import { cookies } from 'next/headers';
import { admin, COOKIE_PATH, letTester } from './supabase';
import { nudgeStage } from './stage-nudge';
import { seal, unseal } from './keys';
import { ensurePerson, rolesOf, type Person } from './people';
import { signInPerson } from './auth';
import { forget } from './snapshot';
import { forgetEvents } from './events';
import { CITIES, EVENT, RUN } from '@/lib/day-data';
import { AS_COOKIE, PERSONA_DOMAIN, TEST_EVENT, isTestId, realId, type AsWho } from '@/lib/test-run';

const MIN = 60_000;
const DAY_EVENT = 'builder-day-2026';
export const ME_COOKIE = 'hd_test_me';

/* ---------------- the ticket, on Builder Day's desk ---------------- */
export type Ticket = { p: string; e: string; n: string | null; c: string[] | 'all'; x: number };
/* the cities this person may test: every city for a super admin or an admin of Builder Day, a host's own places */
export async function testableBy(person: Person): Promise<string[] | 'all' | null> {
  const roles = await rolesOf(person.id);
  if (roles.some((r) => r.role === 'super' || (r.role === 'admin' && r.event === DAY_EVENT))) return 'all';
  const hosts = roles.filter((r) => r.role === 'host' && r.event === DAY_EVENT);
  if (!hosts.length) return null;
  if (hosts.some((r) => !r.city)) return 'all';
  return Array.from(new Set(hosts.map((r) => r.city as string)));
}
export function ticketFor(person: Person, c: string[] | 'all'): string {
  return seal('test-ticket', { p: person.id, e: person.email, n: person.name, c, x: Date.now() + 5 * MIN } satisfies Ticket);
}
export function readTicket(t: string): Ticket | null {
  const k = unseal<Ticket>('test-ticket', t);
  return k && k.x > Date.now() ? k : null;
}

/* ---------------- who the tester really is ---------------- */
export type Me = { p: string; e: string; n: string | null; c: string[] | 'all'; x: number };
export async function readMe(): Promise<Me | null> {
  const v = (await cookies()).get(ME_COOKIE)?.value;
  const m = v ? unseal<Me>('test-me', v) : null;
  return m && m.x > Date.now() ? m : null;
}
async function keepMe(m: Omit<Me, 'x'>) {
  (await cookies()).set(ME_COOKIE, seal('test-me', { ...m, x: Date.now() + 12 * 60 * MIN }), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: COOKIE_PATH, maxAge: 12 * 60 * 60 });
}
async function showAs(as: AsWho, city: string) {
  (await cookies()).set(AS_COOKIE, as + ':' + city, { httpOnly: false, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: COOKIE_PATH, maxAge: 12 * 60 * 60 });
}
/* the test places this tester may use, east to west */
export const placesOf = (m: Me): string[] => CITIES.map((c) => c.id).filter((id) => m.c === 'all' || m.c.includes(realId(id)));

/* ---------------- the test event and its places ---------------- */
async function ensureEvent() {
  const db = admin();
  const { data: have } = await db.from('events').select('id').eq('id', TEST_EVENT).maybeSingle();
  if (have) return;
  const { data: day, error } = await db.from('events').select('*').eq('id', DAY_EVENT).single();
  if (error || !day) throw new Error('Builder Day’s event row was not found.');
  const row = { ...day, id: TEST_EVENT, name: EVENT.name, short: EVENT.short, open: 'open', opens_at: null, picks_shown_at: null, archived_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), updated_by: null };
  const { error: e2 } = await db.from('events').insert(row);
  if (e2 && !/duplicate/.test(e2.message)) throw new Error(e2.message);
  forgetEvents();
}

const roomCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');

/* the test place of a city, made from the city's own row and deck the first time */
export async function ensurePlace(id: string): Promise<void> {
  if (!isTestId(id)) throw new Error('Not a test place.');
  const db = admin();
  const { data: have } = await db.from('cities').select('id').eq('id', id).maybeSingle();
  if (have) return;
  await ensureEvent();
  const { data: real, error } = await db.from('cities').select('*').eq('id', realId(id)).single();
  if (error || !real) throw new Error('That city was not found.');
  const row = {
    ...real, id, i: 100 + Number(real.i), event: TEST_EVENT, luma_event_id: null, room_code: roomCode(), room_code_prev: null, room_code_at: null,
    planned_start: new Date(Date.now() + 15 * MIN).toISOString(), build_start: null, build_end: null, vote_end: null,
    submissions_paused: false, voting_paused: false, updated_at: new Date().toISOString(),
  };
  const { error: e2 } = await db.from('cities').insert(row);
  if (e2) { if (/duplicate/.test(e2.message)) return; throw new Error(e2.message); }
  /* its deck: the city's own scenes (speakers, partners, notes), in the same order */
  const { data: scenes } = await db.from('scenes').select('position, kind, title, data, notes, hidden, event').eq('city', realId(id)).order('position');
  const { data: made } = await db.from('scenes').insert((scenes || []).map((s) => ({ ...s, city: id }))).select('id, position, kind').order('position');
  const first = (made || []).find((s) => s.kind === 'doors') || made?.[0];
  await db.from('stage').upsert({ city: id, scene: first?.id ?? null, step: 0 });
  forgetEvents();
}

/* a tester's roles in the test run: admin of the test event, host of each of their test places */
async function grant(person: Person, places: string[]) {
  const db = admin();
  const have = await rolesOf(person.id);
  const add: Record<string, unknown>[] = [];
  if (!have.some((r) => r.role === 'admin' && r.event === TEST_EVENT)) add.push({ person: person.id, role: 'admin', event: TEST_EVENT, city: null });
  for (const c of places) if (!have.some((r) => r.role === 'host' && r.event === TEST_EVENT && r.city === c)) add.push({ person: person.id, role: 'host', event: TEST_EVENT, city: c });
  if (add.length) { const { error } = await db.from('roles').insert(add); if (error) throw new Error(error.message); }
  letTester(person.email);
}

/* a tester arrives (from the ticket, or a team member signed in on the test run itself): their places made, their
   roles given, signed in as themselves */
export async function arrive(m: Omit<Me, 'x'>): Promise<{ ok: true; first: string } | { ok: false; error: string }> {
  if (RUN !== 'test') return { ok: false, error: 'Only in the test run.' };
  const person = await ensurePerson(m.e, m.n);
  const me = { ...m, p: person.id };
  const places = placesOf({ ...me, x: 0 });
  if (!places.length) return { ok: false, error: 'You host no city of Builder Day yet, so there is no test place for you.' };
  await ensureEvent();
  for (const id of places) await ensurePlace(id);
  await grant(person, places);
  const s = await signInPerson(person.email, person.name);
  if (!s.ok) return s;
  await keepMe(me);
  await showAs('me', places[0]);
  return { ok: true, first: places[0] };
}

/* ---------------- being someone else ---------------- */
const tag = (p: string) => p.replace(/-/g, '').slice(0, 8);
export const personaEmail = (as: Exclude<AsWho, 'me' | 'none'>, me: Me) => as + '.' + tag(me.p) + '@' + PERSONA_DOMAIN;
const firstName = (m: Me) => (m.n || m.e.split('@')[0]).split(/[ .]/)[0];
const personaName = (as: Exclude<AsWho, 'me' | 'none'>, m: Me) => ({ builder: 'Builder', voter: 'Voter', scout: 'Scout' })[as] + ' (' + firstName(m) + '’s test)';

function placeOK(m: Me, city: string) {
  if (!isTestId(city) || !placesOf(m).includes(city)) throw new Error('That is not one of your test places.');
}

export async function be(m: Me, as: AsWho, city: string): Promise<{ ok: true } | { ok: false; error: string }> {
  placeOK(m, city);
  await ensurePlace(city);
  /* no account: the browser signs out first (the console calls /api/auth/out); only the bar's cookie changes here */
  if (as === 'none') { await showAs('none', city); return { ok: true }; }
  if (as === 'me') {
    const s = await signInPerson(m.e, m.n);
    if (!s.ok) return s;
    await showAs('me', city);
    return { ok: true };
  }
  const db = admin(), email = personaEmail(as, m);
  const p = await ensurePerson(email, personaName(as, m));
  if (as === 'builder') {
    /* on the place's list (not checked in: checking them in is part of the test), moved here if on another */
    const { data: pass } = await db.from('passes').select('id, city').eq('person', p.id).eq('event', TEST_EVENT).maybeSingle();
    if (!pass) await db.from('passes').insert({ person: p.id, city, event: TEST_EVENT, source: 'host', list_email: email, added_by: m.p });
    else if (pass.city !== city) await db.from('passes').update({ city, checked_in_at: null, checked_in_how: null, checked_in_by: null }).eq('id', pass.id);
  }
  if (as === 'scout') {
    const { data: roles } = await db.from('roles').select('id, city').eq('person', p.id).eq('event', TEST_EVENT).eq('role', 'scout');
    if (!(roles || []).some((r) => r.city === city)) {
      if (roles?.length) await db.from('roles').delete().in('id', roles.map((r) => r.id));
      await db.from('roles').insert({ person: p.id, role: 'scout', event: TEST_EVENT, city, budget: EVENT.scoutVotes, added_by: m.p });
    }
  }
  const s = await signInPerson(email, p.name);
  if (!s.ok) return s;
  await showAs(as, city);
  return { ok: true };
}

/* the test builder's place, checked in or not (the console's shortcut for the desk's Check-in) */
export async function checkInBuilder(m: Me, city: string, on: boolean) {
  placeOK(m, city);
  const p = await ensurePerson(personaEmail('builder', m));
  const db = admin();
  const { data: pass } = await db.from('passes').select('id, city').eq('person', p.id).eq('event', TEST_EVENT).maybeSingle();
  if (!pass) await db.from('passes').insert({ person: p.id, city, event: TEST_EVENT, source: 'host', list_email: p.email, added_by: m.p, ...(on ? { checked_in_at: new Date().toISOString(), checked_in_how: 'host', checked_in_by: m.p } : {}) });
  else await db.from('passes').update(on ? { city, checked_in_at: new Date().toISOString(), checked_in_how: 'host', checked_in_by: m.p } : { checked_in_at: null, checked_in_how: null, checked_in_by: null }).eq('id', pass.id);
}

/* ---------------- the clock ---------------- */
/* minute m of building (start = m 0, close = 90); null: back to the doors, nothing started */
export async function setClock(m: Me, city: string, at: number | null) {
  placeOK(m, city);
  const db = admin();
  const { data: c } = await db.from('cities').select('build_min, vote_after').eq('id', city).single();
  if (at == null) {
    await db.from('cities').update({ build_start: null, build_end: null, vote_end: null, submissions_paused: false, voting_paused: false, planned_start: new Date(Date.now() + 15 * MIN).toISOString() }).eq('id', city);
  } else {
    const len = Number(c?.build_min ?? 90), after = Number(c?.vote_after ?? 0);
    /* a close lands a few seconds past the end, so every page reads it as closed */
    const start = Date.now() - Math.min(at, len) * MIN - (at >= len ? 5000 : 0);
    await db.from('cities').update({
      build_start: new Date(start).toISOString(), build_end: new Date(start + len * MIN).toISOString(), vote_end: new Date(start + (len + after) * MIN).toISOString(),
      planned_start: new Date(Math.min(start, Date.now())).toISOString(), submissions_paused: false, voting_paused: false,
    }).eq('id', city);
  }
  await db.from('log').insert({ who: m.p, what: at == null ? 'test run: clock back to doors' : 'test run: clock to minute ' + at, city, event: TEST_EVENT });
  forget(city); await nudgeStage({ city });
}

/* ---------------- sample projects and votes ---------------- */
const SAMPLE: [string, string, string][] = [
  ['bazaar-map', 'Bazaar Map', 'Find stalls by what they sell, live.'], ['beach-clean', 'Beach Clean', 'Log the litter you pick up, as a team.'],
  ['bike-lock', 'Bike Lock', 'Share a bike lock code that expires.'], ['bus-buddy', 'Bus Buddy', 'Who is on your bus, right now.'],
  ['ceviche-spot', 'Ceviche Spot', 'The best ceviche near you, rated by taste.'], ['chai-split', 'Chai Split', 'Split chai rounds fairly.'],
  ['choir-finder', 'Choir Finder', 'Choirs looking for your voice part.'], ['crate-digger', 'Crate Digger', 'Dig through record crates by mood.'],
  ['desk-radio', 'Desk Radio', 'A radio station for your desk neighbours.'], ['exam-buddy', 'Exam Buddy', 'Find a study buddy for the same exam.'],
  ['fridge-log', 'Fridge Log', 'What is in the office fridge, and whose.'], ['gig-map', 'Gig Map', 'Gigs on a map, tonight only.'],
  ['kopi-order', 'Kopi Order', 'Order kopi for the whole table.'], ['library-seat', 'Library Seat', 'Free library seats, live.'],
  ['lunch-lottery', 'Lunch Lottery', 'Lunch with a random teammate.'], ['night-market', 'Night Market', 'Night market stalls on one map.'],
  ['pixel-garden', 'Pixel Garden', 'A garden that grows from your commits.'],
];
const SURNAMES = ['Ito', 'Okafor', 'Silva', 'Novak', 'Haddad', 'Kim', 'Moreau', 'Reyes', 'Patel', 'Larsen', 'Costa', 'Nguyen', 'Weber', 'Rossi', 'Adeyemi', 'Sato', 'Jansen'];
const REACTS = ['fire', 'mind', 'love', 'lol', 'clap', 'ship'];

/* n sample projects from sample builders (checked in), and votes on every project of the place from sample voters,
   spread over the time so far, two sample scouts among them. Starts the clock at minute 40 if it has
   not started. */
export async function fill(m: Me, city: string, n = 8): Promise<{ added: number; votes: number }> {
  placeOK(m, city);
  const db = admin();
  let { data: c } = await db.from('cities').select('build_start, build_end, build_min').eq('id', city).single();
  if (!c?.build_start) { await setClock(m, city, 40); ({ data: c } = await db.from('cities').select('build_start, build_end, build_min').eq('id', city).single()); }
  const start = Date.parse(c!.build_start as string), end = Date.parse(c!.build_end as string), now = Math.min(Date.now(), end), minute = (now - start) / MIN;
  const short = realId(city).replace(/-/g, '').slice(0, 10);
  const { data: had } = await db.from('entries').select('slug').eq('city', city);
  const taken = new Set((had || []).map((x) => x.slug as string));
  const fresh = SAMPLE.filter(([slug]) => !taken.has(slug)).slice(0, n);
  const at = (k: number, of: number) => new Date(start + Math.max(3, Math.min(minute - 1, 8 + (k + 1) * (Math.max(minute - 10, 5) / (of + 1)))) * MIN).toISOString();
  for (const [k, [slug, name, pitch]] of fresh.entries()) {
    const i = SAMPLE.findIndex((s) => s[0] === slug);
    const b = await ensurePerson('fill' + String(i + 1).padStart(2, '0') + '.' + short + '@' + PERSONA_DOMAIN, name.split(' ')[0] + ' ' + SURNAMES[i % SURNAMES.length]);
    const { data: pass } = await db.from('passes').select('id').eq('person', b.id).eq('event', TEST_EVENT).maybeSingle();
    const inAt = new Date(start - 10 * MIN).toISOString();
    if (!pass) await db.from('passes').insert({ person: b.id, city, event: TEST_EVENT, source: 'host', list_email: b.email, checked_in_at: inAt, checked_in_how: 'host', checked_in_by: m.p });
    else await db.from('passes').update({ city, checked_in_at: inAt, checked_in_how: 'host', checked_in_by: m.p }).eq('id', pass.id);
    /* a sample builder keeps one project in the test event: an older one in another place goes */
    await db.from('entries').delete().eq('owner', b.id).eq('event', TEST_EVENT);
    const when = at(k, fresh.length);
    const { data: e, error } = await db.from('entries').insert({
      held_at: null, city, event: TEST_EVENT, owner: b.id, slug, name, pitch, url: 'https://supabase.com', repo: 'https://github.com/supabase/supabase',
      /* with the base: a video's poster is not passed through at() */
      picture: (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/sample/projects/' + slug + '.jpg', picture_from: 'shot', products: ['database', 'auth'], created_at: when, updated_at: when, via: 'web',
    }).select('id').single();
    if (error || !e) throw new Error(error?.message || 'no entry');
    /* checked and cleared, so no check looks at the made-up repository and no sweep holds it */
    await db.from('entry_checks').upsert({ entry: e.id, score: 0, signals: [], notes: [], checked_at: new Date().toISOString(), swept_at: new Date().toISOString() });
  }
  /* votes: 30 sample voters, 1 to 3 votes each, on the place's projects that were in by then */
  const { data: ents } = await db.from('entries').select('id, created_at').eq('city', city).is('hidden_at', null).is('held_at', null);
  const list = (ents || []).map((x) => ({ id: x.id as string, at: Date.parse(x.created_at as string) }));
  let votes = 0;
  if (list.length) {
    const rows: Record<string, unknown>[] = [], reacts: Record<string, unknown>[] = [];
    for (let v = 0; v < 30; v++) {
      const voter = await ensurePerson('voter' + String(v + 1).padStart(2, '0') + '.' + short + '@' + PERSONA_DOMAIN);
      const { data: mine } = await db.from('votes').select('entry').eq('person', voter.id);
      const seen = new Set((mine || []).map((x) => x.entry as string));
      const k = 1 + Math.floor(Math.random() * 3);
      for (let j = 0; j < k; j++) {
        const t = start + (5 + Math.random() * Math.max(1, minute - 5)) * MIN;
        const open = list.filter((x) => x.at < t && !seen.has(x.id));
        if (!open.length) continue;
        /* a few projects draw more votes, so the ranking has a shape */
        const pick = open[Math.floor(Math.pow(Math.random(), 1.8) * open.length)];
        seen.add(pick.id);
        rows.push({ entry: pick.id, person: voter.id, kind: 'public', n: 1, created_at: new Date(t).toISOString() });
        if (Math.random() < 0.5) reacts.push({ entry: pick.id, person: voter.id, kind: REACTS[Math.floor(Math.random() * REACTS.length)], created_at: new Date(t).toISOString() });
      }
    }
    /* two sample scouts vote like everyone (Builder Day: the same key, one vote per project, from the start); each of
       their votes counts as the event's scout weight in the tally */
    for (let j = 0; j < 2; j++) {
      const scout = await ensurePerson('scout' + (j + 1) + '.' + short + '@' + PERSONA_DOMAIN, 'Sample scout ' + (j + 1));
      const { data: jr } = await db.from('roles').select('id').eq('person', scout.id).eq('event', TEST_EVENT).eq('city', city).eq('role', 'scout').maybeSingle();
      if (!jr) await db.from('roles').insert({ person: scout.id, role: 'scout', event: TEST_EVENT, city, budget: EVENT.scoutVotes, added_by: m.p });
      const { data: had } = await db.from('votes').select('entry').eq('person', scout.id);
      const seen = new Set((had || []).map((x) => x.entry as string));
      for (let q = 0; q < 3; q++) {
        const t = start + (5 + Math.random() * Math.max(1, minute - 5)) * MIN;
        const open = list.filter((x) => x.at < t && !seen.has(x.id));
        if (!open.length) continue;
        const pick = open[Math.floor(Math.random() * open.length)];
        seen.add(pick.id);
        rows.push({ entry: pick.id, person: scout.id, kind: 'scout', n: 1, created_at: new Date(t).toISOString() });
      }
    }
    for (let i = 0; i < rows.length; i += 200) { const { error } = await db.from('votes').insert(rows.slice(i, i + 200)); if (error) throw new Error(error.message); }
    if (reacts.length) await db.from('reactions').upsert(reacts, { onConflict: 'entry,person,kind', ignoreDuplicates: true });
    votes = rows.length;
  }
  await db.from('log').insert({ who: m.p, what: 'test run: ' + fresh.length + ' sample projects, ' + votes + ' votes', city, event: TEST_EVENT });
  forget(city);
  return { added: fresh.length, votes };
}

/* ---------------- the test builder's own project ---------------- */
/* Gives the tester's builder a project in this place, as if they had submitted it: Launch Week's page with its real
   screenshot, icon and scroll clip. With a fault, the checks found commits from before the start and a big first push,
   so it waits for a host (off the list, the desk's Needs a look, the builder's held box); without, it is checked and in.
   Checks in the builder and starts the clock at minute 40 if needed. */
export async function builderProject(m: Me, city: string, fault: boolean) {
  placeOK(m, city);
  const db = admin();
  const { data: c } = await db.from('cities').select('build_start, build_end').eq('id', city).single();
  if (!c?.build_start) await setClock(m, city, 40);
  else if (c.build_end && Date.parse(c.build_end as string) < Date.now()) throw new Error('Building has closed here: move the clock back first.');
  await checkInBuilder(m, city, true);
  const p = await ensurePerson(personaEmail('builder', m), personaName('builder', m));
  await db.from('entries').delete().eq('owner', p.id).eq('event', TEST_EVENT);
  const now = new Date().toISOString(), base = process.env.NEXT_PUBLIC_BASE_PATH || '';
  /* a slug is unique in its city, and every tester has their own builder: another tester's Launch Week may be here */
  const { data: same } = await db.from('entries').select('slug').eq('city', city).like('slug', 'launch-week%');
  const taken = new Set((same || []).map((x) => x.slug as string));
  let slug = 'launch-week';
  for (let i = 2; taken.has(slug); i++) slug = 'launch-week-' + i;
  const { data: e, error } = await db.from('entries').insert({
    held_at: fault ? now : null, city, event: TEST_EVENT, owner: p.id, slug, name: 'Launch Week',
    pitch: 'Five days of launches from Supabase, one a day.', url: 'https://supabase.com/launch-week', repo: 'https://github.com/supabase/supabase',
    picture: base + '/sample/shot.jpg', picture_from: 'shot', favicon: base + '/sample/icon.png', clip: base + '/sample/clip.mp4', products: ['database', 'auth', 'storage'],
    created_at: now, updated_at: now, via: 'web',
  }).select('id').single();
  if (error || !e) throw new Error(error?.message || 'no entry');
  const repo = 'https://github.com/supabase/supabase';
  const signals = fault ? [
    { id: 'old-commits', w: 0.6, say: 'Commits dated before the start: the first is from years ago.', link: repo + '/commits' },
    { id: 'big-first', w: 0.35, say: 'The first push already held a large finished project.', link: repo },
  ] : [];
  /* read at the press, as a submit's checks are (swept_at would say it was read after the close) */
  await db.from('entry_checks').upsert({ entry: e.id, score: fault ? 0.74 : 0, signals, notes: [], checked_at: now, swept_at: null });
  await db.from('log').insert({ who: m.p, what: 'test run: builder project ' + (fault ? 'with a fault' : 'with no fault'), city, event: TEST_EVENT });
  forget(city); await nudgeStage({ city });
}

/* ---------------- reset ---------------- */
/* the place as it was made: no projects, votes or list, the clock at the doors, the stage on its first scene. The
   testers' roles and the sample people stay. */
export async function reset(m: Me, city: string) {
  placeOK(m, city);
  const db = admin();
  const { data: ents } = await db.from('entries').select('id').eq('city', city);
  const ids = (ents || []).map((x) => x.id as string);
  if (ids.length) {
    await db.from('submissions').delete().in('entry', ids);
    await db.from('reactions').delete().in('entry', ids);
    await db.from('votes').delete().in('entry', ids);
    await db.from('scores').delete().in('entry', ids);
    await db.from('entry_checks').delete().in('entry', ids);
    await db.from('tally').delete().in('entry', ids);
    await db.from('entries').delete().in('id', ids);
  }
  await db.from('submissions').delete().eq('city', city);
  await db.from('passes').delete().eq('city', city);
  await setClock(m, city, null);
  const { data: first } = await db.from('scenes').select('id').eq('city', city).eq('kind', 'doors').order('position').limit(1).maybeSingle();
  await db.from('stage').update({ scene: first?.id ?? null, step: 0, blank: false, qr: false, chart_on: false, timer: { ends_at: null, paused_left: null }, data: {} }).eq('city', city);
  await db.from('log').insert({ who: m.p, what: 'test run: place reset', city, event: TEST_EVENT });
  forget(city);
}

/* ---------------- what the console shows ---------------- */
export type PlaceState = {
  id: string; name: string; minute: number | null; closed: boolean; entries: number; votes: number; listed: number; checkedIn: number;
  builderIn: boolean | null; builderEntry: string | null; builderHeld: boolean;
};
export async function placeState(m: Me, city: string): Promise<PlaceState> {
  placeOK(m, city);
  await ensurePlace(city);
  const db = admin();
  const builder = await ensurePerson(personaEmail('builder', m));
  const [{ data: c }, { count: entries }, { data: ents }, { count: listed }, { count: checkedIn }, { data: bp }, { data: be }] = await Promise.all([
    db.from('cities').select('name, build_start, build_end').eq('id', city).single(),
    db.from('entries').select('id', { count: 'exact', head: true }).eq('city', city),
    db.from('entries').select('id').eq('city', city),
    db.from('passes').select('id', { count: 'exact', head: true }).eq('city', city),
    db.from('passes').select('id', { count: 'exact', head: true }).eq('city', city).not('checked_in_at', 'is', null),
    db.from('passes').select('city, checked_in_at').eq('person', builder.id).eq('event', TEST_EVENT).maybeSingle(),
    db.from('entries').select('slug, city, held_at').eq('owner', builder.id).eq('event', TEST_EVENT).maybeSingle(),
  ]);
  const ids = (ents || []).map((x) => x.id as string);
  const { count: votes } = ids.length ? await db.from('votes').select('id', { count: 'exact', head: true }).in('entry', ids) : { count: 0 };
  const start = c?.build_start ? Date.parse(c.build_start as string) : null, end = c?.build_end ? Date.parse(c.build_end as string) : null;
  return {
    id: city, name: (c?.name as string) || city,
    minute: start == null ? null : Math.max(0, Math.floor((Date.now() - start) / MIN)), closed: end != null && Date.now() > end,
    entries: entries || 0, votes: votes || 0, listed: listed || 0, checkedIn: checkedIn || 0,
    builderIn: bp && bp.city === city ? !!bp.checked_in_at : null, builderEntry: be && be.city === city ? (be.slug as string) : null, builderHeld: !!(be && be.city === city && be.held_at),
  };
}
