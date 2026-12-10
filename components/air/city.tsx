'use client';
import { lumaHref } from '@/lib/luma';
import { withScheme } from '@/lib/forms';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { WheelCfg } from '@/components/wheel/config';
import { useSecond, type DayClock } from '@/components/board/clock';
import type { Day } from '@/components/board/day-model';
import type { Item } from '@/components/board/announce';
import { slugOf, type CityWorld, type Row, countsIn } from '@/lib/city';
import type { HomeWorld } from '@/lib/home';
import { EPOCH, EVENT, PICKERS, HAS_FINAL, toFinal } from '@/lib/day-data';
import { CODE, PLACE } from '@/lib/places';
import { hhmm, ord, tz, plural } from '@/lib/format';
import { routes, at } from '@/lib/routes';
import { Picture } from '@/components/pictures/picture';
import { DayHow, DayPrizes, DayReady } from './fold-parts';
import { Ending, type EndCity } from '@/components/day/ending';
import { clampEnd, type EndCfg } from '@/components/day/ending-config';
import { lastLine } from '@/components/day/footer';
import { Sheet, FM_H, FM_P, FM_ACT, FM_DONE, useSheetId } from '@/components/forms/sheet';
import { CheckBox, DeleteEntry } from '@/components/forms/submit-sheet';
import { useForms } from '@/components/forms/forms-provider';
import { fallbackCopy } from '@/components/forms/share-sheet';
import { useArtLook } from '@/components/forms/sheet-art';
import type { ArtSubject, ProjectLook } from '@/components/forms/art-config';
import { useMe, type Me } from '@/components/forms/store';
import { tokMs } from '@/components/shared/motion';
import '@/components/day/rank-view.css';
import endSaved from '@/saved/ending.config.json';
import { AirShell } from './shell';
import { FacingGlobe } from './facing';
import { DayQuestions } from './questions';
import { Bar, Count, Delta, Dock, StateCell, Wire, useReduced } from './parts';
import { barScaleFor, MARK, MARK_WORD, markOf, trailChar, type AirParts, type MarkState } from './devices';
import { modelHidden } from './hidden';
import { VoteChart } from './vote-chart-view';
import { VoteTape } from './vote-tape';
import type { ChartCfg } from './vote-chart';
import { RowReacts, type Reacts } from './reacts';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import { Toggle } from '@ui-sdk/react/toggle';
import { productNames, sampleProducts } from '@/lib/reactions';
/* the products as one line that breaks only between them: a name never splits, and a dot never starts a line */
const tagLine = (keys: readonly string[]) => productNames(keys).map((n) => n.replace(/ /g, '\u00a0')).join('\u00a0· ');
import { Cells, Chip, FAMILY, Key, Notice } from '@/components/kit/kit';
import { bothTimes, useYourTime } from '@/components/kit/time';
import { m } from 'motion/react';
import { Moves, rootTimes } from '@/components/shared/moves';

/* A city's page on the day, on the preview's machine (day-revamp plan, "The city page").
   - Mix (the pick, owner 2026-11-23: "a mix of board and pylon and facing", "important to instantly see what is
     happening ranking pictures"): Board's plain black and its short first screen (the name, the cells, the segment
     countdown, the one action, the leader's picture large), the text globe small beside the name facing the city
     (large only before it opens, when there is no leader), and the ranking straight under it with the pylon beside.
   - Facing: the name at the wheel's size and place, its cells, the time left (the one ticking thing), the leader, the
     one action; the text globe on the right facing this city, its [+] in green.
   - The results page: the entries as a printout (place, picture, name and maker, the vote bar in hatch, the count,
     the change in 10 minutes, the vote key), the cut under 3rd as the globe's dotted equator, the first rows then
     "Show all" on a press. A row moves by whole rows on the tick and leaves a trail that decays.
   - Votes hidden until minute 60 (the model's W.hidden, from the start until W.showAt): the counts print the
     placeholder, the bars dim, the entries stand in the order they came; one rule line says when the counts appear.
     At showAt, the reveal: counts print from the bottom up, the rows take their places, the top 3 print [3]; from then
     the counts are live until the close at 90. */

export type AirCityCfg = { first: 'mix' | 'facing' | 'board'; rank: 'print'; bars: 'hatch' | 'blocks' | 'none'; top: 'header' | 'pylon'; cut: 'equator' | 'rule'; trail: 'decay' | 'none'; gauge: 'on' | 'off'; you: 'dock' | 'row'; rowsFirst: number };
export const AIR_CITY_DEF: AirCityCfg = { first: 'mix', rank: 'print', bars: 'hatch', top: 'pylon', cut: 'equator', trail: 'decay', gauge: 'on', you: 'dock', rowsFirst: 10 };
export const AIR_CITY_CHOICES: Record<string, string[]> = { bars: ['hatch', 'blocks', 'none'], top: ['header', 'pylon'], cut: ['equator', 'rule'], trail: ['decay', 'none'], gauge: ['on', 'off'], you: ['dock', 'row'] };

