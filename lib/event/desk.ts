import type { Partner } from '@/lib/stage/types';
/* desk.ts: the desk's shapes, shared by the server that fills them and the screens that draw them (and the lab's
   sample data). Pure. */
import type { Format } from './format';
import type { CommitMark, Push, Review, Signal, Standing } from './checks';

/* a place (a city of an event). prize: its own, when it differs from the event's */
export type DeskCity = {
  id: string; event: string; name: string; offset: number; zone: string; venue: string; luma: string; lumaEvent: string; editor: string; prize: string;
  /* the partners on the stage's foot band ("Hosted by supabase × …"), in order, each logo in its own colours; none:
     Supabase alone */
  partners: Partner[];
  planned: number; buildMin: number; voteAfter: number; buildStart: number | null; buildEnd: number | null; voteEnd: number | null;
  submissionsPaused: boolean; votingPaused: boolean;
};
/* inRoom: when a host checked them in at the door; only then may they submit (rule 7c) */
/* listedAs: the address the place is listed under, when another account holds it (claimed with a code); editor: the
   last call from their editor ("editor connected") */
export type DeskGuest = { person: string; email: string; name: string; source: 'luma' | 'host'; signedIn: boolean; inRoom: number | null; inRoomHow: 'room' | 'host' | null; entry: boolean; listedAs?: string | null; editor?: number | null };
export type DeskDeleted = { id: string; no: number | null; name: string; by: string; votes: number; at: number };
export type DeskEntry = {
  no: number; slug: string; name: string; pitch: string; url: string; repo: string; picture: string | null; pictureFrom: string | null; via: string;
  by: string; byEmail: string; flags: string[]; hidden: boolean;
  /* held: not public yet (waiting on its first check, or on a host); finalRank: the host's 1st to 3rd once voting has closed */
  held: boolean; fin: number | null; created: number; votes: number; scout: number;
  /* the scouts' scores: their sum over every scout and criterion, and how many scouts scored */
  scoreSum: number; scoreN: number; reached: number; city: string;
  /* the host's order inside a tie at the top, once voting has closed (1 first); null or absent: not placed */
  tie?: number | null;
  /* what the outside world says about it (lib/server/checks.ts), and its votes without the flagged ones */
  check?: DeskCheck | null; votesClean?: number;
  /* the page's scroll clip, its icon and the Supabase products it called (the capture) */
  clip?: string | null; favicon?: string | null; products?: string[];
  /* pending: the latest submit while it is checked or waits for a host (an edit of a shown entry keeps the shown
     version until then) */
  pending?: DeskPending | null;
};
export type DeskPending = { id: string; state: 'checking' | 'held'; note: string | null; name: string | null; url: string | null };
/* an entry's checks, for the hosts: the score, the reasons, GitHub's pushes and the commit dates, what to do in the
   room, the builder's word, and the host's decision */
export type DeskCheck = {
  score: number; standing: Standing; signals: Signal[]; notes: Signal[]; pushes: Push[]; commits: CommitMark[]; checkedAt: number | null; swept: boolean;
  review: Review; reviewNote: string; reviewBy: string; reviewAt: number | null; builderNote: string; steps: string[];
};
export type DeskScene = { id: string; position: number; kind: string; title: string; data: Record<string, unknown>; notes: string; hidden: boolean; event: boolean };
export type RoleKind = 'super' | 'admin' | 'host' | 'scout';
export type DeskPerson = { role: string; kind: RoleKind; event: string | null; city: string | null; budget: number; person: string; email: string; name: string; signedIn: boolean; used: number; scored: number;
  /* why the last email telling them their role did not arrive, when it did not */
  mailFailed?: string };
