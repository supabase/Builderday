/* snapshot.ts: builds the public snapshots from the database, with the service role, choosing only public columns.
   Each city's snapshot is kept for two seconds in this server's memory (the edge cache does the same in front of it),
   so a thousand people watching one city cost one database read every two seconds. The last good snapshot is kept
   as well: when the database cannot be reached, it is served marked stale instead of an error.

   What is kept is the whole truth; what leaves for the public is publicCity/publicDay: while a city's counts are
   hidden (from the start of building until its event's show_at minutes in) no count leaves, worked out at the moment
   of each answer, so no cache can carry a count into the hidden stretch or hold one back after it. citySnapshot/daySnapshot are the truth and stay inside this file. */
import { hiddenSpan, publicSnap, type CitySnap, type DaySnap, type SnapCity, type SnapEntry, type SnapStep } from '@/lib/event/snapshot';
import { admin } from './supabase';
import { EVENT, RUN } from '@/lib/day-data';
import { placesShown } from '@/lib/stage/deck';

/* the test run (lib/test-run.ts) is a handful of testers pressing the clock and wanting to see it at once: it keeps nothing */
const FRESH = RUN === 'test';
const TTL = FRESH ? 0 : 1000;
const ms = (v: string | null) => (v ? new Date(v).getTime() : null);
type Row = Record<string, unknown>;

function cityOf(r: Row, rules: Map<string, Rules>): SnapCity {
  return {
    id: r.id as string, name: r.name as string, offset: r.offset_min as number, venue: (r.venue as string) || null, luma: (r.luma_url as string) || null, editor: (r.editor_name as string) || null,
    planned: ms(r.planned_start as string)!, buildMin: r.build_min as number, voteAfter: r.vote_after as number,
    buildStart: ms(r.build_start as string), buildEnd: ms(r.build_end as string), voteEnd: ms(r.vote_end as string),
    submissionsPaused: !!r.submissions_paused, votingPaused: !!r.voting_paused,
    ...(rules.get(r.event as string) || { showAt: EVENT.showAt, publicAt: EVENT.publicAt, scoutAt: EVENT.scoutAt, scoutWeight: EVENT.scoutWeight, voteBudget: EVENT.voteBudget, oneCount: true }),
  };
}
type Rules = { showAt: number | null; publicAt: number | null; scoutAt: number | null; scoutWeight: number; voteBudget: number | null; oneCount: boolean };
/* each event's voting rules (show_at, public_at, scout_at, scout_weight); when the columns are not there yet (a
   database without the migrations) every place keeps the event's own defaults */
async function rulesOf(): Promise<Map<string, Rules>> {
  const m = new Map<string, Rules>();
  const { data, error } = await admin().from('events').select('id, show_at, public_at, scout_at, scout_weight, vote_budget, decide');
  if (!error) (data || []).forEach((r: Row) => m.set(r.id as string, {
    showAt: r.show_at == null ? null : Number(r.show_at), publicAt: r.public_at == null ? null : Number(r.public_at),
    scoutAt: r.scout_at == null ? null : Number(r.scout_at), scoutWeight: Number(r.scout_weight) || 1,
    voteBudget: r.vote_budget == null ? null : Number(r.vote_budget), oneCount: r.decide === 'both',
  }));
  return m;
}
const CITY_COLS = 'id, i, event, name, offset_min, venue, luma_url, editor_name, planned_start, build_min, vote_after, build_start, build_end, vote_end, submissions_paused, voting_paused';

/* kept per city between reads (see build) */
type Deep = { steps: SnapStep[]; who: string[]; upto: string | null; fullAt: number; reacts: Map<string, Record<string, number>>; reactAt: number };
const deepKeep = new Map<string, Deep>();