const mmss = (min: number) => { const s = Math.max(0, Math.round(min * 60)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
/* a shuffle that holds while the reader looks (Board's deal): the same seed deals the same order */
const deal = (id: number, seed: number) => { let x = (id * 2654435761 + seed * 40503) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return x; };
/* h:mm:ss, a step a second, in a fixed width */
const hms = (min: number) => { const t = Math.max(0, Math.floor(min * 60)); return String(Math.floor(t / 3600)).padStart(2, '0') + ':' + String(Math.floor(t / 60) % 60).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };

type Act = { words: string; short: string; href?: string; press?: () => void; lead?: boolean };
type Ctx = {
  W: CityWorld; W10: CityWorld; H: HomeWorld; day: Day; clock: DayClock; first: number; bm: number;
  vote: (id: number) => void; show: (r: Row) => void; open: Row | null; close: () => void;
  reacts?: Reacts;
  submit?: () => void;
  pick: { id: number; name: string; place: number } | null; elsewhere: { name: string; city: string } | null;
  homeHref: string; href: (id: string) => string; wheel: WheelCfg; air: AirParts; cfg: AirCityCfg; wire: Item[]; live: boolean;
  /* the vote chart in the globe's place (mode globe: the globe) */
  chart?: ChartCfg;
  /* the lab: show the reveal again */
  replay?: number; children?: ReactNode;
  /* the votes left and a scout's side of the vote (the live city page) */
  side?: VoteSide;
};

/* the visitor's votes left in the place (null: no limit), and for a scout their own budget: from the minute scouts come
   in (on), every Vote key on the page becomes their stepper, several votes on one project, each worth the weight */
export type VoteSide = {
  left: number | null; budget: number | null;
  scout: { on: boolean; left: number; budget: number; weight: number; from: string; per: Readonly<Record<string, number>>; step: (id: number, d: number) => void } | null;
};
const NO_SIDE: VoteSide = { left: null, budget: null, scout: null };
const SideCtx = createContext<VoteSide>(NO_SIDE);

/* a scout's key: their votes on this project, one more or one back. box: the row's joined box (the count over it) */
function ScoutStep({ o, box, count }: { o: Row; box?: boolean; count?: ReactNode }) {
  const j = useContext(SideCtx).scout!, n = j.per[String(o.p.id)] || 0;
  const keys = (
    <span className="oa-js-k">
      <button type="button" className="oa-js-b" aria-disabled={n === 0} onClick={() => { if (n > 0) j.step(o.p.id, -1); }} aria-label={'Take one of your scout votes back from ' + o.p.name}>{'\u2212'}</button>
      <span className="oa-js-n oa-tab"><span aria-hidden="true">{n}</span><span className="sr-only">{n} of your scout votes on {o.p.name}</span></span>
      <button type="button" className="oa-js-b" aria-disabled={j.left === 0} onClick={() => { if (j.left > 0) j.step(o.p.id, 1); }} aria-label={'Give ' + o.p.name + ' one of your scout votes'}>+</button>
    </span>
  );
  return box ? <span className="oa-vb oa-js" data-on={n ? '' : undefined} role="group" aria-label={'Scout votes for ' + o.p.name}>{count}{keys}</span>
    : <span className="oa-js oa-js-line" data-on={n ? '' : undefined} role="group" aria-label={'Scout votes for ' + o.p.name}>{keys}</span>;
}

/* what happens once a city closes: the top 3 pitch and the judges pick the winner (the hosts then set the places) */
function afterClose(W: CityWorld): string {
  return W.unplaced ? `The top ${EVENT.finalists} pitch now. The judges pick ${W.city.name}’s winner.` : `The judges picked ${W.city.name}’s winner.${HAS_FINAL ? ` All ${EVENT.finalists} go on to the global final.` : ''}`;
}
/* who may vote now: everyone alike, from publicAt (the start) until the close; scouts from scoutAt */
/* your own entry: the sample day's "you", or on a live day the entry your account holds in this city */
function isYours(W: CityWorld, o: Row, me: Me | null): boolean {
  if (W.you) return W.you.p.id === o.p.id;
  const e = me?.entry; return !!e && e.city === W.city.id && e.no === o.p.id;
}
function useGate(W: CityWorld) {
  return { can: W.voting && W.publicOpen, early: W.voting && !W.publicOpen, from: hhmm(W.publicAt + W.off) };
}

export function AirCity(c: Ctx) {
  const { W, H, wheel, air, cfg, href } = c, me = useMe();
  const hidden = modelHidden(W).hidden, code = CODE[W.city.id], [lat, lon] = PLACE[W.city.id];
  const mine = me?.pass?.city === W.city.id, gate = useGate(W);
  const scrollTo = (id: string) => () => document.getElementById(id)?.scrollIntoView({ block: 'start' });
  /* the one thing to do now (rule 1: always something the visitor can do; a time or a rule is a Notice, never a Key).
     Before the vote gate a visitor not on the list watches the entries; the header's action cell follows the same table. */
  const entered = mine && !!me?.entry;
  /* Submit is the page's one key while the city builds (top right, and first in the hero), for everyone who may be a
     builder here: signed out, or signed in with no place elsewhere. A builder listed in another city gets Vote. */
  const builder = mine || !me?.pass;
  const ownRow = entered ? W.ranked.find((r) => isYours(W, r, me)) ?? null : null;
  const seeOwn = ownRow ? () => c.show(ownRow) : c.submit;
  /* once the doors are open (held: the host has not started the clock) people are in the room, so Register on Luma is no
     use: they get Get ready, which says check in, sign in, then build and submit */
  const action: Act = W.state === 'next' ? (mine ? { words: 'Your place in ' + W.city.name, short: 'You · ' + code, href: '#ready' }
      : W.x.held ? { words: 'Get ready to build', short: 'Get ready', href: '#ready' }
      : { words: 'Register on Luma', short: 'Register', href: lumaHref(W.city.id) })
    : W.state === 'build' && builder && c.submit ? { words: entered ? 'See your project' : 'Submit your project', short: entered ? 'Yours' : 'Submit', press: entered ? seeOwn : c.submit, lead: !entered }
    : W.voting ? (gate.can ? { words: 'Vote in ' + W.city.name, short: 'Vote ' + code, href: '#ranking' } : { words: 'See the entries', short: 'Entries', href: '#ranking' })
    : HAS_FINAL ? { words: 'See the final', short: 'Final', href: c.homeHref + '#final' } : { words: 'See the result', short: 'Result', href: '#ranking' };

  const wireLabel = 'The wire in ' + W.city.name, wireEmpty = 'Nothing yet. ' + W.city.name + ' opens at ' + hhmm(W.x.start + W.off) + ' local.';
  const end = useMemo(() => clampEnd(endSaved as Partial<EndCfg>), []);
  const endCities: EndCity[] = useMemo(() => H.cs.map((x) => ({ id: x.id, name: x.name, code: CODE[x.id], lat: PLACE[x.id][0], lon: PLACE[x.id][1], opens: EPOCH + x.start * 60000, href: x.id === W.city.id ? c.homeHref : href(x.id), action: x.id === W.city.id ? 'All ' + H.cs.length + ' cities' : 'Open ' + x.name })), [H, href, W.city.id, c.homeHref]);
  const states = useMemo(() => H.cs.map((x) => { const s = markOf(x.state, x.entries, modelHidden(x).hidden); return { mark: MARK[s], ink: s === 'next' || s === 'done' ? air.markDim : 1 }; }), [H, air.markDim]);
  const parts = [...(W.state === 'next' ? [{ id: 'ready', label: 'Get ready' }] : [{ id: 'ranking', label: 'Ranking' }]), { id: 'how', label: 'How it works' }, { id: 'prizes', label: 'Prizes' }, { id: 'questions', label: 'Questions' }];

  return (
    <SideCtx.Provider value={c.side ?? NO_SIDE}>
    <AirShell plain={cfg.first === 'mix'} wire={air.wireAt !== 'page' && air.wireAt !== 'off' ? { items: c.wire, rate: air.wireRate, hold: air.wireHold, at: air.wireAt, ch: air.wireCh, label: wireLabel, empty: wireEmpty, paused: !c.live } : null} home={c.homeHref} wheel={wheel} parts={parts} action={action} near={{ lat, lon }} label={W.city.name + ', ' + EVENT.name}
      foot={<Ending cfg={end} wheel={wheel} cities={endCities} start={W.i} last={lastLine(H)} date={EVENT.date} sound links={{ how: '#how', prizes: '#prizes', questions: '#questions' }} markMode={wheel.mark} states={states} label="Open a city" />}>
      {cfg.first === 'mix' ? <Mix {...c} hidden={hidden} action={action} gate={gate} /> : <Facing {...c} hidden={hidden} action={action} onVote={scrollTo('ranking')} />}
      {W.state === 'next' ? null : <Results {...c} hidden={hidden} />}
      {W.state === 'next' ? <DayReady city={W.city} /> : null}
      {air.wireAt === 'page' ? <div className="pf-part"><Wire items={c.wire} rate={air.wireRate} hold={air.wireHold} label={wireLabel} empty={wireEmpty} paused={!c.live} /></div> : null}
      <DayHow cities={H.cs} mine={W.i} />
      <DayPrizes cities={H.cs.length} />
      <DayQuestions />
      <ProjectPass {...c} hidden={hidden} />
      {c.children}
    </AirShell>
    </SideCtx.Provider>
  );
}

/* ---------- the first screen ---------- */
function Facing({ W, H, clock, first, wheel, pick, elsewhere, hidden, action, onVote }: Ctx & { hidden: boolean; action: { words: string; href?: string; press?: () => void }; onVote: () => void }) {
  const gate = useGate(W);
  const s = useSecond(clock, first) / 60;
  const code = CODE[W.city.id], lead = W.lead && !(hidden && W.lead.late) ? W.lead : null;
  const left = W.state === 'build' ? W.x.buildEnd - s : W.state === 'vote' ? W.x.end - s : 0;
  const time = W.state === 'next' ? `Opens at ${hhmm(W.x.start + W.off)} local` : W.state === 'build' ? `${mmss(left)} left to build` : W.state === 'vote' ? `${mmss(left)} of votes left` : `Closed at ${hhmm(W.x.end + W.off)} local`;
  const mk: MarkState = markOf(W.state, W.sd.entries, hidden);
  const word = hidden ? 'Hidden' : MARK_WORD[mk];
  const cities = useMemo(() => H.cs.map((x) => ({ lat: PLACE[x.id][0], lon: PLACE[x.id][1], code: CODE[x.id] })), [H]);
  const n = W.arrived.length;
  return (
    <section className="oa-face" aria-labelledby="oa-city-h">
      <div className="oa-face-l">
        <p className="oa-face-k">{code} · {EVENT.date} · {hhmm(W.x.start + W.off)}–{hhmm(W.x.end + W.off)} {tz(W.off)}</p>
        <h1 id="oa-city-h" className="oa-face-n" data-sk-skip="" data-long={W.city.name.length > 10 ? '' : undefined}>{W.city.name}</h1>
        <dl className="oa-cells">
          <div><dt>State</dt><dd><StateCell s={hidden ? 'hidden' : mk} word={word} /></dd></div>
          <div><dt>Entries</dt><dd className="oa-tab">{W.state === 'next' ? '–' : n}</dd></div>
          <div><dt>Votes</dt><dd className="oa-tab">{hidden ? 'Hidden' : W.votesOn ? W.total : '–'}</dd></div>
          <div><dt>Local time</dt><dd className="oa-tab">{hhmm(s + W.off)}</dd></div>
        </dl>
        <p className="oa-face-t" aria-live="off">{time}</p>
        {pick ? <p className="oa-face-lead"><b>{PICKERS} picked {pick.name}</b>, {ord(pick.place)} here.</p>
          : lead ? (
            <p className="oa-face-lead"><Thumb p={lead.p} cls="oa-pic" /><span>{W.state === 'done' ? (W.unplaced ? 'Most votes' : '1st') : 'Leading'}: <b>{lead.p.name}</b>{hidden || lead.votes == null ? null : <span className="oa-tab">, {plural(lead.votes, 'vote')}</span>}</span></p>
          ) : <p className="oa-face-lead">{W.state === 'next' ? 'No entries until it opens.' : 'No entries yet.'}</p>}
        {elsewhere ? <p className="oa-face-lead">The pick went to {elsewhere.name}, {elsewhere.city}.</p> : null}
        <div className="oa-face-acts">
          {action.press ? <button type="button" className="oa-act" onClick={action.press} aria-haspopup="dialog">{action.words}</button> : <a className="oa-act" href={action.href ? at(action.href) : undefined}>{action.words}</a>}
          {gate.can && action.href !== '#ranking' ? <button type="button" className="oa-link" onClick={onVote} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}>Vote</button> : null}
        </div>
      </div>
      <div className="oa-face-r">
        <FacingGlobe wheel={wheel} cities={cities} active={W.i} minute={s} print={0} label={`The world in characters, turned to face ${W.city.name}, marked in green.`} />
      </div>
    </section>
  );
}

/* ---------- the first screen, on the family's frame: the words and the one Key on the left, the cells, the clock, the
   globe on the right facing the city (bleeding off the edge), the rule said once in a Notice ---------- */
function Mix(c: Ctx & { hidden: boolean; action: Act; gate: ReturnType<typeof useGate> }) {
  const { W, H, clock, first, wheel, pick, elsewhere, hidden, action, gate } = c;
  const s = useSecond(clock, first) / 60, yours = useYourTime();
  const code = CODE[W.city.id], lead = W.lead && !(hidden && W.lead.late) ? W.lead : null;
  const mk: MarkState = markOf(W.state, W.sd.entries, hidden);
  const cities = useMemo(() => H.cs.map((x) => ({ lat: PLACE[x.id][0], lon: PLACE[x.id][1], code: CODE[x.id] })), [H]);
  const n = W.arrived.length, name = W.city.name;
  const at = (m: number) => bothTimes(hhmm(m + W.off), name, yours ? yours(m) : null);
  /* no notice before it opens, while building or once closed: the countdown and the state already say it */
  const note: ReactNode = W.state === 'next' ? null
    : gate.early ? <>Building until {hhmm(W.x.buildEnd + W.off)}. Voting opens at <b>{at(W.publicAt)}</b>, for everyone.</>
    : W.state === 'build' ? null
    : W.state === 'vote' ? <>Entries are closed. Votes close at <b>{at(W.x.end)}</b>.</>
    : null;
  const charted = !!c.chart && c.chart.mode !== 'globe' && !(W.state === 'next' && c.chart.pre === 'globe');
  const taped = charted && hidden && W.state !== 'next' && c.chart!.tape === 'on';
  /* the hand-over at the minute counts show: the tape steps out (a short fade up) over the chart, which prints in from
     the left with the ranking's reveal, so the hidden hour reads as uncovered rather than swapped */
  const reduced = useReduced();
  const [wasTaped, setWasTaped] = useState(taped), [reveal, setReveal] = useState(0), [leaving, setLeaving] = useState(false);
  if (wasTaped !== taped) { setWasTaped(taped); if (wasTaped && !taped && charted && !reduced) { setReveal((n) => n + 1); setLeaving(true); } else setLeaving(false); }
  useEffect(() => { if (!leaving) return; const t = setTimeout(() => setLeaving(false), (tokMs('--dur-panel-exit') || 200) + 50); return () => clearTimeout(t); }, [leaving]);
  /* one tape element in one slot for both states, so the one on screen is the one that fades (no fresh mount) */
  const tape = taped || leaving ? <div className={taped ? 'oa-tape-slot' : 'oa-tape-slot oa-tape-out'} aria-hidden={taped ? undefined : true} inert={!taped}><VoteTape W={W} clock={clock} first={first} cfg={c.chart!} /></div> : null;
  const globe = taped ? null
    : charted ? <VoteChart W={W} W10={c.W10} cfg={c.chart!} show={c.show} reveal={reveal} /> : <FacingGlobe wheel={wheel} cities={cities} active={W.i} minute={s} print={0} label={`The world in characters, turned to face ${name}, marked in green.`} />;
  const votes = lead && !hidden && lead.votes != null ? lead.votes : null;
  const second = gate.can && action.href !== '#ranking' ? <Key kind="second" href="#ranking">Vote in {name}</Key> : null;
  return (
    <section className="oa-mix k-frame" data-frame={FAMILY.frame} data-next={W.state === 'next' ? '' : undefined} data-chart={taped ? 'tape' : charted ? c.chart!.mode : c.chart ? 'globe' : undefined} aria-labelledby="oa-city-h">
      <div className="oa-mix-l k-frame-w">
        <div className="oa-mix-top">
          <div>
            <p className="oa-face-k">{code} · {EVENT.date} · <span className="oa-nowrap">{hhmm(W.x.start + W.off)}–{hhmm(W.x.end + W.off)} {tz(W.off)}</span></p>
            <h1 id="oa-city-h" className="oa-mix-n" data-sk-skip="" data-long={name.length > 10 ? '' : undefined}>{name}</h1>
          </div>
        </div>
        <Cells label={'Now in ' + name} cells={[
          { k: 'State', v: <Chip s={hidden ? 'hidden' : mk} /> },
          { k: 'Entries', v: W.state === 'next' ? '–' : n },
          { k: 'Votes', v: hidden ? 'Hidden' : W.votesOn ? W.total : '–' },
          { k: 'Local time', v: hhmm(s + W.off), live: true },
        ]} />
        {/* closed, the countdown's place says so: nothing under it jumps up at minute 90 */}
        {W.state === 'done' ? <><p className="oa-mix-left" data-sk-skip=""><span className="oa-mix-left-n">Closed</span> <span className="oa-mix-left-k">at {hhmm(W.x.end + W.off)} local</span></p><p className="oa-mix-next" role="status">{afterClose(W)}</p></> : W.state === 'next' && W.x.held ? <p className="oa-mix-left" data-sk-skip=""><span className="oa-mix-left-n">Doors open</span> <span className="oa-mix-left-k">building starts soon</span></p> : <p className="oa-mix-left" data-sk-skip="" aria-live="off"><span className="oa-mix-left-n">{hms(W.state === 'next' ? W.x.start - s : W.x.end - s)}</span> <span className="oa-mix-left-k">{W.state === 'next' ? 'until it opens' : W.state === 'build' ? 'left to build and vote' : 'of voting left'}</span></p>}
        {/* the leader as one line, the same size as any other: a big first place would draw the votes to it */}
        {pick ? <p className="oa-mix-lead"><span className="oa-leader-k">Picked</span> <b>{pick.name}</b>, {ord(pick.place)} here</p>
          : lead && !hidden && !charted ? <p className="oa-mix-lead"><span className="oa-leader-k">{W.state === 'done' ? (W.unplaced ? 'Most votes' : '1st') : 'Leading'}</span> <b>{lead.p.name}</b>{votes != null ? <span className="oa-tab"> · {plural(votes, 'vote')}</span> : null}</p> : null}
        {elsewhere ? <p className="oa-mix-lead">The pick went to {elsewhere.name}, {elsewhere.city}.</p> : null}
        <div className="oa-face-acts">
          {action.press ? <Key onClick={action.press} popup>{action.words}</Key> : <Key href={action.href}>{action.words}</Key>}
          {second}
        </div>
        {note ? <Notice>{note}</Notice> : null}
      </div>
      <div className="oa-mix-r k-frame-g">
        <div className="oa-mix-world">{globe}{tape}</div>
      </div>
    </section>
  );
}

/* the pylon: the top ten beside the ranking, sticky, the cut under 3rd; hidden, it keeps the frozen order and no counts */
function TopTen({ W, W10, hidden, show, frozen }: { W: CityWorld; W10: CityWorld; hidden: boolean; show: (r: Row) => void; frozen: string }) {
  const before = useMemo(() => new Map(W10.ranked.map((o) => [o.p.id, o.v])), [W10]);
  let list = hidden ? W.ranked.filter((o) => !o.late) : W.ranked;
  if (frozen) { const by = new Map(W.ranked.map((o) => [o.p.id, o])); list = frozen.split(',').map((id) => by.get(Number(id))!).filter(Boolean); }
  return (
    <aside className="oa-pylon" aria-label={'Top ten in ' + W.city.name}>
      <p className="oa-pylon-k">{hidden ? 'In the order they came' : 'Top ten'}</p>
      <ol>
        {list.slice(0, 10).map((o, k) => (
          <li key={o.p.id} data-cut={k === 2 ? '' : undefined}>
            <span className="oa-pylon-n">{k + 1}</span>
            <button type="button" onClick={() => show(o)} aria-haspopup="dialog">{o.p.name}</button>
            <Count v={hidden ? null : o.votes ?? o.v} w={3} hidden={hidden} />
            <Delta now={o.v} before={before.get(o.p.id)} hidden={hidden} />
          </li>
        ))}
      </ol>
    </aside>
  );
}

/* ---------- the results page ---------- */
function Results({ W, W10, bm, vote, show, pick, air, cfg, hidden, replay, chart, reacts }: Ctx & { hidden: boolean }) {
  const gate = useGate(W), me = useMe();
  const reduced = useReduced();
  const [all, setAll] = useState(false), [q, setQ] = useState('');
  const [order, setOrder] = useState<'ranked' | 'random' | 'newest' | 'mine'>('ranked'), [seed, setSeed] = useState(1);
  /* the reveal: hidden a moment ago, real now. The frozen order is kept to print the counts over it first. */
  const frozenNow = hidden ? W.ranked.map((o) => o.p.id).join(',') : null;
  const [frozen, setFrozen] = useState(frozenNow ?? '');
  if (frozenNow !== null && frozenNow !== frozen) setFrozen(frozenNow);
  const [phase, setPhase] = useState<'idle' | 'counts' | 'order' | 'final'>('idle'), [run, setRun] = useState(0);
  const [was, setWas] = useState(hidden), [seenReplay, setSeenReplay] = useState(replay ?? 0);
  if (was !== hidden) { setWas(hidden); if (was && !hidden) { if (!reduced) { setPhase('counts'); setRun((n) => n + 1); } } }
  /* the lab's replay: back to the frozen order for a moment, then the reveal */
  if ((replay ?? 0) !== seenReplay) { setSeenReplay(replay ?? 0); if (!reduced && !hidden && frozen) { setPhase('counts'); setRun((n) => n + 1); } }
  useEffect(() => {
    if (!run) return;
    const d = tokMs('--dur-air-reveal') || 1600;
    const t1 = window.setTimeout(() => setPhase('order'), d * 0.55), t2 = window.setTimeout(() => setPhase('final'), d * 0.62), t3 = window.setTimeout(() => setPhase('idle'), d);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); window.clearTimeout(t3); };
  }, [run]);

  /* D4: rows passed on the last tick keep a trail that decays over the next ticks */
  const [tk, setTk] = useState(() => ({ bm, prev: new Map(W.ranked.map((o) => [o.p.id, o.rank])), moved: new Map<number, number>() }));
  if (tk.bm !== bm) {
    const m = new Map<number, number>();
    if (!hidden && cfg.trail !== 'none') {
      tk.moved.forEach((age, id) => { if (age + 1 < air.trail) m.set(id, age + 1); });
      W.ranked.forEach((o) => { const p = tk.prev.get(o.p.id); if (p != null && p < o.rank) m.set(o.p.id, 0); });
    }
    setTk({ bm, prev: new Map(W.ranked.map((o) => [o.p.id, o.rank])), moved: m });
  }
  const moved = tk.moved;

  const voted = W.rows.filter((o) => o.own).length, side = useContext(SideCtx);
  /* your votes, used of the budget: the count of what is left lives here, so the ranking needs no line for it */
  const mineTab = voted > 0 || order === 'mine' || (W.voting && side.budget != null && !side.scout?.on);
  const rows = useMemo(() => {
    let r = W.ranked;
    if (phase === 'counts' && frozen) { const by = new Map(W.ranked.map((o) => [o.p.id, o])); r = frozen.split(',').map((id) => by.get(Number(id))!).filter(Boolean); }
    if (order === 'newest') r = r.slice().sort((a, b) => b.arrive - a.arrive);
    if (order === 'random') r = r.slice().sort((a, b) => deal(a.p.id, seed) - deal(b.p.id, seed));
    /* your votes: the projects you voted for, in the ranking's order, so you can take one back and vote for another */
    if (order === 'mine') r = r.filter((o) => o.own);
    if (q.trim()) { const s = q.trim().toLowerCase(); r = r.filter((o) => o.p.name.toLowerCase().includes(s) || o.p.handle.toLowerCase().includes(s)); }
    return r;
  }, [W.ranked, phase, order, q, frozen, seed]);
  const filtered = q.trim() !== '' || order !== 'ranked';
  /* rows glide to their new places when votes move them (and at the reveal, from the order they came in to the ranked
     one); not when the visitor searches or picks an order, which is theirs to see at once */
  const glide = filtered ? false : rows.map((o) => o.p.id).join(',');
  /* the podium: the first three as big pictures once the counts show (no places while they hide) */
  const podium = chart && chart.podium !== 'off' && !hidden && !filtered && phase === 'idle' && rows.length >= 3 ? chart.podium : null;
  const rest = podium ? rows.slice(3) : rows;
  const shown = all || filtered ? rest : rest.slice(0, Math.max(1, cfg.rowsFirst - (podium ? 3 : 0)));
  const before = useMemo(() => new Map(W10.ranked.map((o) => [o.p.id, o.v])), [W10]);
  const top = W.ranked[0]?.v ?? 0, scale = barScaleFor(air.barScale, hidden ? Math.max(...W.ranked.map((o) => o.v), 0) : top, air.barCells);
  const third = W.ranked[2], fourth = W.ranked[3];

  /* idea 20: the docked line while your own entry's row is off screen */
  const youRow = useRef<HTMLLIElement>(null), [dock, setDock] = useState(false);
  useEffect(() => {
    const el = youRow.current; if (!el || cfg.you !== 'dock') { setDock(false); return; }
    const io = new IntersectionObserver(([e]) => setDock(!e.isIntersecting)); io.observe(el);
    return () => io.disconnect();
  }, [cfg.you, W.you, all]);
  const y = W.you && W.arrived.includes(W.you) ? W.you : null;
  const dockText = y ? (hidden ? `You · votes hidden · ${voted} of yours in` : `You, ${ord(y.rank)} · ${third && y.rank > 3 ? plural(third.v - y.v + 1, 'vote') + (HAS_FINAL ? ' to the final' : ' to the top 3') : 'in the top 3'}`) : '';
  const rank = W.state === 'next' ? null : (
    <>
      <div className="oa-tools">
        <div className="oa-ctrl">
          <SegmentedControl className="oa-seg" aria-label="Order" value={order} onValueChange={(v) => { if (v) setOrder(v as typeof order); }}>
            <SegmentedControlIndicator className="oa-seg-i" />
            <SegmentedControlItem value="ranked">Ranked</SegmentedControlItem>
            <SegmentedControlItem value="random" onClick={() => setSeed((n) => n + 1)}>Random</SegmentedControlItem>
            <SegmentedControlItem value="newest">Newest</SegmentedControlItem>
            {mineTab ? <SegmentedControlItem value="mine" aria-label={side.budget != null ? `Your votes, ${voted} of ${side.budget} used` : `Your votes, ${voted}`}>Your<span className="oa-yv-l"> votes</span><span className="oa-yv-s">s</span> <span className="oa-tab inline-block text-left" style={side.budget != null ? { minWidth: `${String(side.budget).length * 2 + 1}ch` } : undefined}>{side.budget != null ? `${voted}/${side.budget}` : voted}</span></SegmentedControlItem> : null}
          </SegmentedControl>
          <InputGroup className="oa-search">
            <Input type="search" placeholder="Search entries" aria-label="Search entries" value={q} onValueChange={(v) => setQ(v)} />
            <InputClear className="oa-search-x" aria-label="Clear search"><span aria-hidden="true">{'\u00d7'}</span></InputClear>
          </InputGroup>
        </div>
        {gate.can && !hidden ? <p className="oa-key" aria-hidden="true">+N = votes in the last 10 min</p> : null}
        <VotesLeft W={W} />
      </div>
      {/* an open tie is the hosts' to settle before the demos (the stage and the desk wait for it): nothing about it here */}
      {W.state === 'done' && W.ranked.some((o) => o.tie === 'settled') ? <p className="oa-rule">A tie on votes for a top-{EVENT.finalists} place was settled by the host.</p> : null}
      {podium ? <Podium mode={podium} rows={rows.slice(0, 3)} W={W} before={before} voting={gate.can} vote={vote} show={show} pick={pick} /> : null}
      <p className="oa-empty" role="status" hidden={!(filtered && shown.length === 0 && W.arrived.length > 0)}>{filtered && shown.length === 0 ? (order === 'mine' && !q.trim() ? <>You have no votes in {W.city.name} yet.</> : <>No entries match “{q.trim()}”.</>) : null}</p>
      {W.arrived.length === 0 ? <p className="oa-empty">No entries yet. They show up here as they come in.</p> : (
        <ol className="oa-rank" data-reveal={phase === 'idle' ? undefined : phase} aria-label="Entries, ranked by votes" style={{ ['--oa-step' as string]: Math.min(40, 900 / Math.max(1, shown.length)) + 'ms' } as CSSProperties}>
          {shown.map((o, k0) => {
            const k = k0 + (podium ? 3 : 0);
            const isPick = pick?.id === o.p.id, isYou = y?.p.id === o.p.id, age = moved.get(o.p.id);
            const tr = age != null ? trailChar(age, air.trail) : '';
            const cutAfter = !hidden && !podium && !filtered && k === 2 && W.ranked.length > 3;
            const need = cfg.gauge === 'on' && !hidden && !filtered && fourth && third && o === fourth && W.voting ? third.v - fourth.v + 1 : null;
            return (
              <RowLi key={o.p.id} glide={glide} li={isYou ? youRow : undefined} o={o} k={k} up={shown.length - 1 - k0} tr={tr} isPick={isPick} isNew={hidden && o.late} came={hidden ? hhmm(o.arrive + W.off) : null} hidden={hidden || o.votes == null}
                v10={before.get(o.p.id)} scale={scale} air={air} bars={cfg.bars} voting={gate.can} vote={vote} yours={isYours(W, o, me)} reacts={reacts} products={productsOf(o, reacts)} show={show} need={need} three={!filtered && o.rank <= 3 && W.state === 'done' && phase !== 'counts' && phase !== 'order'}
                cut={cutAfter ? (cfg.cut === 'equator' ? 'equator' : 'rule') : null} done={W.state === 'done'} />
            );
          })}
        </ol>
      )}
      {!all && !filtered && rest.length > shown.length ? <Key kind="second" className="oa-more" onClick={() => setAll(true)}>Show all {rows.length} projects</Key> : null}
      {y ? <Dock show={dock && W.state !== 'done'} text={dockText} onPress={() => youRow.current?.scrollIntoView({ block: 'center' })} /> : null}
    </>
  );
  const pylon = cfg.top === 'pylon' && W.arrived.length > 0 ? <TopTen W={W} W10={W10} hidden={hidden} show={show} frozen={phase === 'counts' ? frozen : ''} /> : null;
  return (
    <Moves>
    <section id="ranking" className="pf-part oa-part" data-part="ranking" data-pylon={pylon ? '' : undefined} aria-labelledby="ranking-h">
      <div className="oa-rank-main">
        <h2 id="ranking-h" className="pf-h">{W.state === 'done' ? 'The results' : 'The ranking'}</h2>
        <p className="pf-lede">{W.state === 'next' ? (W.publicAt <= W.x.start ? `Entries and votes open at ${hhmm(W.x.start + W.off)} local.` : `Entries show up here from ${hhmm(W.x.start + W.off)} local. Voting opens at ${hhmm(W.publicAt + W.off)}.`) : W.state === 'done' ? (W.unplaced ? `By votes. The top ${EVENT.finalists} pitch, and the judges set 1st, 2nd and 3rd.` : `1st, 2nd and 3rd as the judges set them, then the rest by votes.`)
          : `The top ${EVENT.finalists} by votes ${toFinal()}. Scouts vote too, and each of their votes counts ${W.scoutWeight}. Voting closes at ${hhmm(W.x.end + W.off)} local.`}</p>
        {rank}
      </div>
      {pylon}
    </section>
    </Moves>
  );
}

