'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { CITIES, EVENT, HAS_FINAL, PICK_WHEN } from '@/lib/day-data';
import { CODE } from '@/lib/places';
import { PRIZES, PRIZE_SHEET, credits } from '@/lib/prizes';
import { sayIt } from '@/lib/hackday-server';
import { NEEDS, ONE, RULES, TO_SUBMIT, TO_VOTE, TOP3_DECIDE, TOP3_PRESENT, editorOf, placesOut } from '@/lib/stage/deck';
import { placeTime } from '@/lib/stage/rows';
import { hasVote } from '@/lib/stage/event';
import type { Other, Ranked } from '@/lib/stage/world';
import type { SceneKind } from '@/lib/stage/types';
import type { SceneProps } from '../intro';
import type { LiveProps } from '../live';
import { Door, In, Pic, mmss, talkLeft, talkText } from '../parts';
import { Mark } from '../brand';
import { useWall } from '../use';
import './v2.css';

/* The two looks of the stage plan (2026-12-04), one set of scenes: Broadcast and Keynote say the same words and read
   the same world; the look decides the layout (v2.css, [data-dir]) and a few parts (Broadcast's scorebug, tower and
   lower third, drawn by the wall around the scene). Rules held by both: one idea a screen, the smallest type 54 px at
   1080, everything read inside the safe frame, words pure white, green only for the leader, the cut and the winner. */

type P = SceneProps & LiveProps;
const cap = (s: string) => s.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase());
const plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's');
const ORD = ['1st', '2nd', '3rd'];

/* when the counts show, in the city's time (null: they never hide, or the clock has not started) */
function showsAt(p: P): number | null {
  const m = EVENT.showAt; return m == null || !p.city.build_start ? null : p.city.build_start + m * 60000;
}

/* ---------------- Broadcast's furniture (drawn by the wall, around every scene) ---------------- */

/* the scorebug: the mark, the city's code and name, its time, and what is on; never moves, never animates */
export function Scorebug({ p, title }: { p: P; title: string }) {
  return (
    <div className="v2-bug" aria-hidden="true">
      <Mark size="small" />
      <span className="v2-bug-code">{CODE[p.city.id] ?? p.city.id.slice(0, 3).toUpperCase()}</span>
      <span className="v2-bug-t v2-num">{placeTime(p.city, p.now)}</span>
      <span className="v2-bug-s">{title}</span>
    </div>
  );
}

/* the timing tower: the top five while the counts show (the cut after 3rd in green), the latest in while hidden */
export function Tower({ p }: { p: P }) {
  const w = p.ranked, hidden = p.world.hidden;
  const rows = hidden ? p.world.arrivals.slice(0, 6).map((a) => ({ key: a.p.id, name: a.p.name, side: placeTime(p.city, a.at) }))
    : w.ranking.slice(0, 5).map((r) => ({ key: r.p.id, name: r.p.name, side: String(r.v), tie: r.tie }));
  return (
    <aside className="v2-tower" data-hidden={hidden ? '' : undefined} aria-label={hidden ? 'Latest entries' : 'Standings'}>
      <p className="v2-k">{hidden ? 'Latest in' : 'Standings'}</p>
      <ol>
        {rows.map((r, i) => (
          <li key={r.key} data-lead={!hidden && i === 0 ? '' : undefined} data-cut={!hidden && i === EVENT.finalists - 1 ? '' : undefined} data-tie={'tie' in r && r.tie ? '' : undefined}>
            {hidden ? null : <span className="v2-tower-p v2-num">{'tie' in r && r.tie ? '=' : i + 1}</span>}
            <span className="v2-tower-n">{r.name}</span>
            <span className="v2-tower-v v2-num">{r.side}</span>
          </li>
        ))}
        {!rows.length ? <li className="v2-tower-none">No entries yet</li> : null}
      </ol>
      {hidden ? null : <p className="v2-tower-f">{w.tieNote ?? 'Top ' + EVENT.finalists + ' go through'}</p>}
    </aside>
  );
}

