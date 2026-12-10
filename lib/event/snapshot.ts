/* snapshot.ts: what the public pages read about a city, as one JSON answer. The shape is shared by the
   server that builds it and the pages that read it. No email, no owner id, no flag: only what a visitor may see. Times are milliseconds since 1970 (UTC). Pure. */
import { tieOrder } from './format';

export type SnapCity = {
  id: string; name: string; offset: number; venue: string | null; luma: string | null; editor: string | null;
  planned: number; buildMin: number; voteAfter: number;
  /* the live times, set when the host starts the clock; null before */
  buildStart: number | null; buildEnd: number | null; voteEnd: number | null;
  submissionsPaused: boolean; votingPaused: boolean;
  /* the counts are hidden from the start of building until this many minutes in, then shown live; null: never hidden */
  showAt: number | null;
  /* minutes after the start of building when voting opens, for everyone; null: from the start */
  publicAt: number | null;
  /* minutes after the start when scouts may vote; null: with everyone */
  scoutAt: number | null;
  /* what one scout's vote counts; votes and scout below, and the steps, are already counted at it */
  scoutWeight: number;
  /* each person's votes in the place, one per project (vote_budget); null: no limit */
  voteBudget: number | null;
  /* votes and scouts decide together (Builder Day): the public sees one count per project, never the scouts' share
     (owner, Dec 3 call: "just one number on the leaderboard"). publicSnap takes the share out; the desk keeps it */
  oneCount?: boolean;
};
export type SnapEntry = {
  no: number; slug: string; name: string; pitch: string; url: string; repo: string | null; video: string | null;
  picture: string | null; by: string | null; via: 'editor' | 'web'; created: number;
  votes: number; scout: number; reached: number;
  /* the host's order inside a tie once voting has closed (1 first); null: not placed */
  tie: number | null;
  /* the host's 1st to 3rd among the top 3 once voting has closed; null: not set (vote order stands) */
  fin?: number | null;
  /* read from the demo page after submitting: its icon, a clip of it scrolled top to bottom, the Supabase products it
     called; null or empty until the capture is in */
  favicon?: string | null; clip?: string | null; clipMs?: number | null; products?: string[];
  /* reactions by kind; empty while the city's counts are hidden */
  reacts?: Partial<Record<string, number>>;
};
/* every vote that counts, oldest first: [entry no, ms, n, 1 when a scout's] (n is 1 for a public vote; a scout's press, at the scout weight,
   may be several, or negative when taken back) */
export type SnapStep = [no: number, at: number, n: number, scout: 0 | 1];
/* hidden: set while the city's counts are hidden (public answers only): from the start of building (`from`) no count
   leaves the server, so every entry's votes and scout are 0 and the order is the order entries came in; until: when
   the counts are shown */
/* cast: while hidden, when each vote so far landed (ms), for no entry in particular: the tape shows votes coming in
   without a count for any entry */
/* placesShut: the hosts have set 1st to 3rd but the stage has not revealed all three yet; the pages keep the vote order
   till then (the wall reads the places, it reveals them) */
export type CitySnap = { at: number; stale?: boolean; city: SnapCity; entries: SnapEntry[]; steps: SnapStep[]; hidden?: { from: number; until: number } | null; cast?: number[]; placesShut?: boolean };
/* the pick, once a super admin has entered the Supabase team's choice */
/* picks: the global 1st to 3rd once published (pick is the 1st, which the home has always drawn) */
export type DaySnap = { at: number; stale?: boolean; cities: CitySnap[]; pick: { city: string; no: number } | null; picks?: { place: number; city: string; no: number }[] };

/* the ranking rule: the host's 1st to 3rd once set (votes pick the three, the hosts their order), then most votes, then
   the host's order in a tie, then who reached that count first, then who arrived first */
export function rankOrder(a: SnapEntry, b: SnapEntry): number { return tieOrder(a.fin, b.fin) || b.votes - a.votes || tieOrder(a.tie, b.tie) || a.reached - b.reached || a.created - b.created; }

/* the phase at a moment, from the live times (planned times before the clock starts are never a phase) */
export function phaseAt(c: SnapCity, ms: number): 'next' | 'build' | 'vote' | 'done' {
  if (c.buildStart == null || ms < c.buildStart) return 'next';
  if (ms < (c.buildEnd ?? Infinity)) return 'build';
  if (ms < (c.voteEnd ?? Infinity)) return 'vote';
  return 'done';
}

/* the stretch a city's counts are hidden, in ms: from the start of building until showAt minutes in (or the close, if
   that is sooner); null when it never hides or the clock has not started */
export function hiddenSpan(c: SnapCity): { from: number; until: number } | null {
  if (c.showAt == null || c.buildStart == null) return null;
  const from = c.buildStart, until = Math.min(c.buildStart + c.showAt * 60000, c.voteEnd ?? Infinity);
  return from < until ? { from, until } : null;
}
function hiddenNow(c: SnapCity, ms: number): boolean { const h = hiddenSpan(c); return !!h && ms >= h.from && ms < h.until; }

/* one count per project: no scout share on an entry, no scout mark on a vote step (each step keeps its points) */
function oneCount(s: CitySnap): CitySnap {
  if (!s.entries.some((e) => e.scout) && !s.steps.some((x) => x[3])) return s;
  return { ...s, entries: s.entries.map((e) => (e.scout ? { ...e, scout: 0 } : e)), steps: s.steps.map((x) => (x[3] ? [x[0], x[1], x[2], 0] as SnapStep : x)) };
}

/* What the public may see of a city at a moment. While its counts are hidden: the steps cut at the start of the
   stretch (none), so every count is 0 and each entry's tie-break time is its arrival: the order is the order they
   came. Outside the stretch, the snapshot as it is. Idempotent: an answer already marked hidden is kept.
   The steps must be the full list (the server's own read); a snapshot without them is frozen with nothing counted. */
export function publicSnap(s0: CitySnap, ms: number): CitySnap {
  const s = s0.city.oneCount ? oneCount(s0) : s0;
  if (s.hidden || !hiddenNow(s.city, ms)) return s;
  const span = hiddenSpan(s.city)!, from = span.from;
  const steps = s.steps.filter((x) => x[1] < from);
  const at = new Map<number, { v: number; j: number; reached: number }>();
  steps.forEach(([no, t, n, scout]) => { const x = at.get(no) || { v: 0, j: 0, reached: 0 }; x.v += n; if (scout) x.j += n; if (n > 0) x.reached = t; at.set(no, x); });
  const entries = s.entries.map((e) => {
    const x = at.get(e.no);
    return { ...e, votes: x ? x.v : 0, scout: x ? x.j : 0, reached: x && x.reached ? x.reached : e.created, reacts: {} };
  });
  const cast = s.steps.filter((x) => x[1] >= from && x[1] <= ms && x[2] > 0 && !x[3]).map((x) => x[1]);
  return { ...s, entries, steps, hidden: span, cast };
}
