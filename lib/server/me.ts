/* me.ts: everything a page needs about the person in this browser, in one answer: who (their own email, their
   public name), their place on a list, their roles, their entry, their votes and, for a scout, their count. */
import { SERVER } from '@/lib/hackday-server';
import { admin } from './supabase';
import { siteUrl } from './env';
import { EVENT_ID, deskRoles, editorKeyFor, maskEmail, passOf, placeElsewhere, rolesOf, type Person, type Role } from './people';
import { dayGate } from './gate';
import { eventById } from './events';
import { latestOf, type SubmissionView } from './submit-job';
import { builderWords, standingOf, waiting, type Review, type Signal } from '@/lib/event/checks';

export type MyEntry = {
  id: string; no: number; handle: string; slug: string; name: string; pitch: string; url: string; repo: string; demo: string; video: string;
  city: string; cityName: string; deadline: string; picture: string | null; pictureFrom: string | null; createdAt: string; updatedAt: string; hidden: boolean;
  /* held: not public yet (a first entry whose checks are still running, or waiting for a host) */
  held: boolean;
  /* a host is checking it (or has): only once the checks put it on the hosts' list, never the score */
  check: EntryCheck | null;
  /* what the page read at the press gave: its icon, the scroll clip, the Supabase products it called */
  favicon: string | null; clip: string | null; products: string[];
};
type EntryCheck = { standing: 'check' | 'cleared' | 'removed'; reasons: string[]; ready: string; have?: string[]; fix?: string; note: string; removedWhy: string };
export type Me = {
  signedIn: true; email: string; name: string | null;
  /* checkedIn: a host checked them in at the door (rule 7c); editorSeen: the last call from their editor ("editor connected");
     listedAs: the address the place is listed under, when it is not the one signed in (a claimed place) */
  pass: { city: string; cityName: string; source: string; checkedIn: boolean; editorSeen: string | null; listedAs: string | null; start: string; offset: number; buildStart?: string; buildEnd?: string } | null;
  roles: Role[];
  /* no place here, but the place under this address is on another account of theirs (claimed there): its city, that
     account's address masked, and whether it may move here (that account has no entry) */
  elsewhere?: { city: string; cityName: string; account: string; canMove: boolean } | null;
  entry: MyEntry | null;
  /* the latest submit while it is being checked, waits for a host, or was just refused (submit-job.ts) */
  submission: SubmissionView | null;
  votes: Record<string, number[]>;
  scouting: Record<string, { budget: number; used: number; per: Record<string, number> }>;
  /* where votes and scouts decide together (Builder Day): the places this person scouts ('*' = every city). They vote
     with the Vote key like anyone; only the account sheet tells them their votes count more */
  scoutsIn?: string[];
  editor: { url: string } | null;
  /* the day pages are open (lib/server/gate.ts): before then the account sheet points nowhere but the preview page */
  open: boolean;
};

export type EntryRow = { id: string; no: number; slug: string; name: string; pitch: string; url: string; repo: string | null; video: string | null; picture: string | null; picture_from: string | null; favicon?: string | null; clip?: string | null; products?: string[] | null;
  city: string; created_at: string; updated_at: string; hidden_at: string | null; held_at: string | null; with_names: string | null; cities: unknown; people: unknown; entry_checks: unknown };
const iso = (v: string | null) => (v ? new Date(v).toISOString() : '');
type Row = Record<string, unknown>;

/* the person's own entry in an event, as a row with the columns asked for */
export async function entryRowOf(person: string, event: string = EVENT_ID, cols = 'id, city'): Promise<Row | null> {
  const { data } = await admin().from('entries').select(cols).eq('owner', person).eq('event', event).maybeSingle();
  return (data as unknown as Row) || null;
}

export async function entryOf(person: string, event: string = EVENT_ID): Promise<MyEntry | null> {
  const e = await entryRowOf(person, event, 'id, no, slug, name, pitch, url, repo, video, picture, picture_from, favicon, clip, products, city, created_at, updated_at, hidden_at, held_at, with_names, cities(name, build_end, planned_start, build_min), people!entries_owner_fkey(name), entry_checks(score, signals, review, review_note, builder_note)') as unknown as EntryRow | null;
  return e ? myEntryFrom(e) : null;
}
/* the same, from a row already read with those columns (the press gets it back with its write) */
export function myEntryFrom(e: EntryRow): MyEntry {
  const c = e.cities as unknown as { name: string; build_end: string | null; planned_start: string; build_min: number };
  const by = e.people as unknown as { name: string | null } | null;
  const deadline = c.build_end || new Date(new Date(c.planned_start).getTime() + c.build_min * 60000).toISOString();
  return {
    id: e.id, no: e.no, handle: e.with_names || by?.name || '', slug: e.slug, name: e.name, pitch: e.pitch, url: e.url, repo: e.repo || '', demo: e.url, video: e.video || '',
    city: e.city, cityName: c.name, deadline: iso(deadline), picture: e.picture, pictureFrom: e.picture_from, createdAt: iso(e.created_at), updatedAt: iso(e.updated_at), hidden: !!e.hidden_at, held: !!e.held_at,
    check: checkFor(e.entry_checks),
    favicon: e.favicon || null, clip: e.clip || null, products: e.products || [],
  };
}