/* the lower third: the newest entry, for eight seconds after it lands */
export function LowerThird({ p }: { p: P }) {
  const a = p.world.arrivals[0], fresh = !!a && p.now - a.at < 8000;
  if (!a || !fresh) return null;
  return (
    <div className="v2-l3" key={a.p.id} role="status" data-late={p.now - a.at > 1000 ? '' : undefined} style={{ animationDelay: '0ms, ' + Math.max(0, 7400 - (p.now - a.at)) + 'ms' }}>
      <span className="v2-l3-k">New entry</span>
      <span className="v2-l3-n">{a.p.name}</span>
      <span className="v2-l3-b">@{a.p.handle}</span>
    </div>
  );
}

/* ---------------- the scenes ---------------- */

function Kicker({ children }: { children: ReactNode }) { return <p className="v2-k">{children}</p>; }

function Doors(p: P) {
  const { name } = useWall(), c = p.city;
  const when = c.build_start ? 'Building since ' + placeTime(c, c.build_start) : p.now < c.planned_start ? 'Doors open at ' + placeTime(c, c.planned_start) : 'Building starts after the welcome';
  return (
    <div className="v2-sc v2-doors">
      <div className="v2-doors-l">
        <Kicker>{EVENT.name}</Kicker>
        <h1 className="v2-d1">{name}</h1>
        <p className="v2-b">{when}{c.here != null ? <><span className="v2-dim"> · </span>{c.here} checked in</> : null}</p>
      </div>
      {p.url ? <div className="v2-doors-r"><Door url={p.url} addr={false} /><p className="v2-l">Scan to sign in, submit and vote</p></div> : null}
      <Cities others={p.world.others} />
    </div>
  );
}

/* the other cities along the bottom: code and state, as the broadcast's ticker */
function Cities({ others }: { others: Other[] }) {
  const word = { next: 'Soon', build: 'Building', vote: 'Voting', done: 'Closed' } as const;
  return (
    <ul className="v2-cities" aria-label="The other cities">
      {others.slice(0, 13).map((o) => <li key={o.id} data-on={o.state === 'build' || o.state === 'vote' ? '' : undefined}><b>{o.code}</b><span>{word[o.state]}</span></li>)}
    </ul>
  );
}

function Welcome(p: P) {
  const { name } = useWall(), h = p.s.data.hosts?.filter(Boolean) ?? [];
  return (
    <div className="v2-sc v2-mid">
      <Kicker>{EVENT.name}</Kicker>
      <h1 className="v2-d1">{name}</h1>
      {h.length ? <p className="v2-b v2-dim">Hosted by {h.length > 1 ? h.slice(0, -1).join(', ') + ' and ' + h[h.length - 1] : h[0]}</p> : null}
    </div>
  );
}

function Speaker(p: P) {
  const d = p.s.data;
  return (
    <div className="v2-sc v2-speaker">
      {/* eslint-disable-next-line @next/next/no-img-element -- a speaker's picture from the deck, any address */}
      {d.picture ? <img className="v2-speaker-p" src={d.picture} alt="" /> : null}
      <div className="v2-speaker-t">
        {d.line ? <p className="v2-d2 v2-quote">“{d.line}”</p> : <h1 className="v2-d2">{d.name ?? p.s.title}</h1>}
        <p className="v2-b">{d.line ? d.name ?? p.s.title : null}{d.role ? <span className="v2-dim">{d.line ? ' · ' : ''}{d.role}</span> : null}</p>
      </div>
    </div>
  );
}

function WordsSlide(p: P) {
  const l = (p.s.data.lines ?? []).slice(0, 3);
  return (
    <div className="v2-sc v2-mid">
      <h1 className="v2-d2">{p.s.data.heading ?? p.s.data.label ?? p.s.title}</h1>
      {l.map((x, i) => <p key={i} className="v2-h v2-dim">{x}</p>)}
      {p.s.data.url && p.s.kind === 'product' ? <Door url={p.s.data.url} size="small" /> : null}
    </div>
  );
}

function OneLine({ top, line }: { top?: string; line: string }) {
  return <div className="v2-sc v2-mid">{top ? <p className="v2-h v2-dim">{top}</p> : null}<h1 className="v2-d2">{line}</h1></div>;
}

/* the seven needs, one a press; the last press folds six into one project. Keynote shows the newest need large and
   the earlier ones as a quiet column; Broadcast keeps the table. */
