'use client';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { StageCfg } from '@/lib/stage/config';
import { createLocalDriver, type StageDriver } from '@/lib/stage/driver';
import { createRealtimeDriver } from '@/lib/stage/realtime';
import { stageMarks, worldFromSnap } from '@/lib/stage/live-world';
import type { CityLive, StageRow, SceneRow, StageSnap } from '@/lib/stage/types';
import type { World } from '@/lib/stage/world';
import { BD_WALL, rankBy, type WallEvent } from '@/lib/stage/event';
import { rankOrder } from '@/lib/event/snapshot';
import type { CitySnap, DaySnap } from '@/lib/event/snapshot';
import { REFRESH_EVENT } from '@/lib/test-run';
import { stageCity, stageDrive } from '@/app/desk/[city]/remote/actions';
import { StageWall } from './wall';
import { StageRemote } from './remote';
import { ProjectorBar } from './projector';
import { useSnap } from './use';
import { useAfterMarks } from '@/lib/after-marks';
import { at } from '@/lib/routes';

/* The real wall (/city/<id>/stage) and the real remote (/desk/<id>/remote). With the backend reachable both run on
   the Realtime driver, and the wall draws the city's own numbers (the snapshots the pages read, every few seconds).
   Without it the wall runs the local driver on the seeded day and says so in a corner; the remote does not run. */

export type Live = { stage: { deck: SceneRow[]; row: StageRow; city: CityLive }; can: StageSnap['can']; url: string; anon: string; talkMin: number };
export type WallStart = { city: string; name: string; url: string; cfg: StageCfg; first: number; seed: number; live: Live | null; local: { deck: SceneRow[]; row: StageRow; city: CityLive } | null; note: string; event?: WallEvent };

const realtime = (id: string, l: Live): StageDriver => createRealtimeDriver({
  url: l.url, anon: l.anon, start: l.stage, can: l.can, talkMin: l.talkMin,
  send: (a, seen) => stageDrive(id, a, seen), refresh: () => stageCity(id),
});

/* the city's numbers for the wall: its snapshot every few seconds, the other nine every half minute */
function useNumbers(id: string, on: boolean, others = true, live?: CityLive) {
  const [snap, setSnap] = useState<CitySnap | null>(null);
  const [day, setDay] = useState<DaySnap | null>(null);
  const readCity = useRef<() => void>(() => {});
  useEffect(() => {
    if (!on) return;
    let stop = false;
    const get = async <T,>(u: string, f: (v: T) => void) => { try { const r = await fetch(at(u), { cache: 'no-store' }); if (r.ok && !stop) f(await r.json() as T); } catch { /* the next read tries again */ } };
    const city = () => get<CitySnap>('/api/city/' + id + '/snapshot', setSnap), all = async () => { if (others) await get<DaySnap>('/api/day/snapshot', setDay); };
    void city(); void all();
    readCity.current = () => { if (!stop) void city(); };
    /* a hidden page asks nothing; it reads both again when it is back (below) */
    const seen = () => document.visibilityState === 'visible';
    const a = window.setInterval(() => { if (seen()) void city(); }, 5000), b = window.setInterval(() => { if (seen()) void all(); }, 30000);
    /* a page that was hidden, frozen or offline reads both again as soon as it is back */
    const back = () => { if (document.visibilityState === 'visible') { void city(); void all(); } };
    document.addEventListener('visibilitychange', back); document.addEventListener('resume', back);
    window.addEventListener(REFRESH_EVENT, back);
    window.addEventListener('online', back); window.addEventListener('pageshow', back);
    return () => {
      window.removeEventListener(REFRESH_EVENT, back);
      stop = true; window.clearInterval(a); window.clearInterval(b);
      document.removeEventListener('visibilitychange', back); document.removeEventListener('resume', back);
      window.removeEventListener('online', back); window.removeEventListener('pageshow', back);
    };
  }, [id, on, others]);
  /* a host's press (start, end of building, close) reaches the wall through Realtime at once: read the numbers now too */
  const press = live ? [live.build_start, live.build_end, live.vote_end].join() : '';
  useEffect(() => { if (on && press) readCity.current(); }, [on, press]);
  /* and just after each of the wall's own moments (the reveal, the close): what is hidden is decided by the server at the
     moment it answers, so the counts come with the first read after; a second read covers a clock a little ahead */
  const marks = useMemo(() => (live ? stageMarks(live, snap) : []), [live, snap]);
  useAfterMarks(on, marks, readCity);
  return { snap, day, marks, reread: readCity };
}