/* the votes of these entries after what is kept, oldest first, a scout's at its event's weight, as the tally counts it */
async function readVotes(k: Deep, ent: string[], byId: Map<string, SnapEntry & { city: string }>, scoutWeight: number): Promise<void> {
  const db = admin();
  for (let c = 0; c < ent.length; c += 150) {
    const chunk = ent.slice(c, c + 150);
    for (let from = 0; ; from += 1000) {
      let q = db.from('votes').select('entry, n, kind, created_at').in('entry', chunk);
      if (k.upto) q = q.gt('created_at', k.upto);
      const { data, error } = await q.order('created_at').order('id').range(from, from + 999);
      if (error) throw new Error(error.message);
      (data || []).forEach((v: Row) => {
        const e = byId.get(v.entry as string); if (!e) return;
        const scout = v.kind === 'scout', t = ms(v.created_at as string)!;
        k.steps.push([e.no, t, (v.n as number) * (scout ? scoutWeight : 1), scout ? 1 : 0]); k.who.push(v.entry as string);
        if (!k.upto || (v.created_at as string) > k.upto) k.upto = v.created_at as string;
      });
      if (!data || data.length < 1000) break;
    }
  }
  /* the chunks were read one after another, so put the whole in time order */
  const order = k.steps.map((_, i) => i).sort((x, y) => k.steps[x][1] - k.steps[y][1]);
  k.steps = order.map((i) => k.steps[i]); k.who = order.map((i) => k.who[i]);
}

/* the reactions of these entries, counted by kind */
async function readReacts(ent: string[]): Promise<Map<string, Record<string, number>>> {
  const out = new Map<string, Record<string, number>>();
  for (let c = 0; c < ent.length; c += 150) {
    const chunk = ent.slice(c, c + 150);
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin().from('reactions').select('entry, kind').in('entry', chunk).order('entry').order('person').order('kind').range(from, from + 999);
      if (error) throw new Error(error.message);
      (data || []).forEach((r: Row) => { const m = out.get(r.entry as string) || {}; m[r.kind as string] = (m[r.kind as string] || 0) + 1; out.set(r.entry as string, m); });
      if (!data || data.length < 1000) break;
    }
  }
  return out;
}

