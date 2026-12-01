'use client';
import type { DayClock } from '@/components/board/clock';
import type { CityWorld, Row } from '@/lib/city';
import { CODE } from '@/lib/places';
import { hhmm, ord } from '@/lib/format';
import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { ago, type JustIn } from '@/lib/broadcast';
import { Picture } from '@/components/pictures/picture';
import { clampChart } from './vote-chart';
import { VoteChart } from './vote-chart-view';
import { VoteTape } from './vote-tape';
import { Fav, Thumb } from './city';
import { Peek } from './peek';
import { useReduced } from './parts';
import dayCitySaved from '@/saved/day-city.config.json';
import './tower.css';

/* The broadcast's furniture beside the wheel (broadcast-plan.md, layout "tower"): the city on air at the top (its code,
   name and where it stands), its votes over the 90 minutes (the city page's chart, small; the arrivals tape while its
   counts are hidden), its top rows with the project on air lit, and Just in: the last entries from every city, newest
   first. Furniture never moves for attention: the newest line fades in at the top and the rest step down a row.
   Every part keeps its slot from the first paint, empty or not. */

export type TowerCfg = { rows: number; feed: number; chart: number; clip: number };
export const TOWER_DEF: TowerCfg = { rows: 5, feed: 10, chart: 1, clip: 1 };
export const TOWER_BOUNDS: Record<keyof TowerCfg, [number, number, number]> = { rows: [3, 8, 1], feed: [5, 10, 1], chart: [0, 1, 1], clip: [0, 1, 1] };
export function clampTower(p: Partial<TowerCfg> | undefined): TowerCfg {
  const c = { ...TOWER_DEF, ...(p ?? {}) };
  for (const k of Object.keys(TOWER_BOUNDS) as (keyof TowerCfg)[]) { const [lo, hi] = TOWER_BOUNDS[k]; const v = Number(c[k]); c[k] = isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : TOWER_DEF[k]; }
  return c;
}

/* a project pressed in the hero opens over it; a press with a modifier (a new tab) or the middle button keeps the link */
export type Open = ((city: string, o: Row) => void) | undefined;
export const opener = (open: Open, city: string, o: Row) => open ? (e: MouseEvent) => {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault(); open(city, o);
} : undefined;

const CHART = clampChart((dayCitySaved as { chart?: Parameters<typeof clampChart>[0] }).chart);

/* where the city on air stands, in a few words */
function standing(W: CityWorld): string {
  const local = (m: number) => hhmm(m + W.off);
  if (W.state === 'next') return 'Opens ' + local(W.x.start);
  if (W.state === 'done') return 'Closed';
  if (W.hidden && W.showAt != null) return 'Counts at ' + local(W.showAt);
  return 'Live · ' + Math.max(0, Math.floor(W.now - W.x.start)) + '′ of 90';
}

/* a city's top rows: place, picture, name and maker, votes; the cut after 3 when more show; the row on air lit. With
   `last`, before the counts show: the newest entries first, each with how long ago it came in */
