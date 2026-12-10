/* The deck every city starts with: the default wording, the steps
   of each scene, what the next press does in words, and the host's notes. A host adds, hides and reorders on the desk;
   the event scenes can be hidden, never deleted. At most twelve words on an intro scene. The wording says "your
   editor"; a city may set the tool's name in its deck data (`editor`). Pure. */

import { HAS_FINAL } from '@/lib/day-data';
import { MCP_ON } from '@/lib/hackday-server';
import type { SceneData, SceneKind, SceneRow } from './types';
import { TOUR_SLIDES, chapterOf, stepsOfChapter } from '@/lib/tour/slides';
import { langOf } from './video';

/* the seven needs: what an app needs behind it, and what you would otherwise wire yourself */
export const NEEDS: [string, string][] = [
  ['Write the app', 'your agent'],
  ['Store your data', 'a database server, backups'],
  ['Store files and media', 'a bucket, a CDN, signed links'],
  ['Run backend logic', 'a server, deploys, cold starts'],
  ['Sign users in', 'an auth service, sessions, resets'],
  ['Search by meaning', 'a vector database'],
  ['Send live updates', 'a socket server'],
];
/* what the seven fold into: the project's parts, in the needs' order (the editor stays the editor) */
export const ONE: string[] = ['Postgres', 'Storage', 'Edge Functions', 'Auth', 'Vector', 'Realtime'];

/* the site's own rules (the entry checks hold them), and Supabase */
/* who may submit and who may vote, said the same way on every scene that says it, and never
   the same way as each other */
export const TO_SUBMIT = 'To submit, sign in with Supabase. A host checks you in at the door.';
export const TO_VOTE = 'Anyone can vote: sign in with a Supabase account.';
/* Live: building and voting are one 90-minute block, so one scene carries both */
export const BUILD_NOTES = 'Start the clock here. Counts show at 60: read the top 3 out from then. Pick what the wall shows, or put one project in the spotlight.';
export const RULES = ['Start a new public repository today.', 'Ask your agent to push code regularly, not all at the end.', 'Build anything, as long as it uses Supabase.'];

/* The Supabase tour (owner, 2026-12-04: "not meant to explain what the platform is but what supabase is"): the
   question, one product a press, then the whole project. Each product is shown working on this event's own data (the
   wall reads it live), so the room sees Supabase run the night it is watching. */
export type Supa = { key: 'ask' | 'db' | 'auth' | 'storage' | 'realtime' | 'functions' | 'one'; name: string; line: string };
export const SUPA: Supa[] = [
  { key: 'ask', name: 'What is a backend?', line: 'Everything your app needs behind the screen.' },
  { key: 'db', name: 'Database', line: 'A full Postgres database. Every entry today is a row in it.' },
  { key: 'auth', name: 'Auth', line: 'Sign-in for your app. It is how you vote today.' },
  { key: 'storage', name: 'Storage', line: 'Files, pictures and video. Every project’s picture lives here.' },
  { key: 'realtime', name: 'Realtime', line: 'Every change, on every screen, as it happens. This wall included.' },
  { key: 'functions', name: 'Edge Functions', line: 'Your own code, run on the server. The Builder Day server you submit with is one.' },
  { key: 'one', name: 'One project.', line: 'Everything your app needs.' },
];
export const SUPA_PRODUCTS = SUPA.filter((x) => x.key !== 'ask' && x.key !== 'one');

/* How it works: the 90-minute block on its timeline, one beat a press, then the rules */
export const HOW_STEPS = ['90 mins', 'Anyone can vote', 'Counts show at 60', 'All closes at 90', 'The rules'];

const sc = (city: string, position: number, kind: SceneKind, title: string, notes: string, data: SceneData = {}, hidden = false): SceneRow =>
  ({ id: city + '-' + position, city, position, kind, title, data, notes, hidden });

export const VIDEO_NOTES = 'Paul Copplestone and Ant Wilson, Supabase’s founders, say hello. Two minutes, with sound. It plays on its own when the slide comes up; press Next when it ends.';

/* The default deck (owner, 2026-12-04): the doors, the welcome, the speakers, the platform tour, how the block works,
   the prizes, submitting, questions, then Live and the end. sample: the lab's speaker slide and hosts
   (made-up, marked as samples in the notes); the real deck starts with none and the host adds their own. */
