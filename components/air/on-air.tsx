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
import { featured, justIn } from '@/lib/broadcast';
import { JustInRail, Ledger, OnAirCard, Tower, type TowerCfg } from './tower';
import { EVENT } from '@/lib/day-data';
import { CODE, PLACE } from '@/lib/places';
import { hhmm } from '@/lib/format';
import { zoneText } from '@/components/preview/facts';
import { dayEvents, onAir, stubWord, type AirEvent, type AirKind, type DirectorCfg } from './director';
import './on-air.css';

/* The home on the day: the preview's wheel, on air (live plan, "Wheel on air"). A director (director.ts) picks one
   event at a time, holds it, and turns the wheel to its city; the ticket is the lower third (the city, its local time,
   its state, and what to do there); the words over it say what just happened. A drag, a sideways wheel or the arrow
   keys hand the wheel to the visitor: the director pauses (the bug says so) until Back to live. */

const STATUS: Record<HomeCity['state'], WheelStatus> = { next: 'soon', build: 'open', vote: 'open', done: 'sold' };
const hms = (s: number) => { const t = Math.max(0, Math.floor(s)); return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((n) => String(n).padStart(2, '0')).join(':'); };

export function OnAir({ W, clock, first, href, wheel, director, mine, onShown, onEvent, pin, tower, hold = false }: {
  W: HomeWorld; clock: DayClock; first: number; href: (id: string) => string; wheel: WheelCfg; director: DirectorCfg; mine?: string | null;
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
  const held = pin ? (pin.kind === 'next' || pin.kind === 'final' ? onAir(W, [], sec, director).e : events.find((v) => v.kind === pin.kind && v.i === pin.i && v.at === pin.at)) : null;
  const live = held ? { e: held } : onAir(W, events, sec, director);
  /* while focus is in the hero (a keyboard on its links) or the page holds it, what is on air stays put: nothing the
     focus is on is replaced under it, and the broadcast can be stopped from the keyboard. It moves on when focus leaves */
  const [focusIn, setFocusIn] = useState(false), [kept, setKept] = useState<AirEvent | null>(null);
  const still = focusIn || hold;
  if (still && !kept) setKept(live.e);
  else if (!still && kept) setKept(null);
  const air = still && kept ? { e: kept } : live, target = air.e.i;
  const [paused, setPaused] = useState(false), [cur, setCur] = useState<number | null>(null);
  /* paused: the words follow the city the visitor turned to (its newest event, or its state) */
  const own = paused && cur != null && cur !== target ? [...events].reverse().find((v) => v.i === cur && v.kind !== 'pick') ?? { kind: 'next' as const, i: cur, at: W.cs[cur].start, text: '' } : null;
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
    const words = (live ? (early ? AIR_VERBS.live : AIR_VERBS.vote) : x.state === 'next' ? AIR_VERBS.next : AIR_VERBS.done) + ' ' + x.name;
    return { id: x.id, name: x.name, code: CODE[x.id], lat, lon, status: STATUS[x.state], label: stubWord(x), words, action: words,
      session: `${hhmm(x.start + o)}–${hhmm(x.end + o)} ${zoneText(o / 60)}`, count: '', href: href(x.id), opens: undefined };
  }), [W, href, mine]);

  /* a turn the director did not ask for (a drag, the mouse wheel, a key) is the visitor's: the director pauses */
  const targetRef = useRef(target);
  useEffect(() => { targetRef.current = target; }, [target]);
  const shown = cur ?? target;
  useEffect(() => { onShown?.(shown); }, [shown, onShown]);
  useEffect(() => { onEvent?.(e); }, [e, onEvent]);
  /* the director turns the wheel to the city on air, once a hold, while the visitor has not taken it */
  useEffect(() => { if (!paused) eng.current?.go(target, true); }, [target, paused]);
  const take = () => { if (!paused) setPaused(true); };
  const back = () => { setPaused(false); eng.current?.go(target, true); };

  const flow: WheelFlow = useMemo(() => ({ fixed: false, peek: 0, globe: 'leaves', dockEnd: 0, turn: 0, dock: () => null, shown: () => false }), []);
  const building = W.live.length;
  const utc = hhmm(sec / 60);
  const x = W.cs[e.i];
  /* the program: the project the event on air names, in its city's world, while the event is about a project */
  const Wt = tower ? tower.worlds[e.i] ?? null : null;
  const prog = tower && (e.kind === 'entry' || e.kind === 'lead' || e.kind === 'counts' || e.kind === 'close' || e.kind === 'pick') ? featured(Wt, e.who) : null;
  const words = e.kind === 'next' && x ? (x.state === 'next' ? `${x.name} opens in ${hms(x.start * 60 - sec)}.` : `${x.name}: ${stubWord(x).toLowerCase()}.`) : e.text;
  /* the headline keeps two lines: one that would take three is set a step smaller, measured before it paints, so the words
     above it never move between events */
  const fitRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = fitRef.current;
    if (!el) return;
    el.removeAttribute('data-fit');
    for (const step of ['1', '2']) {
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 1;
      if (el.offsetHeight <= lh * 2 + 1) break;
      el.setAttribute('data-fit', step);
    }
  }, [words]);
  const lead = (
    <div className="oa-air-lead">
      <p className="oa-air-bug" data-paused={paused || W.allDone ? '' : undefined}>
        <span className="oa-air-dot" aria-hidden="true" />{paused ? 'Paused' : W.picked ? 'Picked' : W.allDone ? 'The final' : 'Live'} <span className="oa-air-utc">{utc} UTC</span>{building ? <> · {building} building</> : null}
        {paused ? <button type="button" className="oa-air-back" onClick={back}>Back to live</button> : null}
      </p>
      <h1 id="oa-h"><span className="sr-only">{EVENT.name}, live: </span><span key={e.kind + e.i + e.at} ref={fitRef} className="oa-air-words" data-kind={e.kind}>{words}</span></h1>
      {/* with the furniture up, the program keeps its slot when no project is on air (rule R7) */}
      {(() => { const card = prog && Wt ? <OnAirCard key={e.kind + e.i + e.at} o={prog} W={Wt} link={tower!.link(Wt.city.id, prog)} open={tower!.open ? () => tower!.open!(Wt.city.id, prog) : undefined} clip={!!tower!.cfg.clip} /> : null;
        return tower?.column ? <div className="oa-card-slot">{card}</div> : card; })()}
    </div>
  );
  const mode = tower?.mode ?? 'tower';
  const ledger = tower?.column && mode === 'ledger' ? <Ledger worlds={tower.worlds} on={shown} lit={prog?.p.id ?? null} n={tower.lRows ?? 3} link={tower.link} open={tower.open} cityHref={href} /> : null;
  return (
    <section className="oa-air" aria-labelledby="oa-h" data-rm={rm ? '' : undefined} data-hero={tower?.column ? mode : 'wheel'}
      onPointerDownCapture={(ev) => { if ((ev.target as Element).closest('.wh-canvas, .wh-grip')) take(); }}
      onWheelCapture={(ev) => { if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) take(); }}
      onKeyDownCapture={(ev) => { if ((ev.target as Element).closest('.wh-grip') && /^Arrow/.test(ev.key)) take(); }}
      onFocusCapture={(ev) => { if ((ev.target as Element).matches(':focus-visible')) setFocusIn(true); }}
      onBlurCapture={(ev) => { const to = ev.relatedTarget as Node | null; if (!to || !ev.currentTarget.contains(to)) setFocusIn(false); }}
      style={{ '--oa-air-hold': director.hold * 1000 + 'ms' } as CSSProperties}>
      <Wheel cities={cities} cfg={wcfg} mark={wheel.mark} engineRef={eng} start={startAt} date={EVENT.date} caption={`The ${W.cs.length} cities, east to west`} lead={lead} hero={HERO} flow={flow} onCity={(i) => { setCur(i); if (i !== targetRef.current) take(); }} foot={ledger} />
      {ledger ? <div className="oa-lg-narrow">{ledger}</div> : null}
      {tower?.column && mode === 'float' ? <Tower worlds={tower.worlds} on={shown} W10={tower.ago10} feed={[]} lit={prog?.p.id ?? null} cfg={tower.cfg} clock={clock} first={first} link={tower.link} open={tower.open} float /> : null}
      {tower?.column && mode !== 'tower' ? <JustInRail feed={justIn(tower.worlds, tower.cfg.feed)} now={tower.worlds[shown]?.now ?? W.now} link={tower.link} open={tower.open} /> : null}
      {tower?.column && mode === 'tower' ? <Tower worlds={tower.worlds} on={shown} W10={tower.ago10} feed={justIn(tower.worlds, tower.cfg.feed)} lit={prog?.p.id ?? null} cfg={tower.cfg} clock={clock} first={first} link={tower.link} open={tower.open} /> : null}
    </section>
  );
}