function Rows({ W, n, lit, link, open, last = false }: { W: CityWorld; n: number; lit: number | null; link: (city: string, o: Row) => string; open?: Open; last?: boolean }) {
  const counts = !W.hidden && W.votesOn;
  const newest = last && !counts;
  const top = (newest ? W.arrived.filter((o) => o.arrive <= W.now).sort((a, b) => b.arrive - a.arrive || b.p.id - a.p.id) : W.ranked).slice(0, n);
  return (
    <ol className="oa-tw-top" aria-label={(newest ? 'The last ' + n + ' in ' : 'Top ' + n + ' in ') + W.city.name + (counts || newest ? '' : ', in the order they came in')}>
      {top.length ? top.map((o, k) => (
        <li key={o.p.id} className="oa-tw-row" data-lit={lit === o.p.id ? '' : undefined} data-cut={counts && k === 2 && top.length > 3 ? '' : undefined}>
          <span className="oa-tw-p">{counts ? ord(o.rank) : newest ? agoMin(W.now, o.arrive) : '·'}</span>
          <Thumb p={o.p} cls="oa-tw-pic" />
          <a className="oa-tw-n" href={link(W.city.id, o)} onClick={opener(open, W.city.id, o)}><span>{o.p.name}</span><span className="oa-tw-m">@{o.p.handle}</span></a>
          <span className="oa-tw-v">{counts && o.votes != null ? o.votes : '··'}</span>
        </li>
      )) : <li className="oa-tw-none">{W.state === 'next' ? 'Building has not started' : 'Nothing in yet'}</li>}
    </ol>
  );
}
/* how long ago, in the place column's three characters: now, 4′, 75′ */
const agoMin = (now: number, at: number) => { const m = Math.max(0, Math.floor(now - at)); return m < 1 ? 'now' : m + '′'; };

const live = (W: CityWorld | null) => !!W && (W.state === 'build' || W.state === 'vote');

/* worlds: every city's, by index; on: the city on air. One city live (or none): that city in full, with its chart. Two
   or more live: each live city as a block of its top 3, east to west, the one on air marked, so the column holds still
   while the wheel turns between them */
export function Tower({ worlds, on, W10, feed, lit, cfg, clock, first, link, open, float = false }: {
  worlds: readonly (CityWorld | null)[]; on: number; W10: CityWorld | null; feed: JustIn[]; lit: number | null; cfg: TowerCfg; clock: DayClock; first: number;
  link: (city: string, o: Row) => string; open?: Open;
  /* the float hero: the same facts over the globe, with no rule, ground or Just in (that is the rail's) */
  float?: boolean;
}) {
  const W = worlds[on] ?? null, many = worlds.filter(live) as CityWorld[];
  const go = (o: Row) => { if (!W) return; if (open) open(W.city.id, o); else window.location.assign(link(W.city.id, o)); };
  return (
    <aside className="oa-tw" data-float={float ? '' : undefined} data-many={many.length > 1 ? '' : undefined} aria-label={many.length > 1 ? 'Live now: ' + many.map((x) => x.city.name).join(', ') + ', and the last entries from every city' : W ? 'On air: ' + W.city.name + ', and the last entries from every city' : 'The last entries from every city'}>
      {many.length > 1 ? (
        <div className="oa-tw-many">
          {many.slice(0, 4).map((x) => (
            <div key={x.city.id} className="oa-tw-city" data-on={x === W ? '' : undefined}>
              <p className="oa-tw-h"><b>{CODE[x.city.id]}</b> <span className="oa-tw-name">{x.city.name}</span>{x === W ? <span className="oa-tw-onair">On air</span> : null}<span className="oa-tw-st">{standing(x)}</span></p>
              <Rows W={x} n={3} lit={x === W ? lit : null} link={link} open={open} />
            </div>
          ))}
        </div>
      ) : W ? (
        <div className="oa-tw-city">
          <p className="oa-tw-h"><b>{CODE[W.city.id]}</b> <span className="oa-tw-name">{W.city.name}</span><span className="oa-tw-st">{standing(W)}</span></p>
          {cfg.chart ? (
            <div className="oa-tw-chart">
              {W.state === 'next' || !W.arrived.length ? <p className="oa-tw-empty">No entries yet</p>
                : W.hidden ? <VoteTape W={W} clock={clock} first={first} lines={4} cell={11} />
                  : <VoteChart W={W} W10={W10 ?? W} cfg={{ ...CHART, n: cfg.rows, nPhone: cfg.rows, chips: 'off', podium: 'off', label: 'code', cell: 10, strip: 1 }} show={go} />}
            </div>
          ) : null}
          <Rows W={W} n={cfg.rows} lit={lit} link={link} open={open} />
        </div>
      ) : null}
      {float ? null : <section className="oa-tw-in" aria-label="Just in, from every city">
        <p className="oa-tw-h"><b>Just in</b><span className="oa-tw-st">every city</span></p>
        <ol aria-live="off">
          {feed.length ? feed.map((f) => (
            <li key={f.key}>
              <span className="oa-tw-code">{f.code}</span>
              <span className="oa-tw-ago">{ago(W?.now ?? f.at, f.at)}</span>
              <a className="oa-tw-n" href={link(f.city, f.o)} onClick={opener(open, f.city, f.o)}><Fav p={f.o.p} /><span>{f.o.p.name}</span></a>
            </li>
          )) : <li className="oa-tw-none">Nothing in yet</li>}
        </ol>
      </section>}
    </aside>
  );
}