const ENTRY_COLS = 'id, no, city, slug, name, pitch, url, repo, video, picture, favicon, clip, clip_ms, products, via, created_at, with_names, people!entries_owner_fkey(name), tie_rank, final_rank, tally(votes, scout_votes, reached_at)';
/* every visible entry, in pages: the API answers at most 1000 rows to one read, however high the limit asked for */
async function entryRows(ids: string[] | null): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    let q = admin().from('entries').select(ENTRY_COLS).is('hidden_at', null).is('held_at', null);
    /* this site's event only: another event's places (a run-through) are never served here */
    q = (ids ? q.in('city', ids) : q).eq('event', EVENT.id);
    const { data, error } = await q.order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data || []) as unknown as Row[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/* one read for the cities' visible entries, grouped per city. Deep (a city's own page): with the vote steps and the
   reactions. Shallow (the day, which the public gets without steps): entries and their tally only, so fourteen cities'
   votes are never read just to be thrown away. */
async function build(ids: string[] | null, deep = true): Promise<CitySnap[]> {
  const db = admin(), at = Date.now();
  let cq = db.from('cities').select(CITY_COLS).order('i');
  /* all at once: this site's event only (another event's places, such as a run-through, are never in its day) */
  if (ids) cq = cq.in('id', ids);
  cq = cq.eq('event', EVENT.id);
  const [cities, entryList, rules] = await Promise.all([cq, entryRows(ids), rulesOf()]);
  if (cities.error) throw new Error(cities.error.message);
  const byId = new Map<string, SnapEntry & { city: string }>();
  entryList.forEach((e: Row) => {
    const t = (Array.isArray(e.tally) ? e.tally[0] : e.tally) as Row | null, p = e.people as Row | null;
    byId.set(e.id as string, {
      city: e.city as string, no: e.no as number, slug: e.slug as string, name: e.name as string, pitch: e.pitch as string, url: e.url as string,
      repo: (e.repo as string) || null, video: (e.video as string) || null, picture: (e.picture as string) || null, by: (e.with_names as string) || (p?.name as string) || null,
      via: e.via as 'editor' | 'web', created: ms(e.created_at as string)!,
      votes: (t?.votes as number) || 0, scout: (t?.scout_votes as number) || 0, reached: ms(t?.reached_at as string) || ms(e.created_at as string)!,
      tie: e.tie_rank == null ? null : Number(e.tie_rank), fin: e.final_rank == null ? null : Number(e.final_rank),
      favicon: (e.favicon as string) || null, clip: (e.clip as string) || null, clipMs: e.clip_ms == null ? null : Number(e.clip_ms), products: (e.products as string[]) || [], reacts: {},
    });
  });
  /* a scout's vote at its event's weight, as the tally counts it */
  const weight = new Map<string, number>();
  (cities.data || []).forEach((c: Row) => weight.set(c.id as string, rules.get(c.event as string)?.scoutWeight || 1));
  /* the vote steps, oldest first, and the reactions, for a city's own page. A busy city has thousands of votes, and
     this runs every two seconds on every server instance that has a reader: so the steps are kept and only the votes
     after the last one seen are read; the whole is read again each minute (a vote taken back is dropped then), the
     reactions every fifteen seconds. */
  const steps = new Map<string, SnapStep[]>();
  if (deep && ids && ids.length === 1) {
    const key = ids[0], ent = Array.from(byId.keys());
    let k = deepKeep.get(key);
    if (!k || at - k.fullAt > 60_000) k = { steps: [], who: [], upto: null, fullAt: at, reacts: new Map(), reactAt: 0 };
    await readVotes(k, ent, byId, weight.get(key) || 1);
    /* what is kept must add up to the tally. It falls short when a vote landed with an earlier time than the last one
       seen (two commits out of order, or data loaded with past times): read the whole again, at most every 5 s */
    if (at - k.fullAt > 5_000) {
      const sum = new Map<string, number>();
      k.steps.forEach((s, i) => sum.set(k!.who[i], (sum.get(k!.who[i]) || 0) + s[2]));
      if (Array.from(byId.entries()).some(([id, e]) => (sum.get(id) || 0) !== e.votes)) {
        k = { steps: [], who: [], upto: null, fullAt: at, reacts: k.reacts, reactAt: k.reactAt };
        await readVotes(k, ent, byId, weight.get(key) || 1);
      }
    }
    if (at - k.reactAt > 15_000) { k.reacts = await readReacts(ent); k.reactAt = at; }
    deepKeep.set(key, k);
    steps.set(key, k.steps.filter((_, i) => byId.has(k!.who[i])));
    k.reacts.forEach((r, id) => { const e = byId.get(id); if (e) e.reacts = { ...r }; });
  }
  const shut = await placesShut(Array.from(new Set(Array.from(byId.values()).filter((e) => e.fin != null).map((e) => e.city))), at, cities.data || []);
  return (cities.data || []).map((c: Row) => {
    const city = cityOf(c, rules);
    const list = Array.from(byId.values()).filter((e) => e.city === city.id).map(({ city: _c, ...e }) => { void _c; return e; }).sort((a, b) => a.created - b.created || a.no - b.no);
    const st = (steps.get(city.id) || []).sort((a, b) => a[1] - b[1]);
    return { at, city, entries: list, steps: st, ...(shut.has(city.id) ? { placesShut: true } : {}) };
  });
}

/* the cities whose hosts' places wait for the stage: a top 3 scene in the deck, and the stage not yet past its last
   reveal (on the top 3 with fewer than three out, or on a scene before it). An hour after voting closes they show
   whatever the stage did; a city with no stage or no top 3 scene shows them at once. A read that fails shows them. */
async function placesShut(ids: string[], at: number, rows: Row[]): Promise<Set<string>> {
  const out = new Set<string>();
  const open = ids.filter((id) => { const r = rows.find((c) => c.id === id); const end = ms((r?.vote_end as string) ?? null); return !end || at < end + 60 * 60000; });
  if (!open.length) return out;
  const db = admin();
  const [st, sc] = await Promise.all([db.from('stage').select('city, scene, step').in('city', open), db.from('scenes').select('id, city, kind, position, hidden').in('city', open)]);
  if (st.error || sc.error) return out;
  for (const id of open) {
    const deck = (sc.data || []).filter((s) => s.city === id), top = deck.filter((s) => s.kind === 'top3' && !s.hidden).sort((a, b) => a.position - b.position)[0];
    const row = (st.data || []).find((s) => s.city === id), cur = row?.scene ? deck.find((s) => s.id === row.scene) : null;
    if (!top || !cur) continue;
    if (cur.kind === 'top3' ? placesShown(Number(row!.step) || 0) < 3 : cur.position < top.position) out.add(id);
  }
  return out;
}

const cache = new Map<string, { at: number; snap: CitySnap }>(), last = new Map<string, CitySnap>(), lastAt = new Map<string, number>();
/* after a write drops the kept snapshot, one younger than this is still given out at once while a new one is read behind
   it: a room submitting at once drops it a thousand times, and readers would otherwise each wait for a rebuild under that
   load (measured: up to 28 s). The submitter has their entry in their own answer. */
const SERVE_WHILE_READING = FRESH ? 0 : 10_000;
const inflight = new Map<string, Promise<CitySnap[]>>();
function once(key: string, ids: string[] | null, deep = true): Promise<CitySnap[]> {
  let p = inflight.get(key);
  if (!p) { p = build(ids, deep).finally(() => inflight.delete(key)); inflight.set(key, p); }
  return p;
}

/* after a failed read, readers get the kept snapshot at once (marked stale) while one read in the background checks
   whether the database is back: the client retries a failed read for about seven seconds, and nobody should wait that out */
let downAt = 0;
const isDown = () => Date.now() - downAt < 30000;
const quiet = (p: Promise<unknown>) => { p.catch(() => { /* still down; the next reader tries again */ }); };

async function readCity(id: string): Promise<CitySnap | null> {
  const [snap] = await once('city:' + id, [id]);
  downAt = 0;
  if (!snap) return null;
  cache.set(id, { at: Date.now(), snap }); last.set(id, snap); lastAt.set(id, Date.now());
  return snap;
}

/* soon: a page's first draw takes a snapshot up to a minute old at once and reads a new one behind it (the page reads
   again every few seconds anyway; what is hidden is decided at the moment it is given, in publicSnap) */
const SOON_MS = FRESH ? 0 : 60_000;
async function citySnapshot(id: string, soon = false): Promise<CitySnap | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.snap;
  if (soon && hit && Date.now() - hit.at < SOON_MS) { quiet(readCity(id).catch((e) => { downAt = Date.now(); throw e; })); return hit.snap; }
  const old = last.get(id);
  if (old && Date.now() - (lastAt.get(id) || 0) < SERVE_WHILE_READING) { quiet(readCity(id).catch((e) => { downAt = Date.now(); throw e; })); return old; }
  if (old && isDown()) { quiet(readCity(id).catch((e) => { downAt = Date.now(); throw e; })); return { ...old, stale: true }; }
  try {
    return await readCity(id);
  } catch {
    downAt = Date.now();
    return old ? { ...old, stale: true } : null;
  }
}