export function defaultDeck(city: string, sample = false): SceneRow[] {
  let n = 0; const p = () => ++n;
  const deck: SceneRow[] = [
    sc(city, p(), 'doors', 'Doors', 'On while people arrive. A host checks each builder in at the door; that unlocks Submit. Someone not on the list is added on the desk first.'),
    sc(city, p(), 'video', 'A message from the founders', VIDEO_NOTES, { lang: langOf(city) }),
    sc(city, p(), 'welcome', 'Welcome', 'Say who you are and who is helping.', sample ? { hosts: ['Ana Costa', 'Femi Adeyemi'] } : {}),
  ];
  if (sample) deck.push(sc(city, p(), 'speaker', 'Speaker: Ana Costa', 'Sample speaker slide. Hosts add their own on the desk.', { name: 'Ana Costa', role: 'Developer advocate, Supabase', line: 'Ship it before lunch.' }));
  deck.push(
    sc(city, p(), 'question', 'What is Supabase?', 'Most of the room may never have coded. Ask, then let it sit.'),
    /* the platform tour's chapters as slides (lib/tour/slides.ts) */
    ...TOUR_SLIDES.map((t) => sc(city, p(), 'chapter', t.title, t.notes, { chapter: t.chapter })),
    sc(city, p(), 'line', 'Prototype to Petabyte', 'Today’s project is the prototype. The same backend goes all the way.'),
    sc(city, p(), 'how', 'How it works', 'One beat a press: build, vote, the counts at 60, the close at 90. Then the rules.'),
    sc(city, p(), 'prizes', 'The prizes', 'First the city prize, then the global 1st, 2nd and 3rd.', {}, !HAS_FINAL),
    sc(city, p(), 'submit', 'How to submit', 'From your agent, then the web. Both need a check-in at the door. Not on the list: a host adds them on the desk; they can vote meanwhile.'),
    sc(city, p(), 'questions', 'Questions?', 'Then go to Live and start the clock.'),
    sc(city, p(), 'building', 'Live', BUILD_NOTES),
    sc(city, p(), 'showcase', 'What was built', 'Off by default. The entries in turn: picture, name, who built it, the pitch.', {}, true),
    sc(city, p(), 'top3', 'The top 3', 'Call the three up; start the talk timer as each demos. The judges pick the winner and tell the host, who sets 1st, 2nd and 3rd on the desk; one press per place reveals them: third, then first, then second.'),
    HAS_FINAL
      ? sc(city, p(), 'final', 'The final', 'Where to watch the final.')
      : sc(city, p(), 'final', 'The winner', 'Names the 1st once voting has closed.'),
  );
  return deck;
}

/* the steps of a scene: step 0 is what the wall shows on arrival; each press moves one on */
export function stepsOf(s: SceneRow): number {
  switch (s.kind) {
    case 'supabase': return SUPA.length;
    case 'how': return HOW_STEPS.length;
    case 'line': return 3;                 /* Prototype alone, the line to Petabyte, the heading */
    case 'prizes': return 2;
    case 'submit': return MCP_ON ? 2 : 1;   /* the editor way, then the web; the web alone while the editor way is off */
    case 'top3': return 6;                 /* closed, the three called up to demo, the hosts decide, then third, second, first */
    case 'tour': return TOUR_STEPS.length;
    case 'chapter': return stepsOfChapter(s.data.chapter);
    default: return 1;
  }
}

/* The site tour: the real city page on the wall, one part a press, in the order a builder meets them (the wall finds
   each part by these selectors, first match; several matches make one part with `n`). A part the page does not show
   yet leaves the whole page in view with its caption. */
export const TOUR_STEPS: { cap: string; sub: string; sel: string; n?: number }[] = [
  { cap: 'Sign in', sub: 'With your Supabase account.', sel: '.pf-acct, .ac-cell' },
  { cap: 'Submit', sub: 'This button works once building starts.', sel: '.pf-reg[data-action]' },
  { cap: 'Vote', sub: 'Vote for any project but your own.', sel: '.oa-vote' },
  { cap: 'Watch it move', sub: 'Vote numbers show at minute 60.', sel: '.oa-chart-panel, .oa-tape-slot, .oa-mix-world' },
];

/* The end of the night (votes pick the three, the hosts set the places): what each step of the top 3 shows, and how
   many places are revealed at a step. Third, then first, then second: the room knows the three, so whichever place
   comes last is the one left over; the winner comes while two still stand, second follows */
