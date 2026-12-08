'use client';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react';
import type { CityWorld, Row } from '@/lib/city';
import { CODE } from '@/lib/places';
import { hhmm, ord } from '@/lib/format';
import { useYourTime } from '@/components/kit/time';
import { Fav, Thumb } from './city';
import { useReduced } from './parts';
import { opener, type Open } from './tower';
import { Peek } from './peek';
import { AnimatePresence, m } from 'motion/react';
import { moving, rootTimes } from '@/components/shared/moves';
import './ledger.css';

/* The ledger (hero `ledger`): the standings under the wheel's ticket. It always speaks for the city the wheel faces and
   never stands empty:
   - a city that has not opened: when it opens (its time and the visitor's; the headline counts down), the order the day
     runs in, and the city that closed last, so there is always something true to read;
   - building, counts hidden: the latest entries, newest first, each with how long ago;
   - counts shown: the top 3 (the cut under the 3rd), then one line for the latest entry, which a ranking would hide;
   - closed: the final top 3, the winner marked.
   - a mouse on the Latest line or on a row from 4th to 10th shows the project's preview beside the card (the top 3
     have their pictures already).
   "Show top 10" grows the card in place (rows 4 to 10 are compact); the card keeps one height otherwise, and what is
   left of it stays empty at its foot, never between its parts. A change of city is a crossfade: the old card fades up
   and out as the new one comes in, its rows a beat apart. */

const byNew = (a: Row, b: Row) => b.arrive - a.arrive || b.p.id - a.p.id;
const agoMin = (now: number, at: number) => { const m = Math.max(0, Math.floor(now - at)); return m < 1 ? 'now' : m + '′'; };
const live = (W: CityWorld | null) => !!W && (W.state === 'build' || W.state === 'vote');

export type LedgerProps = {
  worlds: readonly (CityWorld | null)[]; on: number; lit: number | null; n: number;
  link: (city: string, o: Row) => string; open?: Open;
  /* Show top 10 */
  more: boolean; setMore: (v: boolean) => void;
  /* turn the wheel to a city (the visitor's: the broadcast lets go of the wheel) */
  pick: (i: number) => void;
  /* the city's time left in its last five minutes (m:ss), else null */
  end?: string | null;
};

/* a crossfade between two keyed contents: when the key changes the card as it was is laid over the new one, fades up and
   out (120 ms, ease-out so it is gone before the new card is up: two cards of text never sit on each other), and goes. The new content's own entrance is CSS (it carries
   data-fresh once the first card has been drawn, so the first paint stays still). Reduced motion swaps. */
function Swap({ k, fid, children }: { k: string; fid: { current: string | null }; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), rm = useReduced();
  const [gen, setGen] = useState({ k, n: 0 }), snap = useRef<{ k: string; node: HTMLElement | null; born: number }>({ k, node: null, born: 0 });
  if (gen.k !== k) setGen({ k, n: gen.n + 1 });
  const fresh = gen.n > 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const s = snap.current, t = performance.now();
    if (s.k !== k) {
      /* any card still leaving goes at once: two ghosts never stack. A card that was itself only just drawn (the wheel
         passing through cities) is not shown leaving: half a card popping up to full and fading would flash */
      el.querySelectorAll(':scope > .oa-lg-ghost').forEach((g) => g.remove());
      const ghost = s.node;
      if (ghost && !rm && t - s.born > 200) {
        ghost.classList.add('oa-lg-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        ghost.querySelectorAll('[data-fid]').forEach((n) => n.removeAttribute('data-fid'));
        el.appendChild(ghost);
        const a = ghost.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 120, easing: 'cubic-bezier(0, 0, 0.2, 1)', fill: 'forwards' });
        a.onfinish = a.oncancel = () => ghost.remove();
      }
      snap.current = { k, node: null, born: t };
      /* the control that had focus was in the card that has gone: focus the same control in the new one (or the card's
         first press), so a keyboard user is not sent back to the top of the page */
      const ae = document.activeElement;
      if ((!ae || ae === document.body) && fid.current) {
        const cur = el.querySelector(':scope > .oa-lg-in:not(.oa-lg-ghost)');
        const to = (cur?.querySelector(`[data-fid="${fid.current}"]`) ?? cur?.querySelector('.oa-sch-c[data-on], .oa-lg-toggle, a')) as HTMLElement | null;
        to?.focus({ preventScroll: true });
      }
    }
    /* a copy of the card as it stands, each commit: it is what leaves when the city changes, so it is never out of date */
    const cur = el.querySelector(':scope > .oa-lg-in:not(.oa-lg-ghost)');
    snap.current.node = cur ? (cur.cloneNode(true) as HTMLElement) : null;
  });
  return <div ref={box} className="oa-lg-swap"><div key={k} className="oa-lg-in" data-fresh={fresh ? '' : undefined}>{children}</div></div>;
}

