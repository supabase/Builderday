'use client';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { isCover, isV2, stageVars, type StageCfg } from '@/lib/stage/config';
import { TO_SUBMIT, TO_VOTE, placeIn, visible } from '@/lib/stage/deck';
import { BD_WALL, hasVote, type WallEvent } from '@/lib/stage/event';
import { worldAt, type Content, type World } from '@/lib/stage/world';
import type { StageDriver } from '@/lib/stage/driver';
import type { CityLive, SceneKind, StageAction } from '@/lib/stage/types';
import { placeTime } from '@/lib/stage/rows';
import { introUrl, isVideoLang, langOf } from '@/lib/stage/video';
import { clampParts, partsVars } from '@/components/board/config';
import partsSaved from '@/saved/parts.config.json';
import { Deadline, DeadlineCtx, Doors, LinkSlide, Line, Needs, Prizes, Question, Questions, Rules, Say, ProductSlide, Speaker, Submit, Tour, Welcome, WordsSlide, type SceneProps } from './intro';
import { Building, Final, Showcase, Top3, Voting, wakeSound, type LiveProps } from './live';
import { Door } from './parts';
import { CoverDeadline, CoverDoors, CoverPrizes, CoverQuestion, CoverQuestions, CoverRules, CoverSay, CoverSpeaker, CoverTour, CoverWelcome, CoverWords } from './cover';
import { Hosted, Mark } from './brand';
import { CoverBuilding, CoverShowcase, CoverVoting } from './board';
import { StageGlobe, v2GlobeOn } from './stage-globe';
import { V2 } from './v2/scenes';
import { Foot, Head, V3 } from './v3/scenes';
import { QrCut } from './v3/media';
import { TourChapterScene } from '@/components/tour/scene';
import { Moves } from '@/components/shared/moves';
import { useTone } from './tone';
import { Wall as WallCtx, useArrival, useReduced, useSecond, useSnap, useAwake } from './use';
import { useStageKeys } from './keys';
import '@/components/board/board.css';
import '@/components/day/explain.css';
import './stage.css';
import './stage-cover.css';

/* The wall: one 16:9 screen, designed at 1920 by 1080 and scaled to whatever shows it (every size is in its own
   pixels, --px). It shows the scene the stage row names, at its step, over the screen's lines and grain; glass objects
   (pictures, the QR, the prize drawings) sit above the lines. Blank and the QR are cuts over any scene. With `keys`, a
   laptop drives it (keys.ts); F for full screen works for anyone. */

const PARTS = partsVars(clampParts(partsSaved));
/* the Supabase tour and How it works exist in Broadcast's look only: the other looks borrow them */
const SCENES: Partial<Record<SceneKind, (p: SceneProps & LiveProps) => ReactNode>> = {
  doors: Doors, welcome: Welcome, speaker: Speaker, words: WordsSlide, link: LinkSlide, product: ProductSlide, question: Question, needs: Needs, tour: Tour, say: Say,
  line: Line, deadline: Deadline, rules: Rules, prizes: Prizes, submit: Submit, questions: Questions,
  building: Building, voting: Voting, showcase: Showcase, top3: Top3, final: Final,
  chapter: TourChapterScene,
};

/* the Builder Day cover's look: its own intro scenes (the live ones stay the boards they are, in its frame) */
const COVER: Partial<Record<SceneKind, (p: SceneProps & LiveProps) => ReactNode>> = {
  welcome: CoverWelcome, doors: CoverDoors, speaker: CoverSpeaker, words: CoverWords, question: CoverQuestion, tour: CoverTour, say: CoverSay,
  deadline: CoverDeadline, rules: CoverRules, prizes: CoverPrizes, questions: CoverQuestions,
  building: CoverBuilding, voting: CoverVoting, showcase: CoverShowcase,
};
/* Cover keeps the globe for the cover and the scenes of one line; Orbit and Print have it on every scene */
const GLOBE_ON: SceneKind[] = ['welcome', 'question', 'tour', 'say', 'questions'];
/* the scenes that need the whole height: no Hosted by along the bottom */
const NO_FOOT: SceneKind[] = ['welcome', 'doors', 'needs', 'submit', 'building', 'voting', 'showcase', 'top3', 'final', 'chapter'];
const NO_TOP: SceneKind[] = ['welcome', 'doors'];

/* the scene for a kind, in the cover's look when the direction has it */
function SceneOf({ kind, cover, v2, dir, ...p }: SceneProps & LiveProps & { kind: SceneKind; cover: boolean; v2: boolean; dir: string }) {
  const C = (v2 && dir === 'broadcast' && V3[kind]) || (v2 && V2[kind]) || (cover && COVER[kind]) || SCENES[kind] || V3[kind];
  return <C {...p} />;
}