/* an event, as the desk lists it. phase: before its first place starts, while any place runs, or after all closed */
export type DeskEvent = {
  id: string; name: string; short: string; day: string; archived: boolean; f: Format;
  places: number; listed: number; entries: number; phase: 'next' | 'live' | 'done'; first: number | null;
  /* what this person is in it, in words ("Super admin", "Host, London") */
  mine: string;
};
/* one place on the event's overview; entries, votes and leader come only with the standings (null and undefined until then) */
type DeskPlace = { id: string; listed: number; inRoom: number; entries: number | null; votes: number | null; leader?: string | null; editors: number };
/* a finalist: the top N of a place, by the event's format */
type DeskFinalist = { no: number; name: string; city: string; by: string; value: number; place: number; picture: string | null; url: string; repo: string; clip: string | null; products: string[] };
export type DeskOutbox = { id: string; to: string; template: string; city: string | null; status: string; error: string; at: number; link: string; code: string };
export type DeskLog = { id: number; what: string; city: string | null; target: string; at: number; who: string };
export type DeskScout = { id: string; email: string; name: string | null; signedIn: boolean; budget: number };
/* a host of the place: `wide` for a host of the whole event (an admin adds and removes those), `me` for the one looking */
export type DeskHost = { id: string; email: string; name: string | null; signedIn: boolean; wide: boolean; me: boolean };
export type DeskState = {
  me: { email: string; name: string | null; super: boolean; roles: { role: RoleKind; event: string | null; city: string | null; budget: number }[] };
  /* the events this person sees, the one open (null: the list of events) and the place open in it (null: the event) */
  events: DeskEvent[]; event: string | null;
  city: string | null; cities: DeskCity[]; can: { host: boolean; scout: boolean; super: boolean; admin: boolean; test?: boolean };
  /* the event's places at a glance (the event's Overview) and its finalists (Final) */
  overview: DeskPlace[]; finalists: DeskFinalist[];
  /* a scout's own scouting in this place: a budget (used, and per project) or their scores per project and criterion */
  scouting: { budget: number; used: number; per: Record<string, number> } | { scores: Record<string, Record<string, number>> } | null;
  /* the super admins, for a super admin */
  supers: DeskPerson[];
  /* editors: places whose editor has called the server */
  counts: { listed: number; signedIn: number; inRoom: number; entries: number; votes: number; scout?: number; editors?: number } | null;
  guests: DeskGuest[]; entries: DeskEntry[]; scenes: DeskScene[];
  /* entries their builders deleted, kept so a host can restore one (a host's place, newest first) */
  deleted?: DeskDeleted[];
  /* a host's place: its scouts, named by its hosts (2026-12-07) */
  scouts: DeskScout[];
  /* a host's place: its hosts, who add and remove each other (2026-12-09) */
  hosts: DeskHost[];
  /* the slide the stage shows now (a host's place) */
  onStage?: string | null;
  people: DeskPerson[]; outbox: DeskOutbox[]; log: DeskLog[];
  /* the Supabase team's global 1st to 3rd, and when they went on the site (null: not yet) */
  picks: DeskPick[]; picksShown: number | null;
  mail: 'resend' | 'outbox'; devCodes: boolean;
  /* true when the server holds a Luma key: the Guests screen offers Sync from Luma for a city with its event set */
  luma: boolean;
  /* when the day pages open (a super admin's switch): the time, the desk's override and where that leaves the gate */
  gate?: { open: boolean; opensAt: number; override: 'auto' | 'open' | 'closed'; why: 'time' | 'desk' } | null;
  /* true when the server holds Luma's webhook secret */
  hook?: boolean;
  /* the heavy parts this read carries (lib/server/desk.ts slicesFor); the screen keeps the last of the others */
  has: ('votes' | 'log' | 'standings')[];
};
type DeskPick = { place: number; no: number; name: string; city: string; at: number };

export type ImportPreview = { fresh: number; already: number; elsewhere: number; bad: number; badList: string[]; skipped: number; repeats: number };

/* the flags, in words for the desk */
export const FLAG_WORDS: Record<string, string> = {
  'one-address': 'Many new voters from one address in a minute',
  'new-accounts': 'Votes from supabase.com accounts made that day',
  'single-votes': 'Most voters voted for this project only',
  'throwaway': 'Votes from throwaway email domains',
  'plus-copies': 'Votes from +tag copies of one address',
  'fork': 'A fork of an older repository',
  'push': 'One push carries most of the code',
  'dates': 'Commit dates from before the start',
  'demo': 'The live link did not answer',
  'supabase': 'No sign of Supabase in the repository',
  'no-repo': 'No repository given',
  'key': 'The builder’s editor line was in the repository (replaced; they were told)',
};

