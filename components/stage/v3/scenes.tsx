'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { CITIES, EVENT, HAS_FINAL, PICK_WHEN } from '@/lib/day-data';
import { CODE } from '@/lib/places';
import { PRIZES, PRIZE_SHEET, credits } from '@/lib/prizes';
import { sayIt, MCP_ON } from '@/lib/hackday-server';
import { PARTS, TOP3_DECIDE, TOP3_PRESENT, editorOf, placesShown } from '@/lib/stage/deck';
import { placeTime } from '@/lib/stage/rows';
import type { Other, Ranked } from '@/lib/stage/world';
import type { LiveView, SceneKind } from '@/lib/stage/types';
import type { SceneProps } from '../intro';
import type { LiveProps } from '../live';
import { In, Pic, talkLeft, talkText } from '../parts';
import { Hosted, Mark } from '../brand';
import { useWall } from '../use';
import { Live } from './live';
import { Door, IntroVideo } from './media';
import { isVideoLang, langOf } from '@/lib/stage/video';
import { SupabaseTour } from './supabase';
import { How } from './how';
import { Tour } from './tour';
import { DitherPhoto } from './dither-photo';
import './v3.css';
import { TourChapterScene } from '@/components/tour/scene';

/* Broadcast, v3 (2026-12-04): the manager's campaign frames on the wall. Every scene sits in the frames' own frame (the
   logo band and its hairline at 115, the foot band and its hairline at 965), in their type: Manrope 500 for what the
   room reads first, with its second line in grey; Geist for sentences; Geist Mono for labels and the boxed cells; one
   pale-green tag for the thing to do. Green is the logo, the leader, the cut, the clock's progress and the winner.
   Building and voting are one scene, Live (./live.tsx); the tour is the real city page (./tour.tsx). Prefix v3-. */

export type P = SceneProps & LiveProps & { live?: LiveView | null; pick?: string | null; pickAt?: number | null };
const cap = (s: string) => s.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase());
const plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's');
const ORD = ['1st', '2nd', '3rd'];
/* the frames' date: "Dec 10" (no year) */
const DAY = EVENT.date.replace(/^(\d+) (\w{3})\w* \d+$/, '$2 $1');

/* ---------------- the frame (drawn by the wall around every scene) ---------------- */

/* the head band: the logo, and on the right the city's cells (its code, its time, what is on); never animates */
/* the head band: the logo, then the city and its time (no slide title: the slide says what it is) */
/* the head band: the mark, then the part of the talk (The day, The toolkit, Build), the city and its time. A thin line
   along its foot shows how far through the deck the wall is. The band never moves; only the part's name changes, once
   per part (a cross-fade, v3.css). */
export function Head({ p, place }: { p: P; title?: string; place?: { part: number; at: number } }) {
  return (
    <header className="v3-head" aria-hidden="true">
      <Mark size="small" />
      <div className="v3-cells v3-head-cells">
        {place ? <span className="v3-part" key={place.part}>{PARTS[place.part]}</span> : null}
        <span>{CODE[p.city.id] ?? p.city.id.slice(0, 3).toUpperCase()}</span>
        <span className="v3-num">{placeTime(p.city, p.now)}</span>
      </div>
      {place ? <i className="v3-progress" style={{ transform: 'scaleX(' + place.at + ')' }} /> : null}
    </header>
  );
}

/* the foot band: Hosted by (Supabase and the place’s partners) on the left, the other cities on the right; Live
   announces new entries itself (its spotlight), so the foot never changes */
export function Foot({ p }: { p: P }) {
  return (
    <footer className="v3-foot">
      <Hosted partners={p.city.partners} />
      <Ticker others={p.world.others} />
    </footer>
  );
}
function Ticker({ others }: { others: Other[] }) {
  const word = { next: 'Soon', build: 'Live', vote: 'Live', done: 'Closed' } as const;
  return (
    <ul className="v3-ticker" aria-label="The other cities">
      {others.slice(0, 13).map((o) => <li key={o.id} data-on={o.state === 'build' || o.state === 'vote' ? '' : undefined} title={o.word}><b>{o.code}</b><span className="v3-sr">{word[o.state]}</span></li>)}
    </ul>
  );
}

/* ---------------- small parts ---------------- */