export const TOP3_STEPS = ['Three closed places', 'Call up the three to demo', 'Enter the judges’ choice', 'Reveal third', 'Reveal first', 'Reveal second'];
export const TOP3_PRESENT = 1, TOP3_DECIDE = 2, TOP3_REVEAL = 3;
export const REVEAL_ORDER = [3, 1, 2];
export const placesShown = (step: number) => Math.max(0, Math.min(3, step - TOP3_REVEAL + 1));
/* the places on the wall at a step, in the order they came */
export const placesOut = (step: number) => REVEAL_ORDER.slice(0, placesShown(step));
/* a scene of a kind the wall no longer draws is left out wherever it is still stored: the tombola (removed 2026-12-04)
   and voting (folded into Live the same day: building and voting are one block); the old Supabase and rules slides
   (the question, the needs, say, the deadline, the rules), folded into the Supabase tour and How it works */
/* 'supabase' (What Supabase is) and 'tour' (The site): the platform tour's slides say both (owner, 2026-12-09) */
export const GONE = new Set(['tombola', 'voting', 'needs', 'say', 'deadline', 'rules', 'supabase', 'tour']);
/* a tour chapter the tour no longer has (removed from lib/tour/content.ts) is left out the same way */
const goneChapter = (s: SceneRow) => s.kind === 'chapter' && !chapterOf(s.data.chapter);
export const visible = (deck: SceneRow[]) => deck.filter((s) => !s.hidden && !GONE.has(s.kind) && !goneChapter(s)).sort((a, b) => a.position - b.position);
/* the talk's parts, named in the head band, in the deck's order: welcome, the toolkit (what Supabase is, the platform
   tour, Prototype to Petabyte), the day (how it works, the prizes), build (the site, how to submit, the clock). A host's
   own slide (speaker, words, link, product) belongs to the part of the scene before it. */
export const PARTS = ['Welcome', 'The toolkit', 'The day', 'Build', 'Results'] as const;
const PART_OF: Partial<Record<SceneKind, number>> = {
  doors: 0, welcome: 0,
  question: 1, supabase: 1, chapter: 1, line: 1,
  how: 2, prizes: 2, submit: 2, questions: 2,
  tour: 3, building: 3, showcase: 3,
  /* the end of the night says so in the head band, not Build */
  top3: 4, final: 4,
};
/* where a scene sits in the shown deck: its part, and how far through the deck it is (0 to 1) */
export function placeIn(deck: SceneRow[], id: string): { part: number; at: number } {
  const shown = visible(deck), i = Math.max(0, shown.findIndex((s) => s.id === id));
  let part = 0;
  for (let k = i; k >= 0; k--) { const q = PART_OF[shown[k].kind]; if (q !== undefined) { part = q; break; } }
  return { part, at: shown.length > 1 ? i / (shown.length - 1) : 0 };
}
export const editorOf = (s: SceneRow | undefined) => (s?.data.editor ? s.data.editor : 'your agent');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* what the wall shows at a step, in a few words, for the remote's "Next:" line */
function stepWords(s: SceneRow, step: number): string {
  switch (s.kind) {
    case 'supabase': return SUPA[step]?.name ?? '';
    case 'how': return HOW_STEPS[step] ?? '';
    case 'tour': return TOUR_STEPS[step]?.cap ?? '';
    case 'line': return ['Prototype', 'The line to Petabyte', 'Same experience, every stage'][step] ?? '';
    case 'prizes': return step ? 'The global prizes' : 'The city prize';
    case 'submit': return step || !MCP_ON ? 'On the web' : 'From ' + editorOf(s);
    case 'top3': return TOP3_STEPS[step] ?? '';
    default: return s.title;
  }
}

/* the label of the next press, in words ("Next: Store your data") */
export function nextWords(deck: SceneRow[], id: string, step: number, started: boolean): string {
  const v = visible(deck), i = v.findIndex((s) => s.id === id), s = v[i];
  if (!s) return v[0] ? v[0].title : '';
  if (s.kind === 'building' && !started) return 'Start the clock';
  if (step + 1 < stepsOf(s)) return cap(stepWords(s, step + 1));
  const n = v[i + 1];
  return n ? n.title : 'End of the deck';
}