/* what is left of this visitor's votes, and a scout's own: said once by the ranking, while voting is open */
function VotesLeft({ W }: { W: CityWorld }) {
  const j = useContext(SideCtx).scout;
  if (!W.voting) return null;
  if (j && j.on) return <p className="oa-vleft" aria-live="polite"><b>Scout</b> {j.left} of {j.budget} votes left, each worth {j.weight}. Put several on one project if it earns them.</p>;
  const pre = j ? <><b>Scout</b> Your scout votes open at {j.from}. </> : null;
  /* everyone else: votes used show on the Your votes tab; an 11th press is refused with the reason in a toast (vote-toast.tsx) */
  return pre ? <p className="oa-vleft">{pre}</p> : null;
}

/* the podium: 1st to 3rd with their pictures large; lead puts 1st large on the left and 2nd and 3rd beside it, row sets
   the three alike. The count, the change in ten minutes and the Vote key stay on each card, so nothing moves away */
function Podium({ mode, rows, W, before, voting, vote, show, pick }: {
  mode: 'lead' | 'row'; rows: Row[]; W: CityWorld; before: Map<number, number>; voting: boolean; vote: (id: number) => void; show: (r: Row) => void; pick: Ctx['pick'];
}) {
  const done = W.state === 'done', me = useMe(), scout = useContext(SideCtx).scout?.on;
  return (
    <div className="oa-pod" data-mode={mode} role="list" aria-label={done ? (HAS_FINAL ? 'The top 3, in the final' : 'The top 3') : 'The top 3 as it stands'}>
      {rows.map((o, k) => (
        <article key={o.p.id} role="listitem" className="oa-pod-card" data-k={k} data-pick={pick?.id === o.p.id ? '' : undefined}>
          <button type="button" className="oa-pod-pic" onClick={() => show(o)} aria-haspopup="dialog" aria-label={'Open ' + o.p.name}><Thumb p={o.p} cls="oa-pod-img" /></button>
          <div className="oa-pod-body">
            <p className="oa-pod-place">{W.unplaced ? 'Top 3' : ord(o.rank)}{o.mine ? <i aria-hidden="true"> [+]</i> : null}</p>
            <h3 className="oa-pod-n"><button type="button" onClick={() => show(o)} aria-haspopup="dialog">{o.p.name}</button></h3>
            <p className="oa-pod-h">@{o.p.handle}</p>
            <div className="oa-pod-foot">
              <p className="oa-pod-v"><span className="oa-tab">{o.votes ?? o.v}</span> votes{voting ? <Delta now={o.v} before={before.get(o.p.id)} hidden={false} /> : null}</p>
              {voting && scout && !isYours(W, o, me) ? <ScoutStep o={o} /> : voting ? (isYours(W, o, me) ? <button type="button" className="oa-vote" disabled title={'Your own project: you cannot vote for it'} aria-label={'Vote for ' + o.p.name + ', your own project'}>Vote</button> : <Toggle className="oa-vote" pressed={o.mine > 0} onPressedChange={() => vote(o.p.id)} aria-label={'Vote for ' + o.p.name}>{o.mine ? 'Voted' : 'Vote'}</Toggle>) : null}
            </div>
          </div>
        </article>
      ))}
      <p className="oa-pod-cut" aria-hidden="true">{'The top 3 ' + toFinal(done)}</p>
    </div>
  );
}