export function Label({ children, className }: { children: ReactNode; className?: string }) { return <p className={'v3-l' + (className ? ' ' + className : '')}>{children}</p>; }
export function Cells({ items, tag }: { items: ReactNode[]; tag?: ReactNode }) {
  return (
    <div className="v3-block">
      {tag ? <span className="v3-tag">{tag}</span> : null}
      <div className="v3-cells">{items.map((x, i) => <span key={i}>{x}</span>)}</div>
    </div>
  );
}
/* two lines, the frames' way: the first in white, the second in grey */
function Two({ a, b, size = 'd' }: { a: ReactNode; b?: ReactNode; size?: 'x' | 'd' | 'h' }) {
  return <h1 className={'v3-two v3-' + size}><span>{a}</span>{b ? <span className="v3-g">{b}</span> : null}</h1>;
}

/* ---------------- the scenes ---------------- */

/* Doors: the city banner (the city huge, its country in grey), the tag and the cells, the QR on the right */
function Doors(p: P) {
  const { name } = useWall(), c = p.city;
  /* no clock time: building starts when the host says go */
  return (
    <div className="v3-sc v3-doors">
      <Two a={name} size={name.length > 10 ? 'd' : 'x'} />
      <Cells items={[DAY, c.build_min + ' minutes', ...(c.here != null ? [c.here + ' checked in'] : [])]} />
      {/* what the code is for sits with the code, not across the wall from it */}
      {p.url ? <div className="v3-doors-qr"><Door url={p.url} label="Scan to sign in" /></div> : null}
    </div>
  );
}

/* Welcome: the main cover, the logo large on the globe, the cells under it, and who is hosting */
function Welcome(p: P) {
  const { name } = useWall(), h = p.s.data.hosts?.filter(Boolean) ?? [];
  return (
    <div className="v3-sc v3-cover">
      <Mark />
      <Cells items={[DAY, CITIES.length + ' cities', p.city.build_min + ' minutes']} />
      <p className="v3-b v3-dim">{name}{h.length ? ' · hosted by ' + (h.length > 1 ? h.slice(0, -1).join(', ') + ' and ' + h[h.length - 1] : h[0]) : ''}</p>
    </div>
  );
}

/* Speaker: the speaker banner, the name over two lines, the role in grey, the picture on the right */
function Speaker(p: P) {
  const d = p.s.data, n = (d.name ?? p.s.title).split(' ');
  return (
    <div className="v3-sc v3-speaker">
      <div>
        <Label>Speaker · {useWall().name}</Label>
        <Two a={<>{n[0]}<br />{n.slice(1).join(' ')}</>} />
        {d.role ? <p className="v3-b v3-role">{d.role}</p> : null}
        {d.line ? <p className="v3-b v3-quote">“{d.line}”</p> : null}
      </div>
      {d.picture ? <DitherPhoto className="v3-speaker-p" src={d.picture} /> : null}
    </div>
  );
}

function WordsSlide(p: P) {
  const l = (p.s.data.lines ?? []).slice(0, 3);
  return (
    <div className="v3-sc v3-mid">
      <Two a={p.s.data.heading ?? p.s.data.label ?? p.s.title} />
      {l.length ? <ol className="v3-rows">{l.map((x, i) => <li key={i}><span className="v3-n">{String(i + 1).padStart(2, '0')}</span><span className="v3-h">{x}</span></li>)}</ol> : null}
      {p.s.data.url && p.s.kind === 'product' ? <div className="v3-doors-qr"><Door url={p.s.data.url} /></div> : null}
    </div>
  );
}

/* one idea, the bands way: the line in white, what leads to it in grey under it */
function OneLine({ top, line }: { top?: string; line: string }) {
  return <div className="v3-sc v3-mid v3-one"><Two a={line} b={top} /></div>;
}

function Line({ step }: P) {
  return (
    <div className="v3-sc v3-line" data-up={step >= 2 ? '' : undefined}>
      <p className={'v3-h v3-g v3-w' + (step >= 3 ? ' v3-on' : '')}>The same backend at every size</p>
      <div className="v3-line-row">
        <span className="v3-d">Prototype</span>
        <span className={'v3-line-rule' + (step >= 1 ? ' v3-drawn' : '')} aria-hidden="true" />
        <span className={'v3-d v3-w' + (step >= 1 ? ' v3-on' : '')}>Petabyte</span>
      </div>
      <div className={'v3-line-cap v3-w' + (step >= 2 ? ' v3-on' : '')}><span className="v3-b v3-dim">A weekend project</span><span className="v3-b v3-dim">A public company</span></div>
    </div>
  );
}