/* what the builder reads about the checks: nothing while clear; the reasons in words while a host has not decided;
   the host's word once they have */
function checkFor(raw: unknown): EntryCheck | null {
  const k = (Array.isArray(raw) ? raw[0] : raw) as { score: number; signals: Signal[]; review: Review; review_note: string | null; builder_note: string | null } | null;
  if (!k) return null;
  const st = standingOf(k.score, k.review);
  if (st === 'clear') return null;
  const words = builderWords((k.signals || []).map((s) => s.id));
  return { standing: waiting(st) ? 'check' : st === 'removed' ? 'removed' : 'cleared', reasons: waiting(st) ? words.reasons : [], ready: words.ready, have: words.have, fix: words.fix, note: k.builder_note || '', removedWhy: st === 'removed' ? k.review_note || '' : '' };
}

export async function meOf(p: Person, req?: Request): Promise<Me> {
  const db = admin();
  const [pass, roles, entry, votes, gate, submission] = await Promise.all([
    passOf(p.id), rolesOf(p.id), entryOf(p.id),
    db.from('votes').select('n, kind, entries(no, city, event)').eq('person', p.id),
    dayGate(), latestOf(p.id, EVENT_ID),
  ]);
  let passOut: Me['pass'] = null, elsewhere: Me['elsewhere'] = null;
  if (!pass) {
    const there = await placeElsewhere(p);
    if (there) {
      const { data: c } = await db.from('cities').select('name').eq('id', there.pass.city).maybeSingle();
      elsewhere = { city: there.pass.city, cityName: (c?.name as string) || there.pass.city, account: maskEmail(there.holder), canMove: !there.built };
    }
  }
  if (pass) {
    const { data: c } = await db.from('cities').select('name, planned_start, offset_min, build_start, build_end').eq('id', pass.city).single();
    passOut = { city: pass.city, cityName: c?.name || pass.city, source: pass.source, checkedIn: !!pass.checked_in_at, editorSeen: pass.editor_seen_at,
      listedAs: pass.list_email && pass.list_email !== p.email ? pass.list_email : null, start: iso(c?.planned_start || null), offset: c?.offset_min ?? 0,
      ...(c?.build_start ? { buildStart: iso(c.build_start), buildEnd: iso(c.build_end || null) } : {}) };
  }
  const mine: Record<string, number[]> = {}, scouted: Record<string, Record<string, number>> = {}, used: Record<string, number> = {};
  let usedAll = 0;
  /* where votes and scouts decide together (Builder Day), a scout votes with the same key as anyone: their votes are
     their own Vote presses, and they get no scout side on the page (owner, 2026-12-07) */
  const evIds = [...new Set([...(votes.data || []).map((v) => (v.entries as unknown as { event: string } | null)?.event), ...roles.map((r) => r.event)].filter((x): x is string => !!x))];
  const together = new Set((await Promise.all(evIds.map((id) => eventById(id)))).filter((e) => e?.f.decide === 'both').map((e) => e!.id));
  (votes.data || []).forEach((v) => {
    const en = v.entries as unknown as { no: number; city: string; event: string } | null; if (!en) return;
    if (v.kind === 'public' || (together.has(en.event) && v.n > 0)) (mine[en.city] = mine[en.city] || []).push(en.no);
    else { const j = (scouted[en.city] = scouted[en.city] || {}); j[en.no] = (j[en.no] || 0) + v.n; used[en.city] = (used[en.city] || 0) + v.n; usedAll += v.n; }
  });
  const scouting: Me['scouting'] = {};
  roles.filter((r) => r.role === 'scout' && !(r.event && together.has(r.event))).forEach((r) => {
    const cities = r.city ? [r.city] : Object.keys(scouted).concat(['*']);
    cities.forEach((c) => {
      const per = Object.fromEntries(Object.entries(scouted[c] || {}).filter(([, n]) => n > 0));
      scouting[c] = { budget: Math.max(scouting[c]?.budget || 0, r.budget), used: r.city ? used[r.city] || 0 : usedAll, per };
    });
  });
  const scoutsIn = [...new Set(roles.filter((r) => r.role === 'scout' && r.event && together.has(r.event)).map((r) => r.city || '*'))];
  /* the editor server's base: the one set, else the site's own (it answers at /api/mcp wherever the backend is on) */
  const mcp = SERVER.url || siteUrl(req) + '/api/mcp';
  return {
    signedIn: true, email: p.email, name: p.name, pass: passOut, roles: deskRoles(roles), elsewhere, entry, submission,
    votes: mine, scouting, scoutsIn,
    editor: pass && mcp ? { url: mcp + '/' + editorKeyFor(pass) } : null,
    open: gate.open,
  };
}