function RowLi({ li, o, k, up, tr, isPick, isNew, came, hidden, v10, scale, air, bars, voting, vote, reacts, products, show, need, three, cut, done, yours, glide }: {
  /* glide: the order the rows are in, while it is the ranking's own (not a search or a picked order); a row that changes
     places slides there on the move curve, measured only when this changes */
  glide: string | false;
  li?: React.Ref<HTMLLIElement>; o: Row; k: number; up: number; tr: string; isPick: boolean; isNew: boolean; came: string | null; hidden: boolean; v10: number | undefined; scale: number; air: AirParts; bars: AirCityCfg['bars'];
  voting: boolean; vote: (id: number) => void; reacts?: Reacts; products: string[]; show: (r: Row) => void; need: number | null; three: boolean; cut: 'equator' | 'rule' | null; done?: boolean; yours?: boolean;
}) {
  const joined = FAMILY.voteBox === 'joined', scout = useContext(SideCtx).scout?.on && voting && !yours;
  const count = <Count v={hidden ? null : o.votes ?? o.v} hidden={hidden} />;
  /* joined: the count and the Vote key are one box at the far right (count over key, a fixed width); your vote fills it */
  const box = joined
    ? (scout ? <ScoutStep o={o} box count={count} />
      : voting && !yours
      ? <Toggle className="oa-vb" pressed={o.mine > 0} onPressedChange={() => vote(o.p.id)} aria-label={'Vote for ' + o.p.name}>{count}<span className="oa-vb-k oa-kw" aria-hidden="true"><span data-on={o.mine ? undefined : ''}>Vote</span><span data-on={o.mine ? '' : undefined}>Voted</span></span></Toggle>
      : voting && yours
        ? <button type="button" className="oa-vb" disabled title={'Your own project: you cannot vote for it'} aria-label={'Vote for ' + o.p.name + ', your own project'}>{count}<span className="oa-vb-k" aria-hidden="true">Vote</span></button>
        : <span className="oa-vb" data-still="">{count}<span className="oa-vb-k" aria-hidden="true">votes</span></span>)
    : null;
  return (
    <>
      <m.li ref={li} layout={glide ? 'position' : false} layoutDependency={glide} transition={rootTimes().move} className="oa-row" data-box={joined ? '' : undefined} data-pick={isPick ? '' : undefined} style={{ ['--up' as string]: up, ['--k' as string]: k } as CSSProperties}>
        <span className="oa-trail" aria-hidden="true">{tr || ' '}</span>
        <span className="oa-place">{came ? <span className="oa-came" title="Came in at">{came}{isNew ? <span className="sr-only">, new</span> : null}{o.mine ? <><i aria-hidden="true">[+]</i><span className="sr-only">, your vote</span></> : null}</span> : isNew ? <span className="oa-new">New</span> : <>{ord(o.rank).padStart(4, ' ')}{o.mine ? <><i aria-hidden="true">[+]</i><span className="sr-only">, your vote</span></> : three ? <span className="sr-only">, in the final</span> : null}</>}</span>
        <Thumb p={o.p} cls="oa-pic" />
        <span className="oa-row-n">
          <button type="button" onClick={() => show(o)} aria-haspopup="dialog" title={o.p.name}><Fav p={o.p} />{o.p.name}</button>
          {o.p.pitch ? <span className="oa-row-p">{o.p.pitch}</span> : null}
          <span className="oa-row-m">@{o.p.handle}{products.length ? <span className="oa-row-s"><span aria-hidden="true">{'\u00a0· '}</span><span className="sr-only">, uses </span>{tagLine(products)}</span> : null}</span>
          {need ? <span className="oa-need">{need} vote{need === 1 ? '' : 's'} to the final</span> : null}
        </span>
        {reacts ? <RowReacts o={o} r={reacts} label={o.p.name} own={yours} /> : null}
        <Bar v={o.v} scale={scale} cells={air.barCells} mode={bars} dim={hidden} />
        {joined ? null : count}
        {voting ? <Delta now={o.v} before={v10} hidden={hidden} /> : <span className="oa-d" />}
        {joined ? box : scout ? <ScoutStep o={o} /> : voting && yours ? <button type="button" className="oa-vote" disabled title={'Your own project: you cannot vote for it'} aria-label={'Vote for ' + o.p.name + ', your own project'}>Vote</button> : voting ? <Toggle className="oa-vote" pressed={o.mine > 0} onPressedChange={() => vote(o.p.id)} aria-label={'Vote for ' + o.p.name}>{o.mine ? 'Voted' : 'Vote'}</Toggle> : <span />}
      </m.li>
      {cut ? <li className="oa-cut" aria-hidden="true">{cut === 'equator' ? 'The top 3 ' + toFinal(done) : ''}</li> : null}
    </>
  );
}