/* The ledger (hero `ledger`): the tower's facts without a column. The city on air's standings print under its ticket, as
   the ticket's own second line, so they turn with the wheel and point at the same city; the other live cities are one
   line under them. The wheel and the text globe keep the whole screen. */
export function Ledger({ worlds, on, lit, n, link, open, cityHref }: {
  worlds: readonly (CityWorld | null)[]; on: number; lit: number | null; n: number; link: (city: string, o: Row) => string; open?: Open; cityHref: (id: string) => string;
}) {
  const W = worlds[on] ?? null;
  if (!W) return null;
  const also = (worlds.filter(live) as CityWorld[]).filter((x) => x !== W);
  const counts = !W.hidden && W.votesOn;
  return (
    <section className="oa-lg" style={{ '--oa-lg-n': n } as CSSProperties} aria-label={(counts ? 'Top ' + n + ' in ' : 'Last in, ') + W.city.name}>
      <div className="oa-lg-in" key={W.city.id}>
        <p className="oa-tw-h"><b>{counts ? 'Top ' + n : 'Last in'}</b><span className="oa-tw-name">{W.city.name}</span><span className="oa-tw-st">{standing(W)}</span></p>
        <Rows W={W} n={n} lit={lit} link={link} open={open} last />
      </div>
      {also.length ? (
        <p className="oa-lg-also"><span>Also live</span>{also.slice(0, 4).map((x) => <a key={x.city.id} href={cityHref(x.city.id)}><b>{CODE[x.city.id]}</b> {x.city.name}</a>)}</p>
      ) : null}
    </section>
  );
}

/* Just in as a band along the foot of the hero (heroes `ledger` and `float`): one line, the newest at the left; it
   comes in with the tower's fade while the rest slide over by one; the ones that do not fit fade off the right edge and are
   reached by scrolling the line */