function Needs(p: P) {
  const { cfg } = useWall(), folded = p.step > NEEDS.length, shown = Math.min(p.step, NEEDS.length), editor = editorOf(p.s);
  const key = cfg.dir === 'keynote';
  if (key && !folded) {
    const cur = shown ? NEEDS[shown - 1] : null;
    return (
      <div className="v2-sc v2-needs-k">
        <Kicker>Every app needs</Kicker>
        {cur ? <In key={shown} i={shown} className="v2-needs-now"><h1 className="v2-d2">{cur[0]}</h1><p className="v2-h v2-dim">{shown === 1 ? cap(editor) : 'or wire up ' + cur[1]}</p></In>
          : <h1 className="v2-d2">A handful of things behind it.</h1>}
        <ol className="v2-needs-seen">{NEEDS.slice(0, Math.max(0, shown - 1)).map(([n]) => <li key={n}>{n}</li>)}</ol>
      </div>
    );
  }
  return (
    <div className="v2-sc v2-needs" data-folded={folded ? '' : undefined}>
      <h1 className="v2-d3">{folded ? 'One Supabase project' : 'Every app needs a handful of things behind it'}</h1>
      <ol className="v2-needs-t">
        {NEEDS.slice(0, shown).map(([need, vendor], i) => (
          <In key={need} i={i + 1} as="li">
            <span className="v2-needs-n">{need}</span>
            <span className={'v2-needs-v' + (folded && i ? ' v2-one' : '')}>{i === 0 ? cap(editor) : folded ? ONE[i - 1] : vendor}</span>
          </In>
        ))}
      </ol>
    </div>
  );
}

function Line({ step }: P) {
  return (
    <div className="v2-sc v2-line">
      <p className={'v2-h v2-dim v2-line-w' + (step >= 3 ? ' v2-on' : '')}>Same experience, every stage</p>
      <div className="v2-line-row">
        <span className="v2-d2">Prototype</span>
        <span className={'v2-line-rule' + (step >= 1 ? ' v2-drawn' : '')} aria-hidden="true" />
        <span className={'v2-d2 v2-line-w v2-line-end' + (step >= 1 ? ' v2-on' : '')}>Petabyte</span>
      </div>
      <div className={'v2-line-cap v2-line-w' + (step >= 2 ? ' v2-on' : '')}><span className="v2-b v2-dim">A weekend project</span><span className="v2-b v2-dim">A public company</span></div>
    </div>
  );
}

function Deadline({ step, city }: P) {
  const start = city.build_start ?? city.planned_start, at = step ? (city.build_end ?? start + city.build_min * 60000) : start;
  return (
    <div className="v2-sc v2-mid">
      <p className="v2-h v2-dim">{step ? 'Deadline' : 'You have'}</p>
      <h1 className="v2-dx">{step ? <span className="v2-num">{placeTime(city, at)}</span> : <><span className="v2-num">{city.build_min}</span><span className="v2-unit"> minutes</span></>}</h1>
    </div>
  );
}

function Rules({ step }: P) {
  return (
    <div className="v2-sc v2-rules">
      <ol>{RULES.slice(0, step + 1).map((r, i) => <In key={r} i={i} as="li"><span className="v2-rule-n v2-num">{i + 1}</span><span className="v2-d3">{r}</span></In>)}</ol>
      {step >= RULES.length ? (
        <In i={RULES.length} as="dl" className="v2-who">
          <div><dt className="v2-k">Submit</dt><dd className="v2-b">On the Luma list, signed in with Supabase, checked in at the door.</dd></div>
          <div><dt className="v2-k">Vote</dt><dd className="v2-b">Anyone signed in with a Supabase account.</dd></div>
        </In>
      ) : null}
    </div>
  );
}

function Prizes({ step }: P) {
  const n = CITIES.length * EVENT.finalists;
  if (!HAS_FINAL) return <OneLine line="Bragging rights." top="Tonight's prize" />;
  return (
    <div className="v2-sc v2-prizes">
      <div className="v2-prize">
        <Kicker>1st in this city</Kicker>
        <p className="v2-d3">{cap(PRIZES.city.what ?? 'To be announced')}</p>
        <p className="v2-b v2-dim">and {credits(PRIZE_SHEET.city.winner)} · 2nd and 3rd: {credits(PRIZE_SHEET.city.finalist)}</p>
      </div>
      {step >= 1 ? (
        <In i={1} className="v2-prize">
          <Kicker>Global 1st, from {n} finalists</Kicker>
          <p className="v2-d3">{cap(PRIZES.global.what ?? 'To be announced')}</p>
          <p className="v2-b v2-dim">2nd: {PRIZE_SHEET.global[1].thing} · 3rd: {PRIZE_SHEET.global[2].thing}</p>
        </In>
      ) : null}
    </div>
  );
}