/* ---------- the project sheet: the sheet art's pass (place and city code), its own address ---------- */
/* The project sheet. Rules, in every look: the name once, then one line of who, where and when; the pitch once; the vote
   and its count as one key with the place beside it (or when counts show, or when voting opens); the demo and the code
   as links; reactions as the kinds given so far and a key to add one; the Supabase parts it uses as one quiet line.
   Nothing is said twice. The look (saved/sheet.config.json, project): poster (its picture is the stub), ticket (the
   globe stub, the place large in the body) or compact (no stub, a small picture beside the name). */
export function passFrame(look: ProjectLook, o: Row, W: CityWorld): { art?: ArtSubject; cover?: ReactNode } {
  if (look === 'poster') return { cover: <Clip o={o} fill /> };
  if (look === 'ticket') return { art: { city: W.city.id } };
  return {};
}
function ProjectPass({ W, open, close, vote, hidden, reacts }: Ctx & { hidden: boolean }) {
  const look = useArtLook().project;
  if (!open) return null;
  const o = W.ranked.find((r) => r.p.id === open.p.id) ?? open;
  return (
    <Sheet wide label={W.city.name} {...passFrame(look, o, W)} onDone={close}>
      <PassBody o={o} W={W} vote={vote} hidden={hidden} reacts={reacts} look={look} />
    </Sheet>
  );
}
/* the same sheet over the home: a project pressed in the hero opens here, with a way on to its city's ranking */
export function HomePass({ W, o, close, vote, reacts, cityHref }: { W: CityWorld; o: Row; close: () => void; vote: (id: number) => void; reacts?: Reacts; cityHref: string }) {
  const look = useArtLook().project, hidden = modelHidden(W).hidden, live = W.ranked.find((r) => r.p.id === o.p.id) ?? o;
  return (
    <Sheet wide label={W.city.name} {...passFrame(look, live, W)} onDone={close}>
      <PassBody o={live} W={W} vote={vote} hidden={hidden} reacts={reacts} look={look} more={{ href: cityHref, words: 'All of ' + W.city.name }} />
    </Sheet>
  );
}
export function PassBody({ o, W, vote, hidden, reacts, more, look = 'poster' }: { o: Row; W: CityWorld; vote: (id: number) => void; hidden: boolean; reacts?: Reacts; more?: { href: string; words: string }; look?: ProjectLook }) {
  const id = useSheetId(), [copied, setCopied] = useState<null | boolean>(null), tm = useRef(0), products = productsOf(o, reacts), me = useMe(), own = isYours(W, o, me);
  useEffect(() => () => window.clearTimeout(tm.current), []);
  /* once yours, yours while the sheet is open: after a delete it still says so */
  const [mine, setMine] = useState(false);
  if (own && !mine && me?.entry) setMine(true);
  /* yours, and deleted while the sheet is open: nothing left to vote on or react to */
  const gone = mine && !own;
  const copy = () => {
    const after = (ok: boolean) => { setCopied(ok); window.clearTimeout(tm.current); tm.current = window.setTimeout(() => setCopied(null), 1600); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(() => after(true), () => after(fallbackCopy(link)));
    else after(fallbackCopy(link));
  };
  const link = typeof location !== 'undefined' ? location.origin + routes.project(W.city.id, slugOf(o.p)) : '';
  const head = <>
    <h2 id={id ? id + '-h' : undefined} className={FM_H + ' oa-pass-h'} tabIndex={-1}><Fav p={o.p} />{o.p.name}</h2>
    <p className="oa-by">by @{o.p.handle}{look === 'compact' ? '' : ' · ' + W.city.name} · in at <span className="oa-tab">{hhmm(o.arrive + W.off)}</span></p>
  </>;
  return (
    <div className="oa-pass" data-look={look}>
      {look === 'compact' ? <div className="oa-pass-top"><Clip o={o} small />{<div>{head}</div>}</div> : head}
      {o.p.pitch ? <p className={FM_P + ' oa-pass-p'}>{o.p.pitch}</p> : null}
      {look === 'ticket' ? <Clip o={o} /> : null}
      {gone ? null : <PassVote o={o} W={W} vote={vote} hidden={hidden} big={look === 'ticket'} />}
      <div className="oa-pass-links">
        {o.p.demo ? <a className="oa-link" href={withScheme(o.p.demo)} target="_blank" rel="noopener">Open the demo<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a> : null}
        {o.p.repo ? <a className="oa-link" href={withScheme(o.p.repo)} target="_blank" rel="noopener">See the code<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a> : null}
        <button type="button" className="oa-link" aria-live="polite" onClick={copy}>{copied == null ? 'Copy link' : copied ? 'Link copied' : 'Copy failed'}</button>
        {more ? <a className="oa-link" href={at(more.href)}>{more.words}</a> : null}
      </div>
      {reacts && !gone ? <div className="oa-pass-rr"><RowReacts o={o} r={reacts} label={o.p.name} own={own} /></div> : null}
      {products.length ? <p className="oa-built">Built with {productNames(products).join(', ')}</p> : null}
      {mine ? <OwnParts W={W} /> : null}
    </div>
  );
}
/* your own project, opened from the ranking or from See your project: the same sheet as everyone's, then what only you
   do with it (the same as the Your entry sheet): where it stands with the checks, Share and Done, and Delete while
   building is open */
function OwnParts({ W }: { W: CityWorld }) {
  const me = useMe(), forms = useForms(), [gone, setGone] = useState<string | null>(null), said = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (gone) said.current?.focus({ preventScroll: true }); }, [gone]);
  /* deleted: the sheet says so in place of its actions, as the Your entry sheet does */
  if (gone) return (
    <div className="oa-own-gone">
      <p ref={said} className={FM_P} tabIndex={-1} role="status"><b>{gone} is deleted.</b> It’s off the {W.city.name} ranking, and its votes are gone too. You can submit a different project while building is open.</p>
      <div className={FM_DONE}><div className={FM_ACT}><button className="fm-b" type="button" data-close>Done</button></div></div>
    </div>
  );
  const e = me?.entry;
  if (!e) return null;
  const share = () => forms?.share({ name: e.name, pitch: e.pitch, handle: e.handle, city: e.city, cityName: e.cityName, slug: e.slug, picture: e.picture });
  return (
    <>
      {e.check ? <CheckBox c={e.check} /> : null}
      <div className={FM_DONE}><div className={FM_ACT}>
        {forms ? <button className="fm-b g" type="button" data-share onClick={share}>Share</button> : null}
        <button className="fm-b" type="button" data-close>Done</button>
      </div></div>
      {W.state === 'build' ? <DeleteEntry name={e.name} cityName={W.city.name} onDeleted={() => setGone(e.name)} /> : null}
    </>
  );
}
/* the vote and its count as one key, the place beside it; before voting opens and after it closes, one line instead */
function PassVote({ o, W, vote, hidden, big }: { o: Row; W: CityWorld; vote: (id: number) => void; hidden: boolean; big?: boolean }) {
  const gate = useGate(W), me = useMe(), n = W.ranked.length, votes = hidden || o.votes == null ? null : o.votes, scout = useContext(SideCtx).scout;
  const place = hidden ? null : o.rank;
  /* the top 3 before the hosts set their places: no place said */
  const unset = !!W.unplaced && !!place && place <= EVENT.finalists;
  const side = hidden ? (W.showAt != null ? countsIn(W.showAt, W.now) : 'Counts hidden') : place ? ord(place) + ' of ' + n : '';
  const closed = W.state === 'done';
  const said = big && place && !hidden;
  const line = closed && said ? (place! <= EVENT.finalists ? (HAS_FINAL ? 'In the final' : 'Top 3') : 'Final') + (votes != null ? ' · ' + votes + (votes === 1 ? ' vote' : ' votes') : '')
    : closed ? (place ? (place <= EVENT.finalists ? (HAS_FINAL ? 'In the final' : 'Top 3') + (unset ? ', places after the demos' : ' · ' + ord(place) + ' of ' + n) : 'Final · ' + ord(place) + ' of ' + n) + (votes != null ? ' · ' + votes + (votes === 1 ? ' vote' : ' votes') : '') : 'Voting has closed')
    : !gate.can ? 'Voting opens at ' + gate.from : '';
  return (
    <div className="oa-pv-row" data-big={big ? '' : undefined}>
      {big && place && !hidden && !unset ? <p className="oa-pv-big"><b className="oa-tab">{ord(place)}</b><span>of {n} in {W.city.name}</span></p> : null}
      {gate.can && isYours(W, o, me) ? <>
        <button type="button" className="oa-pv" disabled title={'Your own project: you cannot vote for it'} aria-label={'Vote for ' + o.p.name + ', your own project'}>
          <span aria-hidden="true">Vote</span>{votes != null ? <span className="oa-pv-n oa-tab" aria-hidden="true">{votes}</span> : null}
        </button>
        <span className="oa-pv-side">Your project{side ? ' · ' + side : ''}</span>
      </> : gate.can && scout?.on ? <>
        <ScoutStep o={o} />
        <span className="oa-pv-side">{votes != null ? votes + (votes === 1 ? ' vote' : ' votes') + ' · ' : ''}{scout.left} of {scout.budget} scout votes left, each worth {scout.weight}</span>
      </> : gate.can ? <>
        <Toggle className="oa-pv" pressed={o.mine > 0} onPressedChange={() => vote(o.p.id)} aria-label={'Vote for ' + o.p.name + (votes != null ? ', ' + votes + ' votes' : '')}>
          <span className="oa-kw" aria-hidden="true"><span data-on={o.mine ? undefined : ''}>Vote</span><span data-on={o.mine ? '' : undefined}>Voted</span></span>{votes != null ? <span className="oa-pv-n oa-tab" aria-hidden="true">{votes}</span> : null}
        </Toggle>
        {big && place && !hidden ? null : side ? <span className="oa-pv-side">{side}</span> : null}
      </> : <p className="oa-pv-side">{line}</p>}
    </div>
  );
}