/* the host's one next thing, in order through the day */
export type Next = { key: string; label: string; hint: string };
/* the words follow the event: votes or scouting after building, and how many are called up at the end (the counts
   show from minute 60, so the top 3 are known at the close: the stage calls them up, it does not uncover them) */
/* show and scout: minutes after the start when the counts show and the scouts come in (null: from the start) */
export type DayWords = { vote: 'Voting' | 'Scouting'; top: string; final: boolean; show?: number | null; scout?: number | null };
const BD_WORDS: DayWords = { vote: 'Voting', top: 'the top 3', final: true, show: 60, scout: 60 };
export function nextThing(c: DeskCity, now: number, w: DayWords = BD_WORDS): Next {
  if (c.buildStart == null) {
    if (now < c.planned - 90 * 60000) return { key: 'door', label: 'Open the door', hint: 'Check people in on Check-in as they arrive. Only people you check in can submit.' };
    return { key: 'start', label: 'Start building', hint: 'Press it when the intro ends. Submit then appears on every phone in the room at once. This cannot be undone.' };
  }
  if (now < (c.buildEnd ?? 0)) return { key: 'add5', label: 'Add 5 minutes', hint: 'Only if the room needs it: the minutes cannot be taken back.' };
  if (now < (c.voteEnd ?? 0)) return { key: 'rank', label: w.vote === 'Voting' ? 'Show the ranking' : 'Show what was built', hint: 'Building is closed. ' + w.vote + ' closes ' + clockText(c.voteEnd!, c.offset) + '.' };
  return { key: 'top3', label: 'Call up ' + w.top, hint: w.vote + ' is closed. Call up ' + w.top + ' to demo, then set 1st, 2nd and 3rd on Entries; the stage reveals them third to first' + (w.final ? ', then hands over to the final.' : '.') };
}
export function clockText(ms: number, offset: number): string {
  const d = new Date(ms + offset * 60000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

/* what every desk action answers */
export type DeskResult = { ok: boolean; error?: string; [k: string]: unknown };
export type DeskAct = (action: string, p?: Record<string, unknown>) => Promise<DeskResult>;

/* where a city is in its day, in words, for the top of Today */
export function phaseLine(c: DeskCity, now: number, w: DayWords = BD_WORDS): { word: string; line: string } {
  if (c.buildStart == null) return { word: 'Before the start', line: 'Building is planned for ' + clockText(c.planned, c.offset) + ', for ' + c.buildMin + ' minutes.' };
  if (now < (c.buildEnd ?? 0)) {
    /* one block: building and voting close together; the counts and the scouts come in on their minute */
    const end = c.voteEnd != null && c.voteEnd > c.buildEnd! ? 'Building ends ' + clockText(c.buildEnd!, c.offset) + '. ' + w.vote + ' closes ' + clockText(c.voteEnd, c.offset) + '.' : 'Building and ' + w.vote.toLowerCase() + ' close at ' + clockText(c.buildEnd!, c.offset) + '.';
    const at = (m: number | null | undefined) => (m ? c.buildStart! + m * 60000 : null), show = at(w.show), scout = at(w.scout);
    const more = show && now < show ? (scout === show ? ' Counts show and scouts vote from ' + clockText(show, c.offset) + '.' : ' Counts show from ' + clockText(show, c.offset) + '.') : scout && now < scout ? ' Scouts vote from ' + clockText(scout, c.offset) + '.' : '';
    return { word: 'Building', line: end + more };
  }
  if (now < (c.voteEnd ?? 0)) return { word: w.vote, line: 'Building is closed. ' + w.vote + ' closes ' + clockText(c.voteEnd!, c.offset) + '.' };
  return { word: 'Closed', line: w.vote + ' closed at ' + clockText(c.voteEnd!, c.offset) + '.' };
}
