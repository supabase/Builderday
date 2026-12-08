/* city.ts: one city's page, as a model. world(cfg, votes) is a pure function of the config, one UTC minute and this
   visitor's own votes. The entries, their arrival and their votes come from day-data.ts, the same seeded data the
   home reads, so a city's row on the home and this page always agree: same winner, same counts, same moment.

   Rules: same row as the home; time runs across; projects re-sort, rows glide, numbers never animate; a row never
   moves under the pointer or focus; one winner, one cut line; nothing listed twice; vote where you look, no toast; no
   ranking while building; vote traces are step lines; every vote lands as a tick at the now line; the rest of the
   day is always one click away; the winner's mark is the city's seal. */
import { CITIES, EVENT, all, arriveAt, cityState, countMin, frozenOrder, hiddenAt, showMin, scoutMin, scoutOf, publicMin, sched, seedFor, slug, votesAtMin, type CitySched, type CityState, type Entry, type Sched, type SeedCity, type SeedDay } from './day-data';
import type { Project } from './data';
import { clamp } from './format';

export type CityCfg = {
  seed: number; city: string; mode: string; t: number;
  schedule: string; startHour: number; buildMin: number; voteAfter: number; pickAfter: number;
  ground: string; top: number; row: number; nameSize: number; disp: number; pic: number;
  strip: string; trace: number; cut: string; ledger: string; peek: number; table: number; seal: number;
  you: number; rate: number; reorder: number; speed: number; reduced: number;
  sort: string; q: string; more: number;
  /* the tuning page's own looks, passed through as data attributes */
  title?: string; mini?: string;
  /* the minute on screen; when absent, t places it */
  now?: number;
  [k: string]: unknown;
};
export const DEF: CityCfg = {
  seed: 17, city: 'london', mode: 'tower', t: -1,
  schedule: 'sun', startHour: 9, buildMin: 90, voteAfter: 30, pickAfter: 60,
  ground: 'night', top: 10, row: 56, nameSize: 32, disp: 128, pic: 36,
  strip: 'both', trace: 1.5, cut: 'full', ledger: 'ledger', peek: 1, table: 44, seal: 1,
  you: -1, rate: 1, reorder: 4, speed: 1, reduced: 0,
  sort: 'ranked', q: '', more: 0,
};

/* ---------------- time ---------------- */
function cityIndex(c: { city: string }): number { return CITIES.filter((x) => x.id === c.city)[0].i; }
/* this city's window: an hour before it starts to half an hour after the pick */
type Win = { S: Sched; x: CitySched; w0: number; w1: number };
export function win(c: CityCfg): Win {
  const S = sched(c), x = S.cs[cityIndex(c)];
  return { S, x, w0: x.start - 60, w1: S.pickAt + 30 };
}
/* the minute on screen: the clock's, or (in the lab) the config's t across the window */
function minuteOf(c: CityCfg, Wn: Win): number { return c.now != null ? c.now : Wn.w0 + (c.t < 0 ? 0 : c.t) * (Wn.w1 - Wn.w0); }
function tAt(m: number, Wn: Win): number { return clamp((m - Wn.w0) / (Wn.w1 - Wn.w0), 0, 1); }
type Moment = [id: string, label: string, t: number];
export function moments(c: CityCfg): Moment[] {
  const Wn = win(c), x = Wn.x, S = Wn.S;
  return [
    ['before', 'Before', tAt(x.start - 25, Wn)],
    ['build', 'Building', tAt(x.start + c.buildMin * 0.55, Wn)],
    ['vote', 'Voting', tAt(x.buildEnd + c.voteAfter * 0.38, Wn)],
    ['last', 'Last minutes', tAt(x.end - Math.max(3, Math.round(c.voteAfter * 0.1)), Wn)],
    ['closed', 'Closed', tAt(x.end + Math.min(25, (S.pickAt - x.end) / 2), Wn)],
    ['picked', 'Picked', tAt(S.pickAt + 15, Wn)],
  ];
}