/* ---------- what the capture read from the demo page: its icon, the scroll clip, the Supabase products ---------- */
/* the products: the capture's on a live day; the sample day seeds some */
const productsOf = (o: Row, r?: Reacts): string[] => (r?.sample ? sampleProducts(o.p.id) : o.p.products ?? []);
/* the page's own icon beside its name; nothing when there is none (the name alone reads fine) */
export function Fav({ p }: { p: Row['p'] }) {
  // eslint-disable-next-line @next/next/no-img-element -- a 64 px icon from our bucket
  return p.favicon ? <img className="oa-fav" src={p.favicon} alt="" width={16} height={16} loading="lazy" /> : null;
}
/* a picture that plays its clip while a mouse is over the thing it belongs to (its ranking row, the podium picture, the
   leading line): the still stays underneath and the clip fades in over it once it plays; leaving puts the still back.
   No clip, a touch screen or reduced motion: the picture alone (a tap opens the sheet, where the clip has its key). */
const HOST = '.oa-row, .oa-pod-pic, .oa-face-lead, .oa-tw-row, .oa-tw-in li';
export function Thumb({ p, cls }: { p: Row['p']; cls: string }) {
  const box = useRef<HTMLSpanElement>(null), vid = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false);
  useEffect(() => {
    const host = box.current?.closest<HTMLElement>(HOST), v = vid.current;
    if (!host || !v || !p.clip) return;
    const fine = matchMedia('(hover: hover) and (pointer: fine)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
    const enter = (e: PointerEvent) => { if (e.pointerType !== 'mouse' || !fine.matches || calm.matches) return; v.preload = 'auto'; v.play().then(() => setOn(true), () => {}); };
    const leave = () => { v.pause(); v.currentTime = 0; setOn(false); };
    host.addEventListener('pointerenter', enter); host.addEventListener('pointerleave', leave);
    return () => { host.removeEventListener('pointerenter', enter); host.removeEventListener('pointerleave', leave); };
  }, [p.clip]);
  if (!p.clip) return <Picture p={p} cls={cls} />;
  return (
    <span ref={box} className={cls + ' oa-thumb'} data-on={on ? '' : undefined}>
      <Picture p={p} cls="oa-thumb-img" />
      <video ref={vid} src={p.clip} muted loop playsInline preload="none" tabIndex={-1} aria-hidden="true" />
    </span>
  );
}
/* the clip: the page scrolled top to bottom, shown as its still until asked for. A mouse plays it on hover and leaving
   puts the still back; a tap, Enter or Space plays and stops it (the only way under reduced motion, which never plays on
   hover). No clip: the picture alone. */
