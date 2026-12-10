'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { WheelCfg } from '@/components/wheel/config';
import type { WheelEngine, WheelFlow } from '@/components/wheel/engine';
import { AIR_VERBS, HERO, Wheel, type WheelFact } from '@/components/wheel/wheel';
import type { WheelStatus } from '@/components/wheel/click';
import { useSecond, type DayClock } from '@/components/board/clock';
import { usePref } from '@/components/board/prefs';
import { useReduced } from '@/components/shared/motion';
import type { HomeCity, HomeWorld } from '@/lib/home';
import type { CityWorld, Row } from '@/lib/city';
import { ago, featured, justIn } from '@/lib/broadcast';
import { JustInRail, OnAirCard, Tower, type TowerCfg } from './tower';
import { Ledger } from './ledger';
import { EVENT, citiesLine } from '@/lib/day-data';
import { CODE, PLACE } from '@/lib/places';
import { hhmm } from '@/lib/format';
import { zoneText } from '@/components/preview/facts';
import { dayEvents, deskStart, deskStep, onAir, stubWord, type AirEvent, type AirKind, type DirectorCfg } from './director';
import { AnimatePresence, m } from 'motion/react';
import { Moves, Said, rootTimes } from '@/components/shared/moves';
import './on-air.css';

/* The home on the day: the preview's wheel, on air (live plan, "Wheel on air"). A director (director.ts) picks one
   event at a time, holds it, and turns the wheel to its city; the ticket is the lower third (the city, its local time,
   its state, and what to do there); the words over it say what just happened. Only the visitor's own hand (a drag, the
   mouse wheel over a name, a key, a press on a name or on a city in the card) takes the wheel: the words then follow
   the city they turned to, a chip names the city on air, and the broadcast takes the wheel back 20 s after the last
   touch. A turn the visitor did not make never counts as theirs: the wheel is sent back to the city on air. */

const STATUS: Record<HomeCity['state'], WheelStatus> = { next: 'soon', build: 'open', vote: 'open', done: 'sold' };
const RESUME_MS = 20000;
/* when the visitor last touched the hero (read only in handlers and timers) */
const stamp = () => Date.now();
/* hh:mm:ss; a wait over a day (only an admin sees the day pages that early) leads with its days */
const hms = (s: number) => {
  const t = Math.max(0, Math.floor(s)), d = Math.floor(t / 86400);
  return (d ? d + 'd ' : '') + [Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60].map((n) => String(n).padStart(2, '0')).join(':');
};