let dayHit: { at: number; snap: DaySnap } | null = null, dayLast: DaySnap | null = null, dayLastAt = 0;
async function readDay(): Promise<DaySnap> {
  /* the global 1st to 3rd, only once an admin has published them on the desk */
  const [cities, pk, ev] = await Promise.all([once('day', null, false), admin().from('pick').select('place, entries(no, city)').eq('event', EVENT.id).order('place'), admin().from('events').select('picks_shown_at').eq('id', EVENT.id).maybeSingle()]);
  if (pk.error) throw new Error(pk.error.message);
  downAt = 0;
  const shown = !!ev.data?.picks_shown_at;
  const picks = shown ? (pk.data || []).map((r) => { const e = r.entries as unknown as { no: number; city: string }; return { place: r.place as number, city: e.city, no: e.no }; }) : [];
  const first = picks.find((x) => x.place === 1);
  const snap: DaySnap = { at: Date.now(), cities, pick: first ? { city: first.city, no: first.no } : null, picks };
  dayHit = { at: Date.now(), snap }; dayLast = snap; dayLastAt = Date.now();
  return snap;
}
async function daySnapshot(soon = false): Promise<DaySnap | null> {
  if (dayHit && Date.now() - dayHit.at < TTL) return dayHit.snap;
  if (soon && dayHit && Date.now() - dayHit.at < SOON_MS) { quiet(readDay().catch((e) => { downAt = Date.now(); throw e; })); return dayHit.snap; }
  if (dayLast && Date.now() - dayLastAt < SERVE_WHILE_READING) { quiet(readDay().catch((e) => { downAt = Date.now(); throw e; })); return dayLast; }
  if (dayLast && isDown()) { quiet(readDay().catch((e) => { downAt = Date.now(); throw e; })); return { ...dayLast, stale: true }; }
  try {
    return await readDay();
  } catch {
    downAt = Date.now();
    return dayLast ? { ...dayLast, stale: true } : null;
  }
}