function Submit({ s, step, url }: P) {
  const { name } = useWall();
  return (
    <div className="v2-sc v2-submit">
      <div>
        <Kicker>From {editorOf(s)}, say</Kicker>
        <p className="v2-d3">“{sayIt(name)}”</p>
        <p className="v2-b v2-dim">It works once a host has checked you in.</p>
      </div>
      <div className={'v2-submit-r' + (step >= 1 ? '' : ' v2-hide')} aria-hidden={step < 1}>
        <Kicker>Or on the web</Kicker>
        {url ? <Door url={url} size="small" /> : null}
      </div>
    </div>
  );
}

function Questions({ url }: P) {
  return <div className="v2-sc v2-mid"><h1 className="v2-d1">Questions?</h1>{url ? <div className="v2-corner-qr"><Door url={url} addr={false} /></div> : null}</div>;
}

/* Building and Voting: one live board. The countdown is the largest thing; the count beside it; Broadcast adds the
   tower (drawn by the wall) and the lower third; Keynote shows the leader or the newest in one line. */
function Board(p: P) {
  const { cfg, ev } = useWall(), w = p.world, live = w.phase === 'build' || w.phase === 'vote', at = showsAt(p);
  const lead = !w.hidden ? p.ranked.ranking[0] : null, newest = w.arrivals[0];
  if (!live) return <OneLine top={w.phase === 'done' ? 'Voting has closed' : 'Building starts soon'} line={w.phase === 'done' ? plural(w.total, 'entry') + '.' : 'Get your agent open.'} />;
  return (
    <div className="v2-sc v2-board">
      <Kicker>{w.phase === 'build' ? 'Building and voting' : 'Voting'}</Kicker>
      <p className="v2-dx v2-num v2-count" data-long={Math.ceil(w.left) >= 3600 ? '' : undefined}>{mmss(w.left)}</p>
      <p className="v2-h"><b className="v2-num">{w.total}</b> {w.total === 1 ? 'entry' : 'entries'}<span className="v2-dim"> · {w.hidden ? 'counts at ' + (at ? placeTime(p.city, at) : 'minute ' + EVENT.showAt) : 'counts are live'}</span></p>
      {cfg.dir === 'keynote' ? (
        <p className="v2-b v2-dim v2-board-one">{lead ? <>Leading: <span className="v2-ink">{lead.p.name}</span>, {plural(lead.v, 'vote')}</> : newest ? <>Latest: <span className="v2-ink">{newest.p.name}</span></> : 'No entries yet.'}</p>
      ) : hasVote(ev) ? <p className="v2-b v2-dim v2-board-vote">{TO_VOTE}</p> : null}
    </div>
  );
}

function Showcase(p: P) {
  const all = p.world.all, n = all.length;
  const k = p.show != null ? ((p.show % Math.max(1, n)) + n) % Math.max(1, n) : Math.floor(p.now / 12000) % Math.max(1, n);
  const e = all[k];
  if (!e) return <OneLine line="No entries yet." />;
  return (
    <div className="v2-sc v2-show" key={e.id}>
      <Pic p={e} className="v2-pic v2-show-pic" />
      <div><Kicker>{k + 1} of {n}</Kicker><h1 className="v2-d3">{e.name}</h1><p className="v2-b v2-dim">@{e.handle}</p>{e.pitch ? <p className="v2-b">{e.pitch}</p> : null}</div>
    </div>
  );
}

/* The end of the night. Step 1: the three called up together, no places, in the order they came in (the votes'
   order is not said: the hosts decide). Step 2: the hosts decide (a calm hold). Steps 3 to 5: third, second, first,
   each a reveal package: the place, the picture settling, the name; first in green with the prize. */