/* ---------------- the world ---------------- */
export type Votes = Readonly<Record<string, 1>>;
/* v: votes now, yours included; mine: yours (one as a visitor, any number as a scout), only while voting is open;
   own: you voted for it, open or closed (the ranking's Your votes); j: how many are scouts' (a
   scout's own included).
   While the city's counts are hidden (W.hidden): v and j are the counts as they stood when hiding began (no later vote, not
   even yours, moves them), rank is the frozen order, and votes and scouts are null; mine still says which are yours.
   Otherwise votes is v and scouts is j. A page prints votes and scouts; v stays for the bars and traces. late: came in
   after hiding began (it sits at the bottom, in the order it came). j and scouts are in counted votes (a scout's vote at
   EVENT.scoutWeight). tie: once voting has closed, in a tie on votes that touches the top EVENT.finalists, 'open' until
   the host has settled it at the desk, then 'settled' (the order is the host's); null otherwise */
export type Row = { r: Entry; p: Project; k: number; a: number; arrive: number; v: number; mine: number; own: boolean; rank: number; j: number; votes: number | null; scouts: number | null; late: boolean; tie: 'open' | 'settled' | null };
export type CityWorld = {
  /* voting has closed and the hosts have not set 1st to 3rd yet: the top 3 show as the top 3, with no places */
  unplaced?: boolean;
  c: CityCfg; S: Sched; x: CitySched; Wn: Win; i: number; city: CitySched['city']; off: number; sd: SeedCity; SD: SeedDay; now: number;
  st: CityState; state: CityState['state']; f: number; votesOn: boolean; voting: boolean;
  rows: Row[]; arrived: Row[]; ranked: Row[]; lead: Row | null; second: Row | undefined; total: number; topV: number; scaleV: number;
  picked: boolean; isPick: boolean; pickCity: typeof CITIES[number]; pickWin: Project; you: Row | null; last: boolean; inDay: boolean; day: CityState[];
  /* hidden: no counts are shown, from the start until showAt (a minute, on the same scale as x.start; null: this city
     never hides); the order is the order entries came in. From showAt the counts are live until the close */
  hidden: boolean; showAt: number | null;
  /* while hidden on a live day: the minute each vote so far landed, for no entry in particular (the vote tape) */
  cast?: number[] | null;
  /* publicAt: the minute voting opens, for everyone; publicOpen: voting is on and that minute has come. scoutAt and
     scoutOpen: the same for scouts. scoutWeight: what one scout's vote counts */
  publicAt: number; publicOpen: boolean; scoutAt: number; scoutOpen: boolean; scoutWeight: number;
};
/* voted: this visitor's own votes, by project id. scouted: a scout's own votes (several may go on one project); they
   move the order like anyone's. Both show while voting is open; once it closes, the day's data is the count both
   pages show */