function Prizes({ step }: P) {
  const { name } = useWall();
  if (!HAS_FINAL) return <OneLine line="Bragging rights." top="Today's prize" />;
  return (
    <div className="v3-sc v3-needs">
      <Two a="The prizes" b={'for ' + name + ' and the world.'} size="h" />
      {/* two groups: the city's own prizes, then the global ones (on the next press) */}
      <div className="v3-prize-g">
        <Label>{name}</Label>
        <ol className="v3-rows v3-rows-3">
          <li><span className="v3-n">01</span><span className="v3-b v3-ink">1st</span><span className="v3-b"><span className="v3-gr">{cap(PRIZES.city.what ?? 'To be announced')}</span><span className="v3-dim"> and {credits(PRIZE_SHEET.city.winner)}</span></span></li>
          <li><span className="v3-n">02</span><span className="v3-b v3-ink">2nd and 3rd</span><span className="v3-b v3-dim">{credits(PRIZE_SHEET.city.finalist)} each</span></li>
        </ol>
      </div>
      {step >= 1 ? (
        <In i={1} className="v3-prize-g">
          <Label>Global</Label>
          <ol className="v3-rows v3-rows-3">
            {PRIZE_SHEET.global.slice(0, 3).map((g, i) => (
              <li key={i}><span className="v3-n">{String(i + 1).padStart(2, '0')}</span><span className="v3-b v3-ink">{ORD[i]}</span><span className="v3-b"><span className={i === 0 ? 'v3-gr' : 'v3-ink'}>{g.thing}</span><span className="v3-dim"> and {'$' + g.credits.toLocaleString('en-US')} Supabase{g.partner ? ' + $' + g.partner.credits.toLocaleString('en-US') + ' ' + g.partner.name : ''} credits</span></span></li>
            ))}
          </ol>
        </In>
      ) : null}
    </div>
  );
}

function Submit({ s, step, url }: P) {
  const { name } = useWall();
  return (
    /* with the editor way hidden (MCP_ON off), the web alone, from the first step */
    !MCP_ON ? (
      <div className="v3-sc v3-needs v3-submit">
      <Two a="How to submit" size="h" />
      <div className="v3-split">
        <div>
          <Label>On the web</Label>
          {url ? <Door url={url} /> : null}
          <span className="v3-tag">Submit on your city’s page</span>
        </div>
        <div>
          <Label>You need</Label>
          <p className="v3-b">Your GitHub repo and the link to your app.</p>
          <p className="v3-b v3-dim">You can submit after a host checks you in.</p>
        </div>
      </div>
      </div>
    ) :
    <div className="v3-sc v3-split">
      <div>
        <Label>Type this to {editorOf(s)}</Label>
        <p className="v3-h">“{sayIt(name)}”</p>
        <p className="v3-b v3-dim">You can submit after a host checks you in.</p>
      </div>
      <div className={step >= 1 ? '' : 'v3-hide'} aria-hidden={step < 1}>
        <Label>Or on the web</Label>
        {url ? <Door url={url} /> : null}
        <span className="v3-tag">Submit on your city’s page</span>
      </div>
    </div>
  );
}

function Questions({ url }: P) {
  /* the heading and the way in side by side, never over each other */
  return (
    <div className="v3-sc v3-ask">
      <Two a="Questions?" b="Ask a host, any time." size="x" />
      {url ? <Door url={url} label="Everything is on the city page" /> : null}
    </div>
  );
}

function Showcase(p: P) {
  const all = p.world.all, n = all.length;
  const k = p.show != null ? ((p.show % Math.max(1, n)) + n) % Math.max(1, n) : Math.floor(p.now / 12000) % Math.max(1, n);
  const e = all[k];
  if (!e) return <OneLine line="No entries yet." top="What was built" />;
  return (
    <div className="v3-sc v3-show" key={e.id}>
      <Pic p={e} className="v3-pic" />
      <div><Label>What was built · {k + 1} of {n}</Label><h1 className="v3-h">{e.name}</h1>{e.handle ? <p className="v3-b v3-dim">@{e.handle}</p> : null}{e.pitch ? <p className="v3-b">{e.pitch}</p> : null}</div>
    </div>
  );
}

/* the end of the night: the three called up (in the order they came in: the hosts decide the places), the hosts
   deciding, then third, second, first, each the place first and the project after a held beat */