export function OnAir({ W, clock, first, href, wheel, director, mine, submitIn, onShown, onEvent, pin, tower, hold = false }: {
  W: HomeWorld; clock: DayClock; first: number; href: (id: string) => string; wheel: WheelCfg; director: DirectorCfg; mine?: string | null; submitIn?: string | null;
  /* the city the wheel shows (its ticket's), so the header's action can act on the same one */
  onShown?: (i: number) => void;
  /* the admin: what is on air (for the panel), and an event held on air (the panel's scenes) */
  onEvent?: (e: AirEvent) => void; pin?: { kind: AirKind; i: number; at: number } | null;
  /* the page holds what is on air (a project sheet is open over the hero) */
  hold?: boolean;
  /* the tower layout (broadcast-plan.md): every city's world now, the city on air ten minutes ago (the chart's +N), the
     knobs, and the link to a project's page. Without it, the wheel alone (today's) */
  tower?: { worlds: CityWorld[]; ago10: CityWorld | null; cfg: TowerCfg; link: (city: string, o: Row) => string; column: boolean;
    /* a project pressed in the hero opens over it (the home's project sheet), not on its city's page */
    open?: (city: string, o: Row) => void;
    /* where the facts sit: a column beside the wheel (tower), under the ticket (ledger), or over the globe (float); the last two keep the wheel full width and put Just in on a band at the foot */
    mode?: 'tower' | 'ledger' | 'float'; lRows?: number } | null;
}) {
  const sec = useSecond(clock, first), rm = useReduced();
  const events = useMemo(() => dayEvents(W), [W]);
  const held = pin ? (pin.kind === 'next' || pin.kind === 'now' || pin.kind === 'final' || pin.kind === 'stand' ? onAir(W, [], sec, director).e : events.find((v) => v.kind === pin.kind && v.i === pin.i && v.at === pin.at)) : null;
  /* while focus is in the hero (a keyboard on its links) or the page holds it, what is on air stays put: nothing the
     focus is on is replaced under it, and the broadcast can be stopped from the keyboard. It moves on when focus leaves */
  const [focusIn, setFocusIn] = useState(false);
  const focusRef = useRef(false), moreRef = useRef(false);
  useEffect(() => { focusRef.current = focusIn; });
  /* a mouse resting on the words or the card holds them too, so nothing is swapped under the pointer */
  const [hoverIn, setHoverIn] = useState(false);
  const still = focusIn || hold || hoverIn;
  /* the desk (director.ts) moves on once a second of the broadcast's clock */
  const [desk, setDesk] = useState(() => deskStart(W, events, sec, director));
  if (desk.sec !== sec) setDesk(deskStep(desk, W, events, sec, director, still));
  const air = { e: held ?? desk.e }, late = !held && desk.late, target = air.e.i;
  const [paused, setPaused] = useState(false), [cur, setCur] = useState<number | null>(null), [moreAt, setMoreAt] = useState<number | null>(null);
  const pausedRef = useRef(false);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  /* the broadcast takes the wheel back by itself: 20 s after the visitor's last touch, unless they are reading (focus in the
     hero, or the top 10 open). A press on a city, a drag, the wheel or a key is a touch */
  const touched = useRef(0), headRef = useRef<HTMLHeadingElement>(null);
  const touch = () => { touched.current = stamp(); };
  /* paused: the words follow the city the visitor turned to: its news if it has any from the last few minutes, else where
     it stands (an entry from an hour ago is not "just entered") */
  const browsing = paused && cur != null && cur !== target;
  const fresh = browsing ? [...events].reverse().find((v) => v.i === cur && v.kind !== 'pick' && v.at > W.now - director.recent) : undefined;
  const own: AirEvent | null = browsing ? fresh ?? { kind: W.cs[cur].state === 'next' ? 'next' : 'stand', i: cur, at: -1, text: '' } : null;
  const e = own ?? air.e;
  const eng = useRef<WheelEngine | null>(null);
  const [startAt] = useState(target);
  /* the wheel's clicks follow the visitor's Sound and Screen switches */
  const [snd] = usePref('sound'), [scr] = usePref('screen');
  const wcfg = useMemo(() => (snd && scr ? wheel : { ...wheel, sound: 0 }), [wheel, snd, scr]);

  /* what to do in a city, as the ticket's link says it: the words end on the city's name, so the name is the wheel's */
  const cities: WheelFact[] = useMemo(() => W.cs.map((x) => {
    const [lat, lon] = PLACE[x.id], o = x.city.offset, live = x.state === 'build' || x.state === 'vote';
    const early = live && x.publicAt != null && W.now < x.publicAt && mine !== x.id;
    /* a builder's own city while it builds: Submit, and the link opens the submit form on its page */
    const sub = x.state === 'build' && submitIn === x.id;
    const words = (sub ? AIR_VERBS.submit : live ? (early ? AIR_VERBS.live : AIR_VERBS.vote) : x.state === 'next' ? AIR_VERBS.next : AIR_VERBS.done) + ' ' + x.name;
    return { id: x.id, name: x.name, code: CODE[x.id], lat, lon, status: STATUS[x.state], label: stubWord(x), words, action: words,
      /* before the host starts the clock only the doors are known (building starts at the host's word, so no end yet) */
      session: x.state === 'next' ? `doors ${hhmm((x.doors ?? x.start) + o)} ${zoneText(o / 60)}` : `${hhmm(x.start + o)}–${hhmm(x.end + o)} ${zoneText(o / 60)}`, count: '', href: href(x.id) + (sub ? '#submit' : ''), opens: undefined };
  }), [W, href, mine, submitIn]);

  /* a turn the director did not ask for (a drag, the mouse wheel, a key) is the visitor's: the director pauses */
  const targetRef = useRef(target);
  useEffect(() => { targetRef.current = target; }, [target]);
  const shown = cur ?? target;
  /* the top 10 is open for one city: turning to another closes it, so a new card starts at its own height */
  const more = moreAt === shown, setMore = (v: boolean) => setMoreAt(v ? shown : null);
  useEffect(() => { moreRef.current = more; });
  useEffect(() => { onShown?.(shown); }, [shown, onShown]);
  useEffect(() => { onEvent?.(e); }, [e, onEvent]);
  /* the director turns the wheel to the city on air, once a hold, while the visitor has not taken it */
  useEffect(() => { if (!paused) eng.current?.go(target, true); }, [target, paused]);
  const take = () => { touch(); pausedRef.current = true; if (!paused) setPaused(true); };
  /* back to the city on air. From the chip, the focus goes to the headline (the chip is gone); by itself, it moves no focus */
  const back = (chip = false) => {
    pausedRef.current = false; setPaused(false); setMoreAt(null); eng.current?.go(targetRef.current, true);
    if (chip) headRef.current?.focus({ preventScroll: true });
  };
  /* a press on a city in the card turns the wheel there: the visitor's turn, as a drag is; the city on air hands it back */
  const turn = (i: number) => { if (i === targetRef.current) { back(); return; } take(); setCur(i); eng.current?.go(i, true); };
  /* the wheel came to a city: the visitor's turn takes the wheel; any other turn away from the city on air (a wheel made
     again, a stray event) is not theirs, and the wheel goes back */
  const lastCity = useRef<number | null>(null);
  const onCity = (i: number, hand: boolean) => {
    setCur(i);
    /* the wheel says its city again when its list is refreshed (each minute of the day): only a new city is a turn */
    const again = lastCity.current === i; lastCity.current = i;
    if (again) return;
    /* turned by hand onto the city on air: the broadcast has the wheel again */
    if (i === targetRef.current) { if (hand && pausedRef.current) back(); return; }
    if (hand) take();
    else if (!pausedRef.current) eng.current?.go(targetRef.current, true);
  };
  useEffect(() => {
    if (!paused) return;
    touch();
    const id = window.setInterval(() => { if (Date.now() - touched.current > RESUME_MS && !focusRef.current && !moreRef.current) back(); }, 1000);
    return () => window.clearInterval(id);
  }, [paused]);

  const flow: WheelFlow = useMemo(() => ({ fixed: false, peek: 0, globe: 'leaves', dockEnd: 0, turn: 0, dock: () => null, shown: () => false }), []);
  /* the last five minutes of a city, in seconds (null before them): its code on the strip and its card count down */
  const close5 = (c: HomeCity) => { const s = Math.ceil(c.end * 60 - sec); return s > 0 && s <= 300 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : null; };
  const x = W.cs[e.i];
  /* the program: the project the event on air names, in its city's world, while the event is about a project */
  const Wt = tower ? tower.worlds[e.i] ?? null : null;
  /* a city the visitor turned to with no news still puts a project under the words: its 1st once closed, its leader once
     counts show, else what came in last */
  const standProg = (): Row | null => {
    if (!Wt || Wt.state === 'next') return null;
    if (Wt.state === 'done' || (!Wt.hidden && Wt.votesOn)) return Wt.ranked[0] ?? null;
    return Wt.arrived.filter((o) => o.arrive <= Wt.now).sort((a, b) => b.arrive - a.arrive)[0] ?? null;
  };
  const prog = !tower ? null : e.kind === 'stand' ? standProg() : e.kind === 'last' ? standProg() : (e.kind === 'entry' || e.kind === 'lead' || e.kind === 'counts' || e.kind === 'close' || e.kind === 'pick') ? featured(Wt, e.who) : null;
  const left = (c: HomeCity) => Math.max(0, Math.ceil(c.end - sec / 60));
  /* quiet while a city is live: who is live and when the first of them closes, then what came in last, from any city */
  const liveWords = (() => {
    const L = [...W.live].sort((a, b) => a.end - b.end || a.i - b.i);
    if (!L.length) return '';
    const last = tower ? justIn(tower.worlds, 1)[0] : null;
    const when = last ? ago(W.now, last.at) : '';
    const latest = last ? ` Latest: ${last.o.p.name}, ${when === 'now' ? 'just now' : when + ' ago'}.` : '';
    if (L.length === 1) return `${L[0].name} is live, ${left(L[0])} min left.` + latest;
    const byPlace = [...L].sort((a, b) => a.i - b.i), names = L.length > 3 ? L.length + ' cities' : byPlace.slice(0, -1).map((c) => c.name).join(', ') + ' and ' + byPlace[L.length - 1].name;
    return `${names} are live. ${L[0].name} closes in ${left(L[0])} min.` + latest;
  })();
  /* where one city stands, said plainly: for a city the visitor turned to with no news, and for the next to open */
  const standWords = (c: HomeCity) => {
    /* held: the doors have passed and the host has not started the clock, so there is no minute to count down to */
    if (c.state === 'next') return c.held ? `Doors are open in ${c.name}. Building starts soon.` : `${c.name} opens in ${hms(c.start * 60 - sec)}.`;
    const Wc = tower?.worlds[c.i] ?? null;
    if (c.state === 'done') { const f = Wc?.ranked[0] ?? null; return f ? (c.unplaced ? `${c.name} has closed. The judges pick the winner after the demos.` : `${c.name} has closed. ${f.p.name} is 1st.`) : `${c.name} has closed.`; }
    const shownCounts = !!Wc && !Wc.hidden && Wc.votesOn, lead = shownCounts ? Wc.ranked[0] : null, n = Wc ? Wc.arrived.filter((o) => o.arrive <= Wc.now).length : 0;
    if (lead && lead.votes) return `${lead.p.name} leads ${c.name} with ${lead.votes}. ${left(c)} min left.`;
    return `${c.name} is live, ${left(c)} min left.` + (n ? ` ${n} ${n === 1 ? 'entry' : 'entries'} in.` : '');
  };
  /* the last five minutes say who leads now, not who led when they began (the card under them shows the live order) */
  const lastWords = () => { const Wc = tower?.worlds[e.i] ?? null, lead = Wc && !Wc.hidden && Wc.votesOn ? Wc.ranked[0] : null;
    return `Last five minutes in ${x.name}.` + (lead && lead.votes ? ` ${lead.p.name} leads with ${lead.votes}.` : ''); };
  /* the counts and a new lead stay on air for minutes: they say the count as it is now, never the one from when they came */
  const leadWords = () => { const Wc = tower?.worlds[e.i] ?? null, l = Wc && !Wc.hidden && Wc.votesOn ? Wc.ranked[0] : null;
    if (!l || !l.votes) return null;
    return e.kind === 'counts' ? `The counts are in: ${l.p.name} leads ${x.name} with ${l.votes}.`
      : l.p.name === e.who ? `${l.p.name} takes the lead in ${x.name}, with ${l.votes}.` : `${l.p.name} leads ${x.name} with ${l.votes}.`; };
  const liveLead = (e.kind === 'counts' || e.kind === 'lead') && x && x.state !== 'done' ? leadWords() : null;
  const words = (e.kind === 'stand' || e.kind === 'next') && x ? standWords(x) : e.kind === 'last' && x && x.state !== 'done' ? lastWords() : e.kind === 'now' && liveWords ? liveWords : liveLead ?? (late && !own ? 'Earlier: ' : '') + e.text;
  /* a city not open yet reads as its name, then a line for the countdown: the name fills the room above the ticket, and
     the ticking seconds (fixed-width figures) can never rewrap the line */
  const soon = !!x && x.state === 'next' && !x.held && (e.kind === 'next' || e.kind === 'stand');
  /* a new entry reads as two lines: where it came in, then its name */
  const cut = e.kind === 'entry' && words.endsWith(e.text) ? e.text.indexOf(': ') : -1;
  const said = soon && x ? <>{x.name}<br />opens in <span className="oa-air-t">{hms(x.start * 60 - sec)}</span>.</>
    : cut > 0 ? <>{words.slice(0, words.length - e.text.length)}{e.text.slice(0, cut + 1)}<br />{e.text.slice(cut + 2)}</> : words;
  /* measured again only when the words change, not each second of a countdown */
  const fitKey = soon && x ? 'soon:' + x.id : words;
  /* the headline keeps two lines: one that would take three is set a step smaller, measured before it paints, so the words
     above it never move between events */
  const fitRef = useRef<HTMLSpanElement>(null);
  /* the words of the moment on air: the new ones take the ref, the old ones keep fading out without taking it back */
  const keepFit = (el: HTMLSpanElement | null) => { if (el) fitRef.current = el; };
  /* the moment that ends leaves before the next settles (a cross-fade, as a lower third does), quicker than it came */
  /* (the words come in over --dur-slide, so they leave in 70% of it, on the exit curve) */
  const leave = (() => { const t = rootTimes(); return { opacity: 0, y: -4, transition: { ...t.exit, duration: (t.move.duration ?? 0.24) * 0.7 } }; })();
  useLayoutEffect(() => {
    const el = fitRef.current;
    if (!el) return;
    el.removeAttribute('data-fit');
    for (const step of ['1', '2']) {
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 1;
      if (el.offsetHeight <= lh * 2 + 1) break;
      el.setAttribute('data-fit', step);
    }
  }, [fitKey]);
  const lead = (
    <div className="oa-air-lead" onPointerEnter={(ev) => { if (ev.pointerType === 'mouse') setHoverIn(true); }} onPointerLeave={() => setHoverIn(false)}>
      <p className="oa-air-bug" data-paused={W.live.length ? undefined : ''}>
        {/* Live only while a city is: before the first opens and between cities the broadcast waits for the next */}
        {W.picked ? 'Picked' : W.allDone ? 'The final' : W.live.length ? 'Live' : 'Up next'}
        {/* the score strip: every live city, east to west, with its minute (or, in its last five, the time left); a press turns
            the wheel there, the city on air is lit */}
        {W.live.length ? <span className="oa-strip" role="group" aria-label="Live cities">{[...W.live].sort((a, b) => a.i - b.i).map((c) => {
          const end = close5(c), m = Math.max(0, Math.floor(sec / 60 - c.start));
          return <button key={c.id} type="button" className="oa-strip-c" data-on={c.i === target ? '' : undefined} data-at={browsing && c.i === cur ? '' : undefined} data-end={end ? '' : undefined}
            aria-label={`${c.name}, ${end ? end + ' left' : 'minute ' + m}${c.i === target ? ', on air' : ''}`} onClick={() => turn(c.i)}>
            <b>{CODE[c.id]}</b> <span className="oa-air-t">{end ?? m + '′'}</span></button>;
        })}</span> : null}
        {/* with cities live the strip says which is on air (underlined) and takes the wheel back; the chip is for the rest of the day */}
        {browsing && !W.allDone && !W.live.length ? <button type="button" className="oa-air-back" onClick={() => back(true)}><span className="oa-bk-k">On air</span> <span className="oa-bk-n">{W.cs[target].name}</span><span className="oa-bk-c">{CODE[W.cs[target].id]}</span> ↩</button> : null}
      </p>
      <h1 id="oa-h" ref={headRef} tabIndex={-1}><span className="sr-only">{EVENT.name}, live: </span><AnimatePresence mode="popLayout" initial={false}><m.span key={e.kind + e.i + e.at} ref={keepFit} className="oa-air-words" data-kind={e.kind} data-soon={soon ? '' : undefined} exit={leave}><Said>{said}</Said></m.span></AnimatePresence></h1>
      {/* with the furniture up, the program keeps its slot when no project is on air (rule R7) */}
      {(() => { const card = prog && Wt ? <m.div key={e.kind + e.i + e.at} className="oa-card-go" exit={leave}><OnAirCard o={prog} W={Wt} link={tower!.link(Wt.city.id, prog)} open={tower!.open ? () => tower!.open!(Wt.city.id, prog) : undefined} clip={!!tower!.cfg.clip} /></m.div> : null;
        const go = <AnimatePresence mode="popLayout" initial={false}>{card}</AnimatePresence>;
        return tower?.column ? <div className="oa-card-slot">{go}</div> : go; })()}
    </div>
  );
  const mode = tower?.mode ?? 'tower';
  /* Just in: while a city is live, and for a quarter of an hour after the last entry; not hours of old news after the close */
  const newest = tower ? justIn(tower.worlds, 1)[0] : null;
  const railOn = W.live.length > 0 || (!!newest && W.now - newest.at < 15);
  /* an entry from a city not on air: its name on the wheel blinks (the goal flash); the first read of the page flashes nothing */
  const flashed = useRef<string | null | undefined>(undefined), newKey = newest?.key ?? null, newCity = newest?.city ?? null;
  useEffect(() => {
    const was = flashed.current; flashed.current = newKey;
    if (was === undefined || !newKey || was === newKey) return;
    const i = W.cs.findIndex((c) => c.id === newCity);
    if (i >= 0 && i !== targetRef.current) eng.current?.flash?.(i);
  }, [newKey, newCity, W.cs]);
  const x0 = W.cs[shown];
  const ledger = tower?.column && mode === 'ledger' ? <Ledger worlds={tower.worlds} on={shown} end={x0 ? close5(x0) : null} lit={prog?.p.id ?? null} n={tower.lRows ?? 3} link={tower.link} open={tower.open} more={more} setMore={setMore} pick={turn} /> : null;
  return (
    <Moves>
    <section className="oa-air" aria-labelledby="oa-h" data-rm={rm ? '' : undefined} data-hero={tower?.column ? mode : 'wheel'}
      /* input in the hero only keeps the visitor's turn fresh; the turn itself is taken when the wheel reports a city
         reached by hand (onCity), so a nudge that turns nothing never stops the broadcast */
      onPointerDownCapture={touch}
      onPointerMoveCapture={(ev) => { if (ev.pointerType === 'mouse' && paused) touch(); }}
      onWheelCapture={touch}
      onKeyDownCapture={touch}
      /* a keyboard in the hero holds what is on air. Not the focus the wheel gives itself after a mouse turn (marked quiet,
         so Up and Down go on turning it), nor the headline's after Back: neither is someone reading with the keyboard */
      onFocusCapture={(ev) => { const t = ev.target as HTMLElement; if (t.matches(':focus-visible') && !('quiet' in t.dataset) && t !== headRef.current) setFocusIn(true); }}
      onBlurCapture={(ev) => { const to = ev.relatedTarget as Node | null; if (!to || !ev.currentTarget.contains(to)) setFocusIn(false); }}
      style={{ '--oa-air-hold': director.hold * 1000 + 'ms' } as CSSProperties}>
      <Wheel cities={cities} cfg={wcfg} mark={wheel.mark} engineRef={eng} start={startAt} date={EVENT.date} caption={'The ' + citiesLine(W.cs.length)} lead={lead} hero={HERO} flow={flow} onCity={onCity} foot={ledger} label="Cities on air" />
      {ledger ? <div className="oa-lg-narrow">{ledger}</div> : null}
      {tower?.column && mode === 'float' ? <Tower worlds={tower.worlds} on={shown} W10={tower.ago10} feed={[]} lit={prog?.p.id ?? null} cfg={tower.cfg} clock={clock} first={first} link={tower.link} open={tower.open} float /> : null}
      {tower?.column && mode !== 'tower' && railOn ? <JustInRail feed={justIn(tower.worlds, tower.cfg.feed)} worlds={tower.worlds} on={W.cs[target]?.id} now={tower.worlds[shown]?.now ?? W.now} link={tower.link} open={tower.open} /> : null}
      {tower?.column && mode === 'tower' ? <Tower worlds={tower.worlds} on={shown} W10={tower.ago10} feed={justIn(tower.worlds, tower.cfg.feed)} lit={prog?.p.id ?? null} cfg={tower.cfg} clock={clock} first={first} link={tower.link} open={tower.open} /> : null}
    </section>
    </Moves>
  );
}