export function StageLive({ start }: { start: WallStart }) {
  const [driver] = useState<StageDriver>(() => start.live ? realtime(start.city, start.live) : createLocalDriver({ ...start.local!, talkMin: start.cfg.talkMin }));
  useEffect(() => () => driver.close(), [driver]);
  const { city: cityLive, row } = useSnap(driver);
  const { snap, day, marks, reread } = useNumbers(start.city, !!start.live, true, cityLive);
  /* every move of the wall reads the city's numbers again: the hosts set 1st to 3rd at the desk moments before the
     reveal, and a read up to five seconds old would call up the order by votes. A reveal holds its project back
     long enough for this read to land (Reveal in v3/scenes.tsx) */
  useEffect(() => { if (start.live) reread.current(); }, [start.live, reread, row.scene, row.step]);
  /* the ranking counts what the place's event says (Builder Day: every vote, as always) */
  const ev = start.event ?? BD_WALL;
  const by = useCallback((done: boolean) => rankBy(ev, done), [ev]);
  const source = useCallback((o: { city: CityLive; now: number; rows: number; arrivals: number }): World => worldFromSnap({ snap, day, ...o, by }), [snap, day, by]);
  /* the pointer hides after two seconds without moving */
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let id = 0;
    const move = () => { setIdle(false); window.clearTimeout(id); id = window.setTimeout(() => setIdle(true), 2000); };
    move(); window.addEventListener('pointermove', move);
    return () => { window.clearTimeout(id); window.removeEventListener('pointermove', move); };
  }, []);
  return (
    <main className="sp" data-idle={idle ? '' : undefined}>
      <StageWall driver={driver} cfg={start.cfg} name={start.name} url={start.url} seed={start.seed} content="seeded" first={start.first} keys source={start.live ? source : undefined} marks={start.live ? marks : undefined} event={ev} />
      {start.note ? <p className="sp-note" role="status">{start.note}</p> : null}
    </main>
  );
}

/* the remote's page on a laptop or any window this wide shows the wall on the left, the remote on the right */
const WIDE = '(min-width: 1100px)';
const onWide = (f: () => void) => { const m = window.matchMedia(WIDE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); };
const useWide = () => useSyncExternalStore(onWide, () => window.matchMedia(WIDE).matches, () => false);

/* `run` (/city/<id>/stage?remote): the stage itself runs here, beside the remote, on the laptop that feeds the projector.
   The wall is the real one (it counts as the screen, its tour slides are pressed and dragged right here, with no copy
   and no round trip), and the projector's window holds a second wall this page draws (projector.tsx). */
export function RemoteLive({ city, name, first, live, event = BD_WALL, wall, run = false }: { city: string; name: string; first: number; live: Live; event?: WallEvent; wall: { cfg: StageCfg; url: string; seed: number }; run?: boolean }) {
  const [driver] = useState<StageDriver>(() => realtime(city, live));
  useEffect(() => () => driver.close(), [driver]);
  const wide = useWide() || run;
  /* the city's entries for the host's pick, newest first (the snapshot every few seconds, as the wall reads it); with
     the wall beside it, the other cities too, as the wall reads them */
  const cityLive = useSnap(driver).city;
  const { snap, day, marks } = useNumbers(city, true, wide, cityLive);
  const entries = snap ? snap.entries.slice().sort((a, b) => b.created - a.created).map((e) => ({ id: String(e.no), name: e.name, by: e.by ?? '', at: e.created })) : null;
  /* the top 3 for the host to prepare (Top 3 on the remote): the city page's order, the hosts' places first */
  const top = snap ? snap.entries.slice().sort(rankOrder).slice(0, 3).map((e) => ({ id: String(e.no), name: e.name, by: e.by ?? '', url: e.url, picture: e.picture, place: e.fin ?? null })) : null;
  const by = useCallback((done: boolean) => rankBy(event, done), [event]);
  const source = useCallback((o: { city: CityLive; now: number; rows: number; arrivals: number }): World => worldFromSnap({ snap, day, ...o, by }), [snap, day, by]);
  return (
    <main className="sp-rm" data-wide={wide ? '' : undefined} data-run={run ? '' : undefined}>
      {run ? (
        <section className="sp-rm-wall" aria-label="The stage">
          <ProjectorBar title={name + ' stage'} wall={<StageWall driver={driver} cfg={wall.cfg} name={name} url={wall.url} seed={wall.seed} content="seeded" first={first} source={source} marks={marks} event={event} framed proj />} />
          <div className="sp-rm-cap">
            <StageWall driver={driver} cfg={wall.cfg} name={name} url={wall.url} seed={wall.seed} content="seeded" first={first} source={source} marks={marks} event={event} framed />
          </div>
        </section>
      ) : wide ? (
        <section className="sp-rm-wall" data-copy="" aria-label="What the screen shows">
          {/* what this copy is, and the faster way when this laptop is the one on the projector */}
          <p className="sp-proj sp-proj-l">A copy of the stage, a moment behind it. Is this laptop the one on the projector?&nbsp;<a href={at('/city/' + city + '/stage?remote')}>Run the stage here instead</a></p>
          <StageWall driver={driver} cfg={wall.cfg} name={name} url={wall.url} seed={wall.seed} content="seeded" first={first} source={source} marks={marks} event={event} framed mirror />
        </section>
      ) : null}
      <StageRemote driver={driver} name={name} first={first} event={event} entries={entries} top={top} />
    </main>
  );
}