/* after a write that changes what the public sees (a submit, a hide, the clock), the next read builds afresh */
export function forget(city?: string) { if (city) cache.delete(city); else cache.clear(); dayHit = null; }

/* ---------------- what the public is given ---------------- */
/* a city's answer for the public at this moment: frozen while its counts are hidden */
export async function publicCity(id: string, ms = Date.now(), soon = false): Promise<CitySnap | null> {
  const s = await citySnapshot(id, soon);
  return s ? publicSnap(s, ms) : null;
}
/* the day's answer for the public: every city frozen where hidden, then without the vote steps */
export async function publicDay(ms = Date.now(), soon = false): Promise<DaySnap | null> {
  const d = await daySnapshot(soon);
  return d ? { ...d, cities: d.cities.map((c) => ({ ...publicSnap(c, ms), steps: [], cast: undefined })) } : null;
}
/* doors passed (within six hours), no Start pressed yet */
export function waiting(c: SnapCity, ms = Date.now()): boolean { return c.buildStart == null && c.planned <= ms && ms - c.planned < 6 * 3600_000; }
/* How long an answer may be kept at the edge: the usual two seconds, unless a city's counts freeze or come back within
   the time a kept answer could still be served (s-maxage plus stale-while-revalidate); then not at all, so no cache
   serves a count past its freeze or a frozen one past the close. */
export function cacheFor(cities: SnapCity[], ms = Date.now()): string {
  const near = cities.some((c) => { const h = hiddenSpan(c); return !!h && [h.from, h.until].some((t) => t > ms - 1000 && t - ms < 35000); });
  if (near) return 'no-store';
  /* a city whose doors have passed and whose host has not pressed Start: the press must reach every page within a second
     or two, so a kept answer is never more than a second old */
  return cities.some((c) => waiting(c, ms)) ? 'public, max-age=0, s-maxage=1, stale-while-revalidate=1' : 'public, max-age=0, s-maxage=2, stale-while-revalidate=30';
}

/* what a real page is given on its first render when the backend is on: the day (without vote steps) and, for a city
   page, that city's own snapshot with them, both as the public may see them. Nulls when the database cannot be read
   and nothing is kept yet. */
export async function pageSnaps(city: string | null): Promise<{ day: DaySnap | null; city: CitySnap | null }> {
  const ms = Date.now();
  const [day, one] = await Promise.all([publicDay(ms, true), city ? publicCity(city, ms, true) : Promise.resolve(null)]);
  return { day, city: one };
}
