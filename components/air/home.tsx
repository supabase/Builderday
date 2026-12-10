'use client';
import { Fragment, createContext, useContext, useMemo, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import type { WheelCfg } from '@/components/wheel/config';
import type { DayClock } from '@/components/board/clock';
import { useSecond } from '@/components/board/clock';
import { useHashLand } from '@/components/shared/hash-land';
import type { Day } from '@/components/board/day-model';
import type { HomeCity, HomeWorld } from '@/lib/home';
import { EPOCH, EVENT, PICKERS, HAS_FINAL, citiesLine } from '@/lib/day-data';
import { slugOf } from '@/lib/city';
import { CODE, PLACE } from '@/lib/places';
import { hhmm, inMin, ord, plural, pluralN } from '@/lib/format';
import { at, projectVia } from '@/lib/routes';
import { Picture } from '@/components/pictures/picture';
import { DayHow, DayPrizes } from './fold-parts';
import { Ending, type EndCity } from '@/components/day/ending';
import { clampEnd, type EndCfg } from '@/components/day/ending-config';
import { lastLine } from '@/components/day/footer';
import { useFormsState, useMe } from '@/components/forms/store';
import endSaved from '@/saved/ending.config.json';
import { AirShell } from './shell';
import { DayQuestions } from './questions';
import { Chip, FAMILY } from '@/components/kit/kit';
import { finalCount } from '@/components/home/final-parts';
import { SpinGlobe, type SpinCfg, type SpinCity } from './spin-globe';
import { LiveMap, type LiveCity } from './live-map';
import { StateCell, Wire } from './parts';
import { MARK, MARK_WORD, markOf, type AirParts, type MarkState } from './devices';
import { forcedHidden, modelHidden } from './hidden';
import type { Item } from '@/components/board/announce';

/* The home on the day, on the preview's machine (day-revamp plan, "The home on the day").
   First screen (`flat`): the preview's header; the words; the world opened flat and live (marks as states, the start
   line, the night); one Now cell under it for the city under the brackets. Under the fold: Now (the cities live now),
   Cities (the board, east to west), The final (the printout), How it works, Prizes, the ending (with its map). With `order: live` the final moves up once every city has closed, and first after the pick. */

export type AirHomeCfg = {
  first: 'flat' | 'wheel' | 'board' | 'unroll'; order: 'live' | 'fixed'; marks: 'state' | 'plain'; startLine: 'on' | 'off';
  final: 'print' | 'thirty' | 'diagram'; how: 'real' | 'sample'; wire: 'typed' | 'flip' | 'off'; night: 'on' | 'off';
  /* the final before it is full: every seat drawn (seats), the next city to close up front (next), or one line (line) */
  finWait?: 'seats' | 'next' | 'line';
};
export const AIR_HOME_DEF: AirHomeCfg = { first: 'flat', order: 'live', marks: 'state', startLine: 'on', final: 'print', how: 'real', wire: 'typed', night: 'on', finWait: 'seats' };
export const AIR_HOME_CHOICES: Record<keyof AirHomeCfg, string[]> = {
  first: ['flat', 'wheel', 'board', 'unroll'], order: ['live', 'fixed'], marks: ['state', 'plain'], startLine: ['on', 'off'], final: ['print', 'thirty', 'diagram'], how: ['real', 'sample'], wire: ['typed', 'flip', 'off'], night: ['on', 'off'], finWait: ['seats', 'next', 'line'],
};

const WIRE_EMPTY = 'Nothing yet. The first city opens the wire.';
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen'];
const words = (n: number) => WORDS[n] ?? String(n);
const never = () => () => {};
const useOffset = () => useSyncExternalStore(never, () => -new Date().getTimezoneOffset(), () => null);
const leadOf = (x: HomeCity) => (x.state === 'done' ? (x.top[0] ? { p: x.top[0].p, v: x.top[0].v } : null) : x.lead ?? null);
const entriesOf = (x: HomeCity) => (x.state === 'next' ? 0 : x.state === 'build' ? x.n ?? 0 : x.entries);
const leftOf = (x: HomeCity, now: number) => Math.max(0, Math.ceil((x.state === 'build' ? x.buildEnd : x.end) - now));
const mmss = (min: number) => { const s = Math.max(0, Math.round(min * 60)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

/* the time left as a running clock: the board's minute alone would print mm:00 for a whole minute. The seconds are for
   the eye; a reader hears whole minutes, so a live region around it does not speak every second. */
const Tick = createContext<{ clock: DayClock; first: number } | null>(null);
function Left({ x, now }: { x: HomeCity; now: number }) {
  const t = useContext(Tick);
  return t ? <LeftRun x={x} t={t} /> : <>{mmss(leftOf(x, now))}</>;
}
function LeftRun({ x, t }: { x: HomeCity; t: { clock: DayClock; first: number } }) {
  const sec = useSecond(t.clock, t.first), left = Math.max(0, (x.state === 'build' ? x.buildEnd : x.end) * 60 - sec);
  return <><span aria-hidden="true">{mmss(left / 60)}</span><span className="oa-sr">{Math.ceil(left / 60)} min</span></>;
}

/* who is live, in one sentence: "Rosario is building now.", "Rosario and Santiago are building now.",
   "Lima is building and Quito is in its last votes." */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
function liveSentence(live: HomeCity[]) {
  const b = live.filter((x) => x.state === 'build').map((x) => x.name), v = live.filter((x) => x.state === 'vote').map((x) => x.name);
  const bs = b.length ? `${andList(b)} ${b.length > 1 ? 'are' : 'is'} building` : '', vs = v.length ? `${andList(v)} ${v.length > 1 ? 'are in their' : 'is in its'} last votes` : '';
  return (bs && vs ? `${bs}, and ${vs}` : bs || vs) + (bs && !vs ? ' now.' : '.');
}

/* each city's state, as the marks and the cells read it; hidden: the model's flag, or the lab's forced rule */
function cityView(x: HomeCity, now: number, forceHidden: boolean | null) {
  const hidden = forceHidden === true ? forcedHidden(x, now) : forceHidden === false ? false : modelHidden(x).hidden;
  const s: MarkState = markOf(x.state, x.entries, hidden);
  return { s, hidden, word: s === 'hidden' ? (x.state === 'vote' ? 'Last votes' : 'Building') : MARK_WORD[s] };
}

/* the mix with the departures board: the board's own opening and its table, drawn by the board's parts and handed in */
export type BoardMix = {
  hero: ReactNode; table: ReactNode; focus: string;
  /* globe: the text globe on the right facing the opening's city; side, band: the day's map beside or under it;
     flat: Opened flat's first screen */
  mode: 'globe' | 'side' | 'band' | 'flat';
  /* Cities: Opened flat's list with the board's state chips, or the departures board's own table */
  list: 'flat' | 'board';
  /* the globe in the opening: how it turns */
  spin: SpinCfg;
  /* the wheel on air (on-air.tsx) in place of the opening and its globe, and the city it shows (the header acts on it) */
  air?: ReactNode; shown?: number | null;
};

/* a plain press on a project in the lists opens it over the home (the hero's sheet); a press with a modifier, or the
   middle button, still follows the link to its page */
export type OpenProject = (city: string, no: number) => void;
const pressOpen = (open: OpenProject | undefined, city: string, no: number) => (e: MouseEvent<HTMLAnchorElement>) => {
  if (!open || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); open(city, no);
};
export function AirHome({ W, day, clock, first, bm, href, cfg, air, wheel, live, forceHidden, wire, board, children, open }: {
  W: HomeWorld; day: Day; clock: DayClock; first: number; bm: number; href: (id: string) => string; cfg: AirHomeCfg; air: AirParts; wheel: WheelCfg;
  /* the clock runs (the wire types only then) */
  live: boolean; forceHidden: boolean | null; wire: Item[];
  /* the departures board mixed in: its opening beside or over the map, its table as Cities */
  board?: BoardMix | null;
  /* the lab's own over the page */
  children?: ReactNode;
  open?: OpenProject;
}) {
  const tick = useMemo(() => ({ clock, first }), [clock, first]);
  useHashLand();
  /* subscribed to the forms' store, so the visitor's city follows the sign-in once /api/me answers */
  useFormsState();
  const off = useOffset(), me = useMe();
  const views = useMemo(() => W.cs.map((x) => cityView(x, W.now, forceHidden)), [W, forceHidden]);
  /* D9: the visitor's city: their place, else the live city nearest their time, else the next to open */
  const you = useMemo(() => {
    const mine = me?.pass ? W.cs.findIndex((x) => x.id === me.pass!.city) : -1;
    if (mine >= 0) return mine;
    const pool = W.live.length ? W.live : W.cs.filter((x) => x.state === 'next').sort((a, b) => a.start - b.start).slice(0, 1);
    if (!pool.length) return W.picked ? W.final.city.i : W.cs.length - 1;
    let best = pool[0];
    if (off !== null) pool.forEach((x) => { if (Math.abs(x.city.offset - off) < Math.abs(best.city.offset - off)) best = x; });
    return best.i;
  }, [W, off, me]);
  const focusI = board && board.mode !== 'flat' ? W.cs.findIndex((x) => x.id === board.focus) : -1;
  const [pointed, setPointed] = useState<number | null>(null), aim = pointed ?? (focusI >= 0 ? focusI : you), ax = W.cs[aim], av = views[aim];

  const cities: LiveCity[] = useMemo(() => W.cs.map((x, i) => {
    const v = views[i], [lat, lon] = PLACE[x.id];
    const state = cfg.marks === 'state' ? v.s : 'next';
    const ink = v.s === 'build' || v.s === 'vote' || v.s === 'hidden' ? 1 : v.s === 'final' ? 0.85 : air.markDim;
    return { id: x.id, name: x.name, code: CODE[x.id], lat, lon, href: href(x.id), mark: MARK[state], ink, said: v.word };
  }), [W, views, cfg.marks, air.markDim, href]);

  /* the globe's cities, each with one line on what it is doing now, and the tour: the live cities (the opening's first),
     then the next to open, then the closed, each by start */
  const spinCities: SpinCity[] = useMemo(() => W.cs.map((x, i) => {
    const v = views[i], lead = leadOf(x), [lat, lon] = PLACE[x.id];
    const said = x.state === 'next' ? (x.held ? 'building starts soon' : `opens ${inMin(x.start - W.now)}`)
      : x.state === 'build' ? `${v.word.toLowerCase()} · ${mmss(leftOf(x, W.now))} left${lead ? ' · ' + lead.p.name + ' leads' : ''}`
      : x.state === 'vote' ? `last votes · ${mmss(leftOf(x, W.now))} left${lead && !v.hidden ? ' · ' + lead.p.name + ' leads' : ''}`
      : x.top.length ? (x.unplaced ? 'top 3 in · the judges are choosing' : `finalists in · 1st ${x.top[0].p.name}`) : 'closed, no entries';
    return { lat, lon, code: CODE[x.id], name: x.name, href: href(x.id), mark: MARK[v.s], said };
  }), [W, views, href]);
  const tourKey = useMemo(() => {
    const rank = (x: HomeCity) => (x.state === 'build' || x.state === 'vote' ? 0 : x.state === 'next' ? 1 : 2);
    const xs = [...W.cs].sort((a, b) => rank(a) - rank(b) || a.start - b.start).map((x) => x.i);
    const f = board ? W.cs.findIndex((x) => x.id === board.focus) : -1;
    return (f >= 0 ? [f, ...xs.filter((i) => i !== f)] : xs).join(',');
  }, [W, board]);
  const tourOrder = useMemo(() => tourKey.split(',').map(Number), [tourKey]);

  /* the action: what the visitor can do now, for the city under the brackets */
  const actionFor = (x: HomeCity) => {
    const mine = me?.pass?.city === x.id;
    /* before the public may vote, only the city's own builders get Vote; everyone else watches */
    if ((x.state === 'build' || x.state === 'vote') && !mine && x.publicAt != null && W.now < x.publicAt) return { words: 'Watch ' + x.name, short: 'Watch ' + CODE[x.id], href: href(x.id) };
    /* a builder in their own city, before they have a project: Submit, on its page with the form open */
    if (x.state === 'build' && mine && !me?.entry) return { words: 'Submit in ' + x.name, short: 'Submit ' + CODE[x.id], href: href(x.id) + '#submit' };
    if (x.state === 'build' || x.state === 'vote') return { words: 'Vote in ' + x.name, short: 'Vote ' + CODE[x.id], href: href(x.id) };
    if (x.state === 'next') return mine ? { words: 'Your place in ' + x.name, short: 'You · ' + CODE[x.id], href: href(x.id) } : { words: 'Watch ' + x.name, short: 'Watch ' + CODE[x.id], href: href(x.id) };
    return { words: 'See ' + x.name + '’s finalists', short: 'Final ' + CODE[x.id], href: href(x.id) };
  };
  /* with the wheel on air, the header acts on the city its ticket shows, so the page never offers two cities at once */
  const acts = board?.air && board.shown != null && W.cs[board.shown] ? board.shown : you;
  const action = W.allDone ? { words: W.picked ? 'See the pick' : 'Watch the final', short: 'Final', href: '#final' } : actionFor(W.cs[acts]);

  /* the lede: one sentence true now */
  const live0 = W.live[0], nextUp = W.cs.filter((x) => x.state === 'next').sort((a, b) => a.start - b.start)[0];
  const now1 = W.picked ? (podiumLine(W) || `${PICKERS} picked ${W.final.p.name}, from ${W.final.city.name}.`)
    : W.allDone ? 'Every city has closed. The final is next.'
    : live0 ? liveSentence(W.live)
    : nextUp ? (nextUp.held ? `${nextUp.name}’s doors are open; building starts soon.` : `${nextUp.name} opens first, ${inMin(nextUp.start - W.now)}.`) : '';

  const finalUp = cfg.order === 'live' && (W.picked || W.allDone);
  const order: string[] = cfg.order === 'live' && W.picked ? ['final', 'cities', 'how', 'prizes', 'questions'] : finalUp ? ['cities', 'final', 'how', 'prizes', 'questions'] : ['cities', 'final', 'how', 'prizes', 'questions'];
  const shown = order.filter((id) => id !== 'now' || !W.allDone);
  const LABEL: Record<string, string> = { cities: 'Cities', final: 'The final', how: 'How it works', prizes: 'Prizes', questions: 'Questions' };
  const parts = shown.filter((id) => LABEL[id]).map((id) => ({ id, label: LABEL[id] }));

  const end = useMemo(() => clampEnd(endSaved as Partial<EndCfg>), []);
  const endCities: EndCity[] = useMemo(() => W.cs.map((x) => ({ id: x.id, name: x.name, code: CODE[x.id], lat: PLACE[x.id][0], lon: PLACE[x.id][1], opens: EPOCH + x.start * 60000, href: href(x.id), action: actionFor(x).words })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [W, href, me]);

  const sections: Record<string, ReactNode> = {
    cities: board && board.list === 'board' ? <div key="cities" id="cities" className="pf-part oa-part oa-db" data-part="cities">{board.table}</div> : <CitiesPart key="cities" W={W} views={views} href={href} you={you} chips={board ? day : null} open={open} />,
    final: <FinalGrid key="final" W={W} href={href} wait={cfg.finWait ?? 'seats'} onOpen={open} />,
    how: <DayHow key="how" cities={W.cs} mine={you} />,
    questions: <DayQuestions key="questions" />,
    prizes: <DayPrizes key="prizes" cities={W.cs.length} />,
  };

  /* the start line only while a city has still to start: after the last one it has nothing left to say */
  const lineOn = cfg.startLine === 'on' && W.cs.some((x) => W.now < x.start);

  return (
    <Tick.Provider value={tick}>
    <AirShell plain wait wheel={wheel} parts={parts} action={action}
      wire={cfg.wire !== 'off' && air.wireAt !== 'page' && air.wireAt !== 'off' ? { items: wire, rate: air.wireRate, hold: air.wireHold, at: air.wireAt, ch: air.wireCh, label: 'The day’s wire', empty: WIRE_EMPTY, paused: !live } : null} near={{ lat: PLACE[W.cs[acts].id][0], lon: PLACE[W.cs[acts].id][1] }} label={EVENT.name + ' on the day'}
      foot={<Ending cfg={end} wheel={wheel} cities={endCities} start={you} last={lastLine(W)} date={EVENT.date} sound links={{ how: '#how', prizes: '#prizes', questions: '#questions' }} markMode={wheel.mark} states={cities.map((c) => ({ mark: c.mark, ink: c.ink }))} label="Open a city" />}>
      {board?.air ? board.air : board && board.mode !== 'flat' ? (
        /* the board's opening (the name, the city now, its clock, the one action) with the day's map beside it (side) or
           under it (band); the map's brackets follow the city the opening is about */
        <section className="oa-bmix k-frame" data-frame={FAMILY.frame} data-mode={board.mode} aria-label="Now" style={{ ['--g-size' as string]: board.spin.size, ['--g-bleed' as string]: board.spin.bleed } as CSSProperties}>
          <div className="oa-bmix-h k-frame-w">{board.hero}</div>
          {board.mode === 'globe' ? (
            <div className="oa-bmix-g k-frame-g">
              <SpinGlobe wheel={wheel} cities={spinCities} order={tourOrder} minute={bm} cfg={board.spin} label={`The world in characters, turning from city to city; the ${W.cs.length} cities are marked and open on a press.`} />
            </div>
          ) : (
          <div className="oa-bmix-m">
            <LiveMap cities={cities} aim={aim} point={setPointed} wheel={wheel} minute={bm} label={`A map of the world in characters, with the ${W.cs.length} cities marked by their state: ${W.live.length} live now.`}
              look={{ rows: end.rows, north: end.north, south: end.south, tag: end.tag, rate: end.rate, seed: end.seed, night: cfg.night === 'on', line: { on: lineOn, hour: air.lineHour, char: air.lineChar, ink: air.lineInk } }} />
            <MapKey line={lineOn ? air.lineHour : null} />
          </div>
          )}
        </section>
      ) : (
      <section className="oa-first" aria-labelledby="oa-h">
          <div className="oa-words">
            <h1 id="oa-h" className="oa-h"><span>{words(W.cs.length)} {W.cs.length === 1 ? 'place' : 'cities'}, one day.</span> <span>{now1}</span></h1>
            <Cells clock={clock} first={first} W={W} />
          </div>
          <LiveMap cities={cities} aim={aim} point={setPointed} wheel={wheel} minute={bm} label={`A map of the world in characters, with the ${W.cs.length} cities marked by their state: ${W.live.length} live now.`}
            look={{ rows: end.rows, north: end.north, south: end.south, tag: end.tag, rate: end.rate, seed: end.seed, night: cfg.night === 'on', line: { on: lineOn, hour: air.lineHour, char: air.lineChar, ink: air.lineInk } }} />
          <MapKey line={lineOn ? air.lineHour : null} />
          <NowCell x={ax} v={av} now={W.now} action={actionFor(ax)} />
          {cfg.wire !== 'off' && air.wireAt === 'page' ? <Wire items={wire} rate={air.wireRate} hold={air.wireHold} label="The day’s wire" empty={WIRE_EMPTY} paused={!live} /> : null}
        </section>
      )}
      {shown.map((id) => sections[id])}
      {children}
    </AirShell>
    </Tick.Provider>
  );
}

/* the first screen's cells: the date, the cities live, the entries in all, the time in UTC (the one ticking thing) */
function Cells({ clock, first, W }: { clock: DayClock; first: number; W: HomeWorld }) {
  const s = useSecond(clock, first), m = Math.floor(s / 60), sec = Math.floor(s % 60);
  const t = hhmm(m) + ':' + String(sec).padStart(2, '0');
  return (
    <dl className="oa-cells">
      <div><dt>Date</dt><dd>{EVENT.date}</dd></div>
      <div><dt>Live now</dt><dd>{W.live.length} of {W.cs.length}</dd></div>
      <div><dt>Entries</dt><dd>{W.cs.reduce((a, x) => a + entriesOf(x), 0)}</dd></div>
      <div><dt>UTC</dt><dd className="oa-tab"><time>{t}</time></dd></div>
    </dl>
  );
}

function MapKey({ line }: { line: number | null }) {
  const ks: MarkState[] = ['next', 'build', 'vote', 'final'];
  return (
    <p className="oa-key">
      {ks.map((k) => <span key={k}><b aria-hidden="true">{MARK[k]}</b> {MARK_WORD[k]}</span>)}
      {line !== null ? <span><b aria-hidden="true">|</b> {String(line).padStart(2, '0')}:00 local now: cities east of it have started</span> : null}
    </p>
  );
}

/* one wide cell under the map: the city under the brackets */
function NowCell({ x, v, now, action }: { x: HomeCity; v: ReturnType<typeof cityView>; now: number; action: { words: string; href: string } }) {
  const lead = leadOf(x);
  const when = x.state === 'next' ? (x.held ? 'Building starts soon' : `Opens ${inMin(x.start - now)}`)
    : x.state === 'build' ? <><Left x={x} now={now} /> left to build{x.publicAt != null && now < x.publicAt ? ` · voting opens ${inMin(x.publicAt - now)}` : ''}</> : x.state === 'vote' ? <><Left x={x} now={now} /> of votes left</> : `Closed at ${hhmm(x.end + x.city.offset)} local`;
  return (
    <div className="oa-now" aria-live="polite" aria-atomic="true">
      <p className="oa-now-c"><span className="oa-code">{CODE[x.id]}</span> <span className="oa-now-n">{x.name}</span></p>
      <StateCell s={v.s} word={v.word} />
      <p className="oa-now-l">{lead ? <>{x.state === 'done' ? (x.unplaced ? 'Most votes' : '1st') : 'Leading'}: <b>{lead.p.name}</b>{v.hidden ? null : <span className="oa-tab"> · {plural(lead.v, 'vote')}</span>}</> : x.state === 'next' ? 'No entries yet' : 'No entries'}</p>
      <p className="oa-now-l oa-tab">{pluralN(entriesOf(x), 'entry', 'entries')} · {when}</p>
      <a className="oa-act" href={at(action.href)}>{action.words}</a>
    </div>
  );
}

/* Cities: the board, east to west, a fixed order; only the cells change */
function CitiesPart({ W, views, href, you, open }: { W: HomeWorld; views: ReturnType<typeof cityView>[]; href: (id: string) => string; you: number;
  chips?: Day | null; open?: OpenProject }) {
  /* the now line (family): the day read as a list, the line under the last city that has started */
  const nowAt = FAMILY.nowLine === 'on' && W.cs.some((x) => W.now < x.start) && W.cs.some((x) => W.now >= x.start) ? W.cs.findIndex((x) => W.now < x.start) : -1;
  return (
    <section id="cities" className="pf-part oa-part" data-part="cities" aria-labelledby="cities-h">
      <h2 id="cities-h" className="k-h2 pf-h">{citiesLine(W.cs.length)}</h2>
      <table className="k-table oa-board">
        <caption className="sr-only">Each city’s start, state, leader and entries</caption>
        <thead><tr><th scope="col">City</th><th scope="col">Starts</th><th scope="col">State</th><th scope="col">Leading</th><th scope="col" className="k-r">Entries</th></tr></thead>
        <tbody>
          {W.cs.map((x, i) => {
            const v = views[i], lead = leadOf(x);
            const live = x.state === 'build' || x.state === 'vote';
            return (
              <Fragment key={x.id}>
                {i === nowAt ? <tr className="k-now" aria-hidden="true"><td colSpan={5}><span className="k-now-l">Now</span></td></tr> : null}
                <tr data-you={i === you ? '' : undefined}>
                  <th scope="row"><a href={at(href(x.id))}><span className="oa-code">{CODE[x.id]}</span> <span className="oa-board-n">{x.name}</span></a></th>
                  <td className="oa-tab">{x.state === 'next' ? inMin(x.start - W.now) : hhmm(x.start + x.city.offset) + ' local'}</td>
                  <td><Chip s={v.s} word={v.word} />{live ? <span className="oa-muted oa-tab oa-left"> <Left x={x} now={W.now} /> left</span> : null}</td>
                  <td className="oa-lead">{lead ? <a className="oa-lead-row" href={projectVia(href(x.id), x.id, slugOf(lead.p))} onClick={pressOpen(open, x.id, lead.p.id)} aria-haspopup={open ? 'dialog' : undefined}><Picture p={lead.p} cls="oa-pic oa-pic-s" /><span className="oa-lead-n">{lead.p.name}</span>{v.hidden ? null : <span className="oa-muted oa-tab oa-lead-v">· {lead.v}</span>}</a> : <span className="oa-muted">–</span>}</td>
                  <td className="k-r oa-tab">{x.state === 'next' ? <span className="oa-muted">–</span> : entriesOf(x)}</td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/* The final: 42 seats, fourteen cities by three, drawn from the start so an empty final already shows its shape.
   A closed city's row holds its three finalists (each opens its project); a city still to close holds three empty
   seats in the globe's hatch with its closing time, and the next one to close is lit with its countdown. Rows run in
   closing order, so the final fills from the top. `wait` picks how the empty part reads: every seat (seats), the next
   city up front with the rest as a timetable (next), or one line (line). Once the Supabase team picks, the picked one
   is marked and its city goes first. */
const PLACES = ['1st', '2nd', '3rd'];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/* a seat's hatch: the globe's characters in a run seeded by the city and the seat, so no two seats print alike */
function hatchOf(id: string, k: number) {
  let h = 2166136261 ^ k;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  let out = '';
  for (let i = 0; i < 640; i++) { const r = rnd(); out += r < 0.5 ? ':' : r < 0.8 ? '|' : r < 0.93 ? '.' : ' '; }
  return out;
}
function Seats({ x }: { x: HomeCity }) {
  return (
    <ol className="oa-seat-r" aria-hidden="true">
      {PLACES.map((pl, k) => <li key={pl} className="oa-seat"><span className="oa-seat-h">{hatchOf(x.id, k)}</span><span className="oa-seat-p">{pl}</span></li>)}
    </ol>
  );
}
/* the published 1st to 3rd in one sentence, or null for the one pick */
function podiumLine(W: HomeWorld): string | null {
  const p = (W.podium || []).slice().sort((a, b) => a.place - b.place);
  if (p.length < 2) return null;
  return cap(EVENT.pickers) + ' picked ' + p.map((k) => k.p.name + ' from ' + k.city.name + ' (' + ord(k.place) + ')').join(', ') + '.';
}
function FinalGrid({ W, href, wait, onOpen }: { W: HomeWorld; href: (id: string) => string; wait: 'seats' | 'next' | 'line'; onOpen?: OpenProject }) {
  /* a run-through has no global final: its top 3 are called up on its own page */
  if (!HAS_FINAL) return null;
  const done = W.cs.filter((x) => x.state === 'done').sort((a, b) => (W.picked ? +(b.i === W.final.city.i) - +(a.i === W.final.city.i) : 0) || a.end - b.end);
  const open = W.cs.filter((x) => x.state !== 'done').sort((a, b) => a.end - b.end), next = open[0];
  const total = finalCount(W).of, inN = W.finalists.length, PICK = cap(EVENT.pickers);
  const local = (x: HomeCity) => hhmm(x.end + x.city.offset), soon = (x: HomeCity) => inMin(x.end - W.now);
  /* what a city still to close says beside its seats */
  /* a close is only known once the host has started the clock: before that, the doors (Luma's start), or that building
     starts soon once they are past */
  const when = (x: HomeCity) => x.state === 'next' ? <>{x.held ? 'doors open · building starts soon' : 'doors ' + inMin(x.start - W.now)}</>
    : x === next ? <>closes in <span className="oa-seat-in oa-tab"><Left x={x} now={W.now} /></span></> : <>closes {soon(x)}</>;
  const head = (x: HomeCity, meta: ReactNode) => <p className="oa-fin-h"><span className="oa-code">{CODE[x.id]}</span> <a href={at(href(x.id))}>{x.name}</a> <span className="oa-muted">{meta}</span></p>;
  const doneRow = (x: HomeCity) => (
    <li key={x.id} className="oa-fin-c" data-s="done">
      {head(x, <>closed {local(x)} local{x.unplaced && x.top.length ? ' · the judges are choosing' : ''}</>)}
      {x.top.length ? (
        <ol className="oa-fin-r">
          {/* until the hosts set 1st to 3rd, no places: the three in the order they came in, as the stage calls them up */}
          {(x.unplaced ? x.top.slice().sort((a, b) => (a.r.arrived ?? a.r.af) - (b.r.arrived ?? b.r.af)) : x.top).map((t) => {
            const placed = W.podium?.find((k) => k.city.i === x.i && k.p.id === t.p.id), picked = placed ? true : W.picked && W.final.city.i === x.i && W.final.p.id === t.p.id;
            return (
              <li key={t.p.id} data-picked={picked ? '' : undefined}>
                <a href={projectVia(href(x.id), x.id, slugOf(t.p))} onClick={pressOpen(onOpen, x.id, t.p.id)} aria-haspopup={onOpen ? 'dialog' : undefined}>
                  <Picture p={t.p} cls="oa-just-pic" />
                  <span className="oa-just-n">{picked ? <b className="oa-fin-pick">{placed ? 'Global ' + ord(placed.place) : 'Picked'} · </b> : null}{t.p.name}</span>
                  <span className="oa-just-k">{x.unplaced ? 'Top 3' : ord(t.place)} · {plural(t.v, 'vote')} · @{t.p.handle}</span>
                </a>
              </li>
            );
          })}
        </ol>
      ) : <p className="oa-muted">No entries came in.</p>}
    </li>
  );
  const openRow = (x: HomeCity) => (
    <li key={x.id} className="oa-fin-c" data-s="open" data-next={x === next ? '' : undefined}>
      {head(x, when(x))}
      <Seats x={x} />
    </li>
  );
  const lede = W.picked ? (podiumLine(W) || `${PICK} picked ${W.final.p.name}, from ${W.final.city.name}.`)
    : wait === 'line' ? `The top ${EVENT.finalists} in each city make the final. ${inN} of ${total} are in. ${PICK} pick the global 1st, 2nd and 3rd.`
    : `The top ${EVENT.finalists} in each city take a seat in the final, ${total} in all. ${PICK} pick the global 1st, 2nd and 3rd.`;
  return (
    <section id="final" className="pf-part oa-part" data-part="final" data-wait={wait} aria-labelledby="final-h">
      <h2 id="final-h" className="k-h2 pf-h">The final</h2>
      <p className="pf-lede">{lede}</p>
      {wait !== 'line' && !W.picked ? (
        <p className="oa-fin-count">
          <span className="oa-fin-n" data-sk-skip="">{inN}<span className="oa-muted"> / {total}</span></span>
          <span className="oa-fin-bar" aria-hidden="true">{Array.from({ length: total }, (_, k) => <i key={k} data-on={k < inN ? '' : undefined} />)}</span>
          <span className="oa-muted">{inN === 0 ? 'seats taken. No city has closed yet.' : `seats taken, from ${done.length === 1 ? done[0].name : words(done.length).toLowerCase() + ' cities'}.`}</span>
        </p>
      ) : null}
      {wait === 'line' ? (
        <>
          {done.length ? <ul className="oa-fin">{done.map(doneRow)}</ul> : null}
          {open.length ? <p className="oa-fin-wait">{done.length ? 'Still to close: ' : 'No city has closed yet. Closing times: '}{open.map((x, k) => <span key={x.id}>{k ? ' · ' : ''}<span className="oa-code">{CODE[x.id]}</span> {soon(x)}</span>)}</p> : null}
        </>
      ) : wait === 'next' ? (
        <>
          <ul className="oa-fin">{done.map(doneRow)}{next ? openRow(next) : null}</ul>
          {open.length > 1 ? (
            <div className="oa-fin-tt">
              <p className="oa-fin-tt-h oa-muted">Then, in closing order</p>
              <ul>{open.slice(1).map((x) => <li key={x.id}><a href={at(href(x.id))}><span className="oa-code">{CODE[x.id]}</span> <span className="oa-fin-tt-n">{x.name}</span> <span className="oa-tab">{soon(x)}</span></a></li>)}</ul>
            </div>
          ) : null}
        </>
      ) : (
        <ul className="oa-fin">{done.map(doneRow)}{open.map(openRow)}</ul>
      )}
    </section>
  );
}