/* one row: place (or how long ago), picture, name and maker, votes. Compact rows (4th to 10th) have no picture */
function Line({ o, k, W, counts, lit, link, open, cut, compact = false, win = false, peek = false, order }: {
  /* the list's order (ids joined): the row is measured only when it changes */
  order: string;
  o: Row; k: number; W: CityWorld; counts: boolean; lit: number | null; link: (city: string, o: Row) => string; open?: Open; cut?: boolean; compact?: boolean; win?: boolean; peek?: boolean;
}) {
  return (
    <m.li {...moving(rootTimes(), order)} data-peek={peek ? o.p.id : undefined} className="oa-tw-row oa-lg-row" data-lit={lit === o.p.id ? '' : undefined} data-cut={cut ? '' : undefined} data-compact={compact ? '' : undefined} style={{ '--i': k } as CSSProperties}>
      <span className="oa-tw-p">{counts ? ord(o.rank) : agoMin(W.now, o.arrive)}</span>
      {compact ? null : <Thumb p={o.p} cls="oa-tw-pic" />}
      <a className="oa-tw-n" href={link(W.city.id, o)} onClick={opener(open, W.city.id, o)}><span>{o.p.name}</span><span className="oa-tw-m">@{o.p.handle}{win ? ' · City winner' : ''}</span></a>
      <span className="oa-tw-v">{counts && o.votes != null ? o.votes : '··'}</span>
    </m.li>
  );
}

/* the order the day runs in: every city by its opening, the live ones marked, the one on the wheel boxed; each is a
   press that turns the wheel there */
function Schedule({ worlds, on, pick }: { worlds: readonly (CityWorld | null)[]; on: number; pick: (i: number) => void }) {
  const cs = (worlds.filter(Boolean) as CityWorld[]).slice().sort((a, b) => a.x.start - b.x.start || a.i - b.i);
  const next = cs.find((w) => w.state === 'next');
  return (
    <ol className="oa-sch" aria-label="The day, in the order the cities open">
      {cs.map((w) => (
        <li key={w.city.id}>
          <button type="button" className="oa-sch-c" data-fid={w.city.id} data-s={w.state === 'next' ? (w === next ? 'next' : 'later') : live(w) ? 'live' : 'done'} data-on={w.i === on ? '' : undefined} onClick={() => pick(w.i)}
            aria-label={w.city.name + ', ' + (w.state === 'next' ? 'opens ' + hhmm(w.x.start + w.off) + ' local' : live(w) ? 'live' : 'closed') + (w.i === on ? ', on the wheel' : '')}>
            <i aria-hidden="true" />{CODE[w.city.id]}
          </button>
        </li>
      ))}
    </ol>
  );
}