function Top3(p: P) {
  const top = p.world.ranking.slice(0, EVENT.finalists), shown = placesShown(p.step);
  const talk = talkLeft(p.talkEnds, p.now);
  if (!top.length) return <OneLine top="The top 3" line="No entries in this city yet." />;
  if (p.step < TOP3_PRESENT) return <OneLine top={p.world.phase === 'done' ? 'Voting has closed.' : 'Voting closes soon.'} line="The top 3." />;
  const came = (o: (typeof top)[number]) => o.at ?? o.r?.a ?? 0, byArrival = top.slice().sort((a, b) => came(a) - came(b));
  if (p.step === TOP3_PRESENT || p.step === TOP3_DECIDE) return (
    <div className="v3-sc v3-three" data-decide={p.step === TOP3_DECIDE ? '' : undefined}>
      <div className="v3-three-h">
        <Two a={p.step === TOP3_DECIDE ? 'The judges are choosing' : 'The top 3 by votes.'} b={p.step === TOP3_DECIDE ? 'the winner of this city.' : 'Each one shows their project.'} size="h" />
        {talk !== null ? <div className="v3-cells v3-talk" data-over={talk < 0 ? '' : undefined}><span>{talk < 0 ? 'Time is up' : 'Demo'}</span><span className="v3-num">{talkText(talk)}</span></div> : null}
      </div>
      <ol className="v3-three-l">
        {byArrival.map((r) => <In key={r.p.id} i={TOP3_PRESENT} as="li"><Pic p={r.p} className="v3-pic" /><span className="v3-b v3-ink">{r.p.name}</span><span className="v3-handle">{r.p.handle ? '@' + r.p.handle : ''}</span></In>)}
      </ol>
    </div>
  );
  const place = 4 - shown, r = top[place - 1];
  /* the places already revealed, in the order they came (3rd, then 2nd): each new one joins at the end, so the ones on
     the wall never move */
  const before = [3, 2].filter((x) => x > place).map((x) => ({ x, r: top[x - 1] })).filter((o) => o.r);
  return (
    <div className="v3-sc v3-reveal" data-first={place === 1 ? '' : undefined}>
      {r ? <Reveal key={place} place={place} r={r} /> : null}
      {before.length ? <div className="v3-cells v3-was">{before.map((o) => <span key={o.x}><b>{ORD[o.x - 1]}</b>&nbsp; {o.r.p.name}</span>)}</div> : null}
    </div>
  );
}
function Reveal({ place, r }: { place: number; r: Ranked }) {
  const { reduced } = useWall();
  const [on, setOn] = useState(reduced);
  useEffect(() => { if (reduced) return; const t = window.setTimeout(() => setOn(true), 1400); return () => window.clearTimeout(t); }, [reduced]);
  return (
    <div className="v3-rev" data-on={on ? '' : undefined}>
      <p className="v3-rev-k v3-huge">{ORD[place - 1]}</p>
      <div className="v3-rev-b">
        <Pic p={r.p} className="v3-pic" />
        <div>
          <h1 className={(r.p.name.length > 22 ? 'v3-h' : 'v3-d') + ' v3-rev-n'}>{r.p.name}</h1>
          {r.p.handle ? <p className="v3-b v3-dim">@{r.p.handle}</p> : null}
          {place === 1 && HAS_FINAL ? <span className="v3-tag">Wins {PRIZES.city.what}</span> : null}
        </div>
      </div>
    </div>
  );
}

function Final(p: P) {
  if (!HAS_FINAL) { const r = p.world.ranking[0]; return <OneLine top="The winner" line={r ? r.p.name : 'To come.'} />; }
  const n = CITIES.length * EVENT.finalists;
  return (
    <div className="v3-sc v3-bands">
      <h1 className="v3-d v3-final-h"><span>{n} projects.</span><span className="v3-g">Three global winners.</span></h1>
      <Cells items={[CITIES.length + ' cities', n + ' finalists', 'Announced ' + PICK_WHEN]} />
    </div>
  );
}

export const V3: Record<SceneKind, (p: P) => ReactNode> = {
  doors: Doors, welcome: Welcome, speaker: Speaker, words: WordsSlide, link: WordsSlide, product: WordsSlide,
  question: (p) => <OneLine line={p.s.title} />, needs: SupabaseTour, tour: Tour, say: SupabaseTour,
  line: Line, deadline: How, rules: How, prizes: Prizes, submit: Submit, questions: Questions,
  building: Live, voting: Live, showcase: Showcase, top3: Top3, final: Final, supabase: SupabaseTour, how: How,
  chapter: (p) => <TourChapterScene s={p.s} step={p.step} city={p.city} />,
  video: (p) => <IntroVideo lang={isVideoLang(p.s.data.lang) ? p.s.data.lang : langOf(p.s.city)} />,
};
export { plural };