export type WallProps = {
  driver: StageDriver; cfg: StageCfg; name: string; url: string; seed: number; content: Content; first: number;
  /* a laptop driving with keys (the host's own, or the lab) */
  keys?: boolean;
  /* the lab's wall is framed: no full screen, keys only while the pointer or focus is in the lab */
  framed?: boolean;
  /* a copy of the wall beside the remote: it shows what the screen shows but is not a screen, so it never counts
     towards "Screen connected" */
  mirror?: boolean;
  /* the projector's copy, drawn by the laptop's page into the projector's window: a mirror whose tour copies the live slide */
  proj?: boolean;
  className?: string;
  /* the place's event: Builder Day unless the page says otherwise */
  event?: WallEvent;
  /* the numbers behind the live scenes: the seeded world by default; the real pages pass the snapshots' */
  source?: (o: { city: CityLive; now: number; rows: number; arrivals: number }) => World;
  /* moments the ranking crosses the second they pass instead of at the next tick (lib/stage/live-world.ts stageMarks) */
  marks?: readonly number[];
};

export function StageWall({ driver, cfg, name, url, seed, content, first, keys = false, framed = false, mirror: mirrorIn = false, proj = false, className, source, marks, event = BD_WALL }: WallProps) {
  const mirror = mirrorIn || proj;
  const snap = useSnap(driver), now = useSecond(driver, first), reduced = useReduced(), tone = useTone();
  const deck = visible(snap.deck), s = deck.find((x) => x.id === snap.row.scene) ?? deck[0], step = s ? snap.row.step : 0;
  const base = useArrival(s?.id ?? '', step);
  const next = s ? deck[deck.indexOf(s) + 1] : undefined;
  /* the ranking moves on the board tick; counts and the countdown on the second */
  const tickMs = cfg.tick * 1000;
  let tick = Math.floor(now / tickMs) * tickMs;
  for (const m of marks ?? []) if (m > tick && m <= now) tick = m;
  const make = useMemo(() => source ?? ((x: { city: CityLive; now: number; rows: number; arrivals: number }) => worldAt({ seed, content, ...x })), [source, seed, content]);
  const world = useMemo(() => make({ city: snap.city, now, rows: cfg.rows, arrivals: cfg.arrivals }), [make, snap.city, now, cfg.rows, cfg.arrivals]);
  const ranked = useMemo(() => make({ city: snap.city, now: tick, rows: cfg.rows, arrivals: cfg.arrivals }), [make, snap.city, tick, cfg.rows, cfg.arrivals]);
  useEffect(() => (mirror ? undefined : driver.attach()), [driver, mirror]);
  useAwake(!framed);
  const [ask, setAsk] = useState<{ q: string; a: StageAction } | null>(null);
  const [list, setList] = useState(false);
  const [num, setNum] = useState('');
  useStageKeys({ on: keys && snap.can.drive, framed, deck, onAction: (a) => {
    wakeSound();
    const q = driver.ask(a, name, (ms) => placeTime(snap.city, ms));
    if (q) setAsk({ q, a }); else void driver.send(a);
  }, onList: () => setList((v) => !v), ask, onConfirm: () => { if (ask) void driver.send(ask.a); setAsk(null); }, onCancel: () => { setAsk(null); setList(false); }, onNum: setNum });
  const style = { ...stageVars(cfg), ...PARTS } as CSSProperties;
  const ctx = useMemo(() => ({ cfg, name, ev: event, fresh: (i: number) => i > base, reduced, now: driver.now, mirror, proj, cast: driver.cast, onCast: driver.onCast }), [cfg, name, event, base, reduced, driver, mirror, proj]);
  const props = s ? { s, step, city: snap.city, world, now, url, ranked, chart: snap.row.chart_on, talkEnds: snap.row.timer.ends_at ?? null, view: snap.row.timer.view ?? null, show: snap.row.timer.show ?? null,
    live: snap.row.timer.live ?? null, pick: snap.row.timer.pick ?? null, pickAt: snap.row.timer.pick_at ?? null } : null;
  /* a tour chapter keeps the look's head and foot bands but no globe: its slide sits between the bands */
  const tour = s?.kind === 'chapter';
  const dir = cfg.dir;
  const cover = isCover(dir), v2 = isV2(dir), kind = s?.kind;
  const globe = !tour && (v2 ? v2GlobeOn(dir, kind) : cover && (dir !== 'cover' || (!!kind && GLOBE_ON.includes(kind))));
  /* Broadcast's frame (the campaign frames' head and foot bands): the head all night but on the founders' video, which takes the
     whole wall; the foot but on the tour, whose window takes the height, and the video */
  const cast = dir === 'broadcast';
  /* the logo top left and the city top right, on every scene but the two that already say both (the cover looks have
     their own rail, and Broadcast its head band) */
  const top = !cover && !v2 && !cast && !!kind && !NO_TOP.includes(kind);
  return (
    <div className={'sw bd' + (className ? ' ' + className : '')} data-dir={dir} data-tone={tone} style={style} role="region" aria-roledescription="stage" aria-label={'Stage for ' + name + (s ? ': ' + s.title : '')}>
      {/* the motion features the scenes' lists slide with (a reordered ranking, a new arrival, the top 3): without them
          every m.* list on the wall cut instead of moving */}
      <Moves><WallCtx.Provider value={ctx}>
        <DeadlineCtx.Provider value={{ deadline: snap.row.timer.deadline ?? null }}>
          {v2 ? <StageGlobe cfg={cfg} kind={kind} city={snap.city.id} reduced={reduced} off={!globe} /> : globe ? <StageGlobe cfg={cfg} kind={kind} city={snap.city.id} reduced={reduced} /> : null}
          {cover && !v2 && kind !== 'welcome' && kind !== 'video' ? (
            <div className="stc-rail" aria-hidden="true">
              <Mark size="small" />
              <p className="stc-lab">{s ? s.title + ' · ' + name : name}</p>
            </div>
          ) : null}
          {top ? (
            <div className="sw-top" aria-hidden="true">
              <Mark size="small" />
              <p className="sw-top-city">{name}</p>
            </div>
          ) : null}
          {cover && !v2 && cfg.hosted && kind && kind !== 'video' && !NO_FOOT.includes(kind) ? <div className="stc-foot"><Hosted partners={snap.city.partners} /></div> : null}
          {cast && props && kind !== 'video' ? <Head p={props} title={s!.title} place={placeIn(snap.deck, s!.id)} /> : null}
          {cast && props && kind !== 'tour' && kind !== 'video' ? <Foot p={props} /> : null}
          <div className="sw-in" data-kind={s?.kind} data-cover={cover ? '' : undefined} data-top={top ? '' : undefined}>
            {/* a scene leaves before the next comes in (on the broadcast look; the others cut, as they always have) */}
            {(() => {
              const scene = s && props ? <SceneOf kind={s.kind} cover={cover} v2={v2} dir={dir} {...props} /> : null, key = s ? s.id + (cover ? ':c' : v2 ? ':' + dir : '') : '';
              if (!scene) return <div className="st-sc st-mid"><p className="st-h st-2">The deck is empty.</p></div>;
              /* slide to slide is a cut on every look (deck plan: the frame never moves, the change does; fades read as
                 mush on a 30 fps projector) */
              return <div className="sw-scene" key={key}>{scene}</div>;
            })()}
            {snap.row.timer.qr && v2 ? <QrCut url={url} submit={TO_SUBMIT.replace(/^To submit, s/, 'S')} vote={hasVote(event) ? TO_VOTE : null} /> : null}
            {snap.row.timer.qr && !v2 ? <div className="sw-qr"><p className="st-h">To submit</p><Door url={url} /><p className="st-l st-key">{TO_SUBMIT.replace(/^To submit, s/, 'S')}</p>{hasVote(event) ? <p className="st-l st-2">{TO_VOTE}</p> : null}</div> : null}
            {list ? <ol className="sw-list">{deck.map((x, i) => <li key={x.id} data-on={x.id === s?.id ? '' : undefined}><span>{i + 1}</span>{x.title}</li>)}</ol> : null}
            {num ? <p className="sw-num st-k">Scene {num}, Enter to go</p> : null}
            {ask ? <div className="sw-ask" role="alertdialog" aria-label={ask.q}><p>{ask.q}</p><p className="st-2">Enter to go ahead, Esc or Back to cancel.</p></div> : null}
          </div>
          {/* the founders' video starts loading while the slide before it is on, so it plays the moment its slide comes up */}
          {next?.kind === 'video' && !mirror ? <video className="sw-warm" src={introUrl(isVideoLang(next.data.lang) ? next.data.lang : langOf(next.city))} preload="auto" muted playsInline aria-hidden="true" tabIndex={-1} /> : null}
          <div className="sw-lines" aria-hidden="true" />
          {snap.row.blank ? <div className="sw-blank" role="img" aria-label="The wall is blank" /> : null}
        </DeadlineCtx.Provider>
      </WallCtx.Provider></Moves>
    </div>
  );
}