export function Clip({ o, fill, small }: { o: Pick<Row, 'p'>; fill?: boolean; small?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false);
  const cls = fill ? ' is-fill' : small ? ' is-small' : '';
  if (!o.p.clip) return <span className={'oa-pass-pic' + cls}><Picture p={o.p} cls="oa-pass-img" /></span>;
  const play = () => { const v = ref.current; if (v) v.play().then(() => setOn(true), () => setOn(false)); };
  const stop = () => { const v = ref.current; if (v) { v.pause(); v.currentTime = 0; } setOn(false); };
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <button type="button" className={'oa-clip' + cls} aria-pressed={on} data-on={on ? '' : undefined}
      aria-label={'Play the scroll-through of ' + o.p.name}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !calm()) play(); }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') stop(); }}
      onClick={(e) => { if (e.detail && !calm() && on && matchMedia('(hover: hover)').matches) return; if (on) stop(); else play(); }}>
      <video ref={ref} src={o.p.image ? o.p.clip : o.p.clip + '#t=0.1'} poster={o.p.image} muted loop playsInline preload="metadata" tabIndex={-1} aria-hidden="true" />
      <span className="oa-clip-tag" aria-hidden="true"><span className="oa-clip-g">{on ? '■' : '▶'}</span><span className="oa-clip-hover">Hover to play</span><span className="oa-clip-tap">{on ? 'Stop' : 'Play'}</span></span>
    </button>
  );
}