export function world(c: CityCfg, voted: Votes, scouted?: Readonly<Record<string, number>>): CityWorld {
  const Wn = win(c), S = Wn.S, x = Wn.x, i = cityIndex(c), SD = seedFor(c), sd = SD.cities[i], entries = all(sd), now = minuteOf(c, Wn);
  const st = cityState(x, sd, now), city = x.city, off = city.offset;
  /* voting opens with building: votes show from the first entry; you can vote while building or voting is on */
  const votesOn = st.state !== 'next', voting = st.state === 'build' || st.state === 'vote', f = st.state === 'vote' ? st.f! : st.state === 'done' ? 1 : 0;
  const hidden = hiddenAt(x, now), cm = countMin(x, now);
  const rows: Row[] = entries.map((r) => {
    const late = hidden && arriveAt(r, x) > cm;
    const v = votesOn && !late ? votesAtMin(r, x, cm) : 0, jm = voting && scouted ? scouted[r.p.id] || 0 : 0, mine = (voting && voted[r.p.id] ? 1 : 0) + jm;
    /* your own presses on the count: a visitor's one vote, a scout's votes at their weight */
    const vv = hidden ? v : v + (mine - jm) + jm * EVENT.scoutWeight, jj = hidden ? scoutOf(r, v) : scoutOf(r, v) + jm * EVENT.scoutWeight;
    return { r, p: r.p, k: r.k, a: r.a, arrive: arriveAt(r, x), v: vv, mine, own: !!voted[r.p.id] || !!scouted?.[r.p.id], rank: 0, j: jj, votes: hidden ? null : vv, scouts: hidden ? null : jj, late, tie: null as Row['tie'] };
  });
  const arrived = st.state === 'next' ? [] : st.state === 'build' ? rows.filter((o) => o.a < st.n!) : rows;
  let ranked: Row[];
  if (hidden) { const byId = new Map(rows.map((o) => [o.p.id, o])), inNow = new Set(arrived); ranked = frozenOrder(sd, x, now).map((t) => byId.get(t.p.id)!).filter((o) => inNow.has(o)); }
  else ranked = votesOn ? arrived.slice().sort((a, b) => b.v - a.v || a.k - b.k) : arrived.slice().sort((a, b) => b.a - a.a);
  ranked.forEach((o, j) => { o.rank = j + 1; });
  const lead = votesOn && ranked.length ? ranked[0] : null, second = ranked[1];
  const total = arrived.reduce((a, o) => a + o.v, 0);
  const picked = now >= S.pickAt, pick = SD.pick, pickCity = CITIES[pick], pickSd = SD.cities[pick];
  const ys = c.you >= 0 && c.you < rows.length ? rows.filter((o) => o.k === c.you)[0] : null;
  return {
    c, S, x, Wn, i, city, off, sd, SD, now, st, state: st.state, f, votesOn, voting,
    rows, arrived, ranked, lead, second, total, topV: sd.list[0].votes,
    /* traces share one vertical scale: the leader's count now, so first place's line reaches the top of its row */
    scaleV: Math.max(10, lead ? lead.v : 0),
    picked, isPick: pick === i, pickCity, pickWin: pickSd.list[0].p, you: ys || null,
    last: voting && st.left! <= Math.max(3, Math.round((x.end - x.start) * 0.05)) + 0.01,
    inDay: now >= S.winStart && now <= S.winEnd,
    day: S.cs.map((y, j) => cityState(y, SD.cities[j], now)),
    hidden, showAt: showMin(x),
    publicAt: publicMin(x), publicOpen: voting && now >= publicMin(x), scoutAt: scoutMin(x), scoutOpen: voting && now >= scoutMin(x), scoutWeight: EVENT.scoutWeight,
  };
}

/* this visitor's public votes left in the place, one per project (budget: the event's votes per person; null: no
   limit). Only the entries on show count, so a vote on one hidden since holds no place, as on the server (cast_vote).
   A scout's own votes are apart */
export function votesLeft(W: CityWorld, voted: Votes, budget: number | null): number | null {
  if (budget == null) return null;
  return Math.max(0, budget - W.rows.filter((o) => voted[String(o.p.id)]).length);
}
export const noVotesLeft = (budget: number, city: string) => 'You have used your ' + budget + ' votes in ' + city + '. Take one back to vote for this project.';

export function slugOf(p: Project): string { return p.slug || slug(p.name); }

export function projectPath(city: string, slug: string): string { return '/city/' + city + '/p/' + slug; }

/* when the counts show, said relative to now ("in 42 min", "in 1 h 5 min"): the same in every time zone, where a clock
   time would be the city's and could be read as the visitor's own */
export function countsIn(showAt: number, now: number): string {
  const m = Math.ceil(showAt - now);
  if (m <= 0) return 'Counts show any moment';
  if (m < 60) return 'Counts show in ' + m + ' min';
  const h = Math.floor(m / 60), r = m % 60;
  return 'Counts show in ' + h + ' h' + (r ? ' ' + r + ' min' : '');
}