export function JustInRail({ feed, now, link, open }: { feed: JustIn[]; now: number; link: (city: string, o: Row) => string; open?: Open }) {
  const ol = useRef<HTMLOListElement>(null), box = useRef<HTMLElement>(null), top = feed[0]?.key, was = useRef(top), rm = useReduced();
  /* the preview over the band: the item a mouse points at (or a key has focus on). The first waits a moment, so a
     pointer crossing the band shows nothing; once one is up the next shows at once, and leaving waits a moment too, so
     moving along the line never blinks */
  const [peek, setPeek] = useState<{ key: string; x: number } | null>(null), timer = useRef(0);
  const point = (key: string, li: HTMLElement) => {
    const b = box.current; if (!b) return;
    const r = li.getBoundingClientRect(), br = b.getBoundingClientRect();
    window.clearTimeout(timer.current);
    const go = () => setPeek({ key, x: r.left - br.left + Math.min(r.width, 160) / 2 });
    if (peek) go(); else timer.current = window.setTimeout(go, 160);
  };
  const leave = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setPeek(null), 120); };
  const hover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const pf = peek ? feed.find((f) => f.key === peek.key) : null;
  /* a new line: the line it pushes along starts where it was (one item to the left) and moves over, on the move curve;
     the new item fades in at the head as it goes. The first paint and reduced motion stay still */
  useLayoutEffect(() => {
    const el = ol.current, prev = was.current; was.current = top;
    if (!el || rm || !prev || prev === top) return;
    const head = el.firstElementChild as HTMLElement | null;
    if (!head) return;
    /* how far the line moved: where the old head sits now (one item or several came in at once), or one item if it fell off */
    const old = [...el.children].find((c) => (c as HTMLElement).dataset.k === prev) as HTMLElement | undefined;
    const by = old ? old.offsetLeft - head.offsetLeft : head.getBoundingClientRect().width + parseFloat(getComputedStyle(el).columnGap || '0');
    /* the items move, not the list: the list's edge fade and its clip stay put, so the new head comes out from under the
       list's left edge */
    const items = [...el.children] as HTMLElement[];
    for (const li of items) { li.style.transition = 'none'; li.style.transform = `translateX(${-by}px)`; }
    void el.offsetWidth;
    for (const li of items) { li.style.transition = 'transform var(--dur-slide, 240ms) var(--ease-move, cubic-bezier(0.77, 0, 0.175, 1))'; li.style.transform = ''; }
  }, [top, rm]);
  return (
    <section ref={box} className="oa-rail" aria-label="Just in, from every city">
      <p className="oa-rail-k">Just in</p>
      <ol ref={ol} aria-live="off" onScroll={() => setPeek(null)}>
        {feed.length ? feed.map((f) => (
          <li key={f.key} data-k={f.key}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse' && hover()) point(f.key, e.currentTarget); }}
            onPointerLeave={(e) => { if (e.pointerType === 'mouse') leave(); }}>
            <a href={link(f.city, f.o)} onClick={(e) => { setPeek(null); opener(open, f.city, f.o)?.(e); }}
              onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) point(f.key, e.currentTarget.parentElement as HTMLElement); }} onBlur={leave}>
              <span className="oa-tw-code">{f.code}</span><Fav p={f.o.p} /><span className="oa-rail-n">{f.o.p.name}</span><span className="oa-tw-ago">{ago(now, f.at)}</span>
            </a>
          </li>
        )) : <li className="oa-tw-none">Nothing in yet</li>}
      </ol>
      {pf ? <Peek key={pf.key} p={pf.o.p} cls="oa-rail-peek" style={{ '--oa-peek-x': peek!.x + 'px' } as CSSProperties}
        kicker={<><b>{pf.code}</b> {pf.cityName} · in {ago(now, pf.at) === 'now' ? 'just now' : ago(now, pf.at) + ' ago'}</>}
        lines={<>@{pf.o.p.handle}{pf.o.p.pitch ? ' · ' + pf.o.p.pitch : ''}</>} /> : null}
    </section>
  );
}

/* the program: the project the director has on air, under the headline. Its clip plays while it is on air (muted,
   never under reduced motion), its still otherwise */
export function OnAirCard({ o, W, link, open, clip }: { o: Row; W: CityWorld; link: string; open?: () => void; clip: boolean }) {
  const rm = useReduced(), play = clip && !!o.p.clip && !rm;
  const counts = !W.hidden && W.votesOn && o.votes != null;
  return (
    <a className="oa-card" href={link} key={o.p.id} onClick={open ? (e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); open(); } : undefined}>
      <span className="oa-card-pic">
        <Picture p={o.p} cls="oa-card-img" />
        {play ? <video src={o.p.clip} muted loop playsInline autoPlay preload="auto" aria-hidden="true" tabIndex={-1} /> : null}
      </span>
      <span className="oa-card-t">
        <span className="oa-card-n"><Fav p={o.p} />{o.p.name}</span>
        <span className="oa-card-m">@{o.p.handle} · {W.city.name}{counts ? ' · ' + ord(o.rank) + ' · ' + o.votes + ' votes' : ''}</span>
      </span>
    </a>
  );
}