function Top3(p: P) {
  const { cfg } = useWall(), top = p.world.ranking.slice(0, EVENT.finalists);
  const talk = talkLeft(p.talkEnds, p.now);
  if (!top.length) return <OneLine top="The top 3" line="No entries in this city yet." />;
  if (p.step < TOP3_PRESENT) return <OneLine top={p.world.phase === 'done' ? 'Voting has closed' : 'Voting closes soon'} line="The top 3." />;
  const came = (o: (typeof top)[number]) => o.at ?? o.r?.a ?? 0, byArrival = top.slice().sort((a, b) => came(a) - came(b));
  if (p.step === TOP3_PRESENT || p.step === TOP3_DECIDE) return (
    <div className="v2-sc v2-three" data-decide={p.step === TOP3_DECIDE ? '' : undefined}>
      <div className="v2-three-h">
        <Kicker>{p.step === TOP3_DECIDE ? 'The judges are choosing the winner of this city' : 'The top 3 by votes · demos'}</Kicker>
        {talk !== null ? <p className="v2-talk v2-num" data-over={talk < 0 ? '' : undefined}>{talkText(talk)}</p> : null}
      </div>
      <ol className="v2-three-l">
        {byArrival.map((r) => (
          <In key={r.p.id} i={TOP3_PRESENT} as="li"><Pic p={r.p} className="v2-pic" /><span className="v2-h">{r.p.name}</span><span className="v2-l v2-dim">@{r.p.handle}</span></In>
        ))}
      </ol>
    </div>
  );
  /* the reveal: the newest place large, the ones before it as a row under it */
  const out = placesOut(p.step), place = out[out.length - 1], r = top[place - 1];
  const before = out.slice(0, -1).sort((a, b) => a - b).map((x) => ({ x, r: top[x - 1] })).filter((o) => o.r);
  return (
    <div className="v2-sc v2-reveal" data-first={place === 1 ? '' : undefined} data-dir={cfg.dir}>
      {r ? <Reveal key={place} place={place} r={r} /> : null}
      {before.length ? <ol className="v2-reveal-was">{before.map((o) => <li key={o.x}><b>{ORD[o.x - 1]}</b> {o.r.p.name}</li>)}</ol> : null}
    </div>
  );
}
function Reveal({ place, r }: { place: number; r: Ranked }) {
  const { reduced } = useWall();
  /* the long pause: the place shows first, the project lands after a held beat */
  const [on, setOn] = useState(reduced);
  useEffect(() => { if (reduced) return; const t = window.setTimeout(() => setOn(true), 1400); return () => window.clearTimeout(t); }, [reduced]);
  return (
    <div className="v2-rev" data-on={on ? '' : undefined}>
      <p className="v2-rev-k">{ORD[place - 1]}</p>
      <div className="v2-rev-b">
        <Pic p={r.p} className="v2-pic v2-rev-pic" />
        <div>
          <h1 className={(r.p.name.length > 22 ? 'v2-d3' : 'v2-d2') + ' v2-rev-n'}>{r.p.name}</h1>
          <p className="v2-b v2-dim">@{r.p.handle}</p>
          {place === 1 && HAS_FINAL ? <p className="v2-b v2-g">Wins {PRIZES.city.what}</p> : null}
        </div>
      </div>
    </div>
  );
}

function Final(p: P) {
  if (!HAS_FINAL) {
    const r = p.world.ranking[0];
    return <OneLine top="The winner" line={r ? r.p.name : 'To come.'} />;
  }
  return (
    <div className="v2-sc v2-mid">
      <Kicker>The final</Kicker>
      <h1 className="v2-d2">{CITIES.length * EVENT.finalists} projects. Three global winners.</h1>
      <p className="v2-b v2-dim">Announced {PICK_WHEN}.</p>
    </div>
  );
}

/* the tour: for now the outside tour in the next tab, as on the classic wall; the live demos on our own database come next */
function Tour() { return <OneLine top="A quick tour" line="Supabase, in ten minutes." />; }

export const V2: Partial<Record<SceneKind, (p: P) => ReactNode>> = {
  doors: Doors, welcome: Welcome, speaker: Speaker, words: WordsSlide, link: WordsSlide, product: WordsSlide,
  question: (p) => <OneLine line={p.s.title} />, needs: Needs, tour: Tour,
  say: () => <OneLine top="You don’t need to know how." line="Say what you want to build." />,
  line: Line, deadline: Deadline, rules: Rules, prizes: Prizes, submit: Submit, questions: Questions,
  building: Board, voting: Board, showcase: Showcase, top3: Top3, final: Final,
};
/* where Broadcast puts up the tower and the lower third */
export const TOWER_ON: SceneKind[] = ['building', 'voting'];
export { TO_SUBMIT };