export function Ledger({ worlds, on, lit, n, link, open, more, setMore, pick, end }: LedgerProps) {
  const yours = useYourTime(), fid = useRef<string | null>(null);
  const W = worlds[on] ?? null;
  /* the control last focused or pressed in the card, so focus can follow it to the next city's card */
  const remember = (e: SyntheticEvent) => { const f = (e.target as HTMLElement).closest('[data-fid]'); fid.current = f ? f.getAttribute('data-fid') : null; };
  /* the preview: the row (or the Latest line) a mouse points at, and where it sits in the card. The first waits a moment so
     a pointer crossing the card shows nothing; once one is up, the next shows at once; leaving waits a moment too */
  const box = useRef<HTMLElement>(null), timer = useRef(0);
  const [tip, setTip] = useState<{ id: number; y: number } | null>(null), tipRef = useRef(tip);
  useEffect(() => { tipRef.current = tip; });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { setTip(null); }, [on, more]); // eslint-disable-line react-hooks/set-state-in-effect -- a new city or a closed list drops the preview
  const fine = () => window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1001px)').matches;
  const point = (id: number, el: HTMLElement) => {
    const b = box.current; if (!b) return;
    const r = el.getBoundingClientRect(), y = r.bottom - b.getBoundingClientRect().top;
    window.clearTimeout(timer.current);
    if (tipRef.current?.id === id) return;
    const go = () => setTip({ id, y });
    if (tipRef.current) go(); else timer.current = window.setTimeout(go, 160);
  };
  const leave = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setTip(null), 120); };
  /* one set of handlers on the card: what carries data-peek (a row from 4th, the Latest line) shows its project */
  const at = (t: EventTarget) => (t as HTMLElement).closest?.('[data-peek]') as HTMLElement | null;
  const over = (e: React.PointerEvent) => { if (e.pointerType !== 'mouse' || !fine()) return; const el = at(e.target); if (el) point(+el.dataset.peek!, el); else if (tipRef.current) leave(); };
  const focus = (e: React.FocusEvent) => { const el = at(e.target); if (el && fine() && (e.target as HTMLElement).matches(':focus-visible')) point(+el.dataset.peek!, el); };
  if (!W) return null;
  const local = (m: number) => hhmm(m + W.off), mine = (m: number) => { const y = yours ? yours(m) : null; return y && y !== local(m) ? ' · ' + y + ' yours' : ''; };
  const next = W.state === 'next', done = W.state === 'done', counts = !W.hidden && W.votesOn && !next;
  const newest = W.arrived.filter((o) => o.arrive <= W.now).sort(byNew);
  const list = next ? [] : counts ? W.ranked : newest;
  const head = list.slice(0, n), rest = list.slice(n, 10), cap = Math.min(10, list.length);
  const headOrder = head.map((o) => o.p.id).join(','), restOrder = rest.map((o) => o.p.id).join(',');
  const lastClosed = worlds.filter((w): w is CityWorld => !!w && w.state === 'done').sort((a, b) => b.x.end - a.x.end)[0];
  const first = worlds.filter((w): w is CityWorld => !!w && w.state === 'next').sort((a, b) => a.x.start - b.x.start || a.i - b.i)[0];
  const standing = next ? '' : done ? 'Closed ' + local(W.x.end) : W.hidden && W.showAt != null ? 'Counts at ' + local(W.showAt) : end ? end + ' left' : 'Live · ' + Math.max(0, Math.floor(W.now - W.x.start)) + '′ of ' + Math.round(W.x.end - W.x.start);
  const title = next ? (first === W ? 'Next up' : 'Later') : counts ? (done ? 'Final top ' + n : 'Top ' + n) : 'Latest in';
  const top = newest[0] ?? null;
  return (
    <section ref={box} className="oa-lg" style={{ '--oa-lg-n': n } as CSSProperties} aria-label={title + ', ' + W.city.name}
      onFocusCapture={(e) => { remember(e); focus(e); }} onClickCapture={remember} onBlurCapture={leave}
      onPointerOver={over} onPointerLeave={(e) => { if (e.pointerType === 'mouse') leave(); }}>
      <Swap fid={fid} k={W.city.id + ':' + (next ? 'n' : counts ? 'c' : 'h')}>
        <p className="oa-tw-h"><b>{title}</b><span className="oa-tw-name">{W.city.name}</span><span className="oa-tw-st" data-end={end && !next && !done ? '' : undefined}>{standing}</span></p>
        {next ? (
          <div className="oa-lg-soon">
            {/* held: the doors have passed and the host has not started the clock, so no start time to give */}
            <p className="oa-lg-when">{W.x.held ? <><b>Doors open</b> · building starts soon</> : <><b>{local(W.x.start)}</b> local{mine(W.x.start)}</>}</p>
            <Schedule worlds={worlds} on={on} pick={pick} />
            {lastClosed ? <p className="oa-lg-last"><span>Last to close</span> {lastClosed.city.name}, {hhmm(lastClosed.x.end + lastClosed.off)} local{lastClosed.ranked[0] ? ' · 1st ' + lastClosed.ranked[0].p.name : ''}</p> : null}
          </div>
        ) : (
          <>
            <ol className="oa-tw-top" aria-label={(counts ? 'Top ' : 'The last ') + n + ' in ' + W.city.name + (counts || !W.hidden ? '' : ', in the order they came in')}>
              {/* rows that change places slide there; one that drops below the cut fades out, one that climbs fades in */}
              {head.length ? <AnimatePresence initial={false} mode="popLayout">{head.map((o, k) => <Line key={o.p.id} order={headOrder} o={o} k={k} W={W} counts={counts} lit={lit} link={link} open={open} cut={counts && !done && k === n - 1 && list.length > n} win={done && counts && k === 0 && !W.unplaced} />)}</AnimatePresence>
                : <li className="oa-tw-none">Nothing in yet</li>}
            </ol>
            {list.length > n ? (
                <div className="oa-lg-more" data-open={more ? '' : undefined}>
                  <ol className="oa-tw-top" inert={!more} aria-label={(counts ? 'Places ' : 'More of the last ') + (n + 1) + ' to ' + cap}>
                    <AnimatePresence initial={false} mode="popLayout">{rest.map((o, k) => <Line key={o.p.id} order={restOrder} o={o} k={k} W={W} counts={counts} lit={lit} link={link} open={open} compact peek />)}</AnimatePresence>
                  </ol>
                </div>
            ) : null}
            {(counts && !done) || list.length > n ? (
              <div className="oa-lg-foot">
                {counts && !done ? (
                  <p className="oa-lg-latest" data-peek={top ? top.p.id : undefined}><span>Latest</span>{top ? <><span className="oa-tw-ago">{agoMin(W.now, top.arrive)}</span><a href={link(W.city.id, top)} onClick={opener(open, W.city.id, top)}><Fav p={top.p} /><span>{top.p.name}</span></a></> : <span className="oa-tw-none">No entries yet</span>}</p>
                ) : null}
                {list.length > n ? (
                  <button type="button" className="oa-lg-toggle" aria-expanded={more} onClick={() => setMore(!more)}>{more ? (counts ? 'Show top ' + n : 'Show fewer') : counts ? (list.length >= 10 ? 'Show top 10' : 'Show all ' + list.length) : (list.length >= 10 ? 'Show latest 10' : 'Show all ' + list.length)}</button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </Swap>
      {(() => { const o = tip ? W.arrived.find((r) => r.p.id === tip.id) : null;
        return o ? <Peek key={o.p.id} o={o} W={W} cls="oa-lg-peek" style={{ '--oa-peek-y': tip!.y + 'px' } as CSSProperties} /> : null; })()}
    </section>
  );
}
