'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import saved from '@/saved/stage.config.json';
import { clampStage, STAGE_DOORS, type StageCfg, type StageDir, type StageDoor } from '@/lib/stage/config';
import { defaultDeck, nextWords, stepsOf, visible } from '@/lib/stage/deck';
import { createLocalDriver } from '@/lib/stage/driver';
import { LIVE_VIEWS, type LiveView } from '@/lib/stage/types';
import { labCity, labRow } from '@/lib/stage/lab';
import { worldAt, type Content } from '@/lib/stage/world';
import { StageRemote } from '@/components/stage/remote';
import { StageWall } from '@/components/stage/wall';
import { pressTourKey } from '@/components/stage/keys';
import '@/components/stage/stage.css';
import './bench.css';

/* Two looks on one driver: every press moves both walls, so the owner sees the same scene, step and minute in
   Broadcast and Keynote at once. The minute sets the city's clock (building started that long ago; one 90-minute
   block). The classic look stays the saved one; it can take the second slot to compare. */

const CITY = 'london', NAME = 'London', M = 60000;
const LOOKS: [StageDir, string][] = [['broadcast', 'Broadcast'], ['keynote', 'Keynote'], ['tube', 'Classic']];
const CONTENT: Content[] = ['seeded', 'none', 'many', 'long', 'tie'];

export function StageBench({ first, show: start }: { first: number; show?: string }) {
  const [driver] = useState(() => {
    /* the sample deck, with What was built shown so it can be scouted */
    const deck = defaultDeck(CITY, true).map((s) => (s.kind === 'showcase' ? { ...s, hidden: false } : s));
    return createLocalDriver({ deck, row: labRow(CITY, visible(deck)[0].id), city: labCity(CITY, first), channel: 'dev-stage-v4' });
  });
  useEffect(() => () => driver.close(), [driver]);
  const snap = useSyncExternalStore(driver.subscribe, driver.get, driver.get);
  const deck = visible(snap.deck), cur = deck.find((s) => s.id === snap.row.scene) ?? deck[0];
  const [min, setMin] = useState<number | null>(null);
  const [content, setContent] = useState<Content>('seeded');
  const [right, setRight] = useState<StageDir>('keynote');
  /* both walls, or one at the page's full width (?show=broadcast in the address does the same) */
  /* the projector view: the wall as a room might see it (deck plan, section 6): off, a washed projector (lower contrast,
     a slight blur), or the back row (the wall at the size it reads from about 15 m). A page cannot slow the browser's
     own frames, so the 30 fps check is a Lapse take recorded at 30 fps. */
  const [proj, setProj] = useState<'off' | 'wash' | 'back'>('off');
  const [show, setShow] = useState<'both' | StageDir>(() => (LOOKS.some(([d]) => d === start) ? start as StageDir : 'both'));
  const base = clampStage(saved as Partial<StageCfg>);
  /* the way in (the QR and its address): its look, the code's width, the address on one line or two; Save writes them
     to saved/stage.config.json with the rest of the saved look */
  const [door, setDoor] = useState({ door: base.door, doorQr: base.doorQr, doorSplit: base.doorSplit });
  const [said, setSaid] = useState('');
  const cfgOf = (dir: StageDir): StageCfg => ({ ...base, ...door, dir });
  const save = async () => {
    const cfg = { ...(saved as object), ...door };
    try { await navigator.clipboard.writeText(JSON.stringify(cfg, null, 2)); } catch { /* the file is what counts */ }
    const r = await fetch('/api/save?name=stage', { method: 'POST', body: JSON.stringify(cfg) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) as { path?: string; error?: string } : {};
    setSaid(j.path ? 'Saved to ' + j.path : (j.error || 'Copied, not saved'));
  };

  /* the minute: building started `m` minutes ago; null puts the clock back to before the start */
  const setMinute = (m: number | null) => {
    setMin(m);
    if (m === null) { driver.setCity({ build_start: null, build_end: null, vote_end: null }); return; }
    const start = Date.now() - m * M;
    driver.setCity({ build_start: start, build_end: start + 90 * M, vote_end: start + 90 * M });
  };
  const go = (id: string, step = 0) => driver.setRow({ scene: id, step, timer: { ...snap.row.timer, ends_at: null, paused_left: null } });

  /* for the stills script: jump to a scene and step, set the minute and the entries */
  useEffect(() => {
    const w = window as unknown as { bench?: object };
    w.bench = {
      go: (i: number, step = 0) => { const d = visible(driver.get().deck)[i]; if (d) driver.setRow({ scene: d.id, step, timer: {} }); },
      minute: (m: number | null) => setMinute(m), content: (c: Content) => setContent(c),
      talk: (secs: number) => driver.setRow({ timer: { ...driver.get().row.timer, ends_at: Date.now() + secs * 1000 } }),
      scenes: () => visible(driver.get().deck).map((x) => x.kind + ':' + stepsOf(x)),
      view: (v: LiveView) => void driver.send({ t: 'live', v }),
      pick: (i: number) => { const ids = [...document.querySelectorAll<HTMLElement>('.dsb-walls [data-pid]')].map((b) => b.dataset.pid!); void driver.send({ t: 'pick', id: ids[i] ?? null }); },
    };
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || (t.tagName === 'BUTTON' && e.key === ' '))) return;
      if (pressTourKey(e)) return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); void driver.send({ t: 'next' }); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); void driver.send({ t: 'back' }); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [driver]);

  return (
    <main className="dsb">
      <header className="dsb-bar">
        <div className="dsb-keys">
          <button type="button" onClick={() => void driver.send({ t: 'back' })}>Back</button>
          <button type="button" className="dsb-pri" onClick={() => void driver.send({ t: 'next' })}>Next</button>
          <span className="dsb-next">Next: {nextWords(snap.deck, cur?.id ?? '', snap.row.step, !!snap.city.build_start)}</span>
          {cur?.kind === 'top3' ? <button type="button" onClick={() => void driver.send({ t: 'talk' })}>Talk timer</button> : null}
        </div>
        {cur?.kind === 'building' ? (
          <div className="dsb-keys" role="group" aria-label="Live view">
            {LIVE_VIEWS.filter(([v]) => v !== 'spot').map(([v, l]) => <button key={v} type="button" aria-pressed={(snap.row.timer.live ?? 'auto') === v && !snap.row.timer.pick} onClick={() => void driver.send({ t: 'live', v })}>{l}</button>)}
          </div>
        ) : null}
        <label className="dsb-min">
          <span>Minute {min === null ? 'before the start' : min}</span>
          <input type="range" min={-1} max={95} value={min ?? -1} onChange={(e) => { const v = Number(e.target.value); setMinute(v < 0 ? null : v); }} />
        </label>
        <label>Entries <select value={content} onChange={(e) => setContent(e.target.value as Content)}>{CONTENT.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Projector <select value={proj} onChange={(e) => setProj(e.target.value as 'off' | 'wash' | 'back')}><option value="off">Off</option><option value="wash">Washed out</option><option value="back">Back row</option></select></label>
        <label>Show <select value={show} onChange={(e) => setShow(e.target.value as 'both' | StageDir)}><option value="both">Both</option>{LOOKS.map(([d, l]) => <option key={d} value={d}>{l} only</option>)}</select></label>
        <label>QR <select value={door.door} onChange={(e) => setDoor({ ...door, door: e.target.value as StageDoor })}>{STAGE_DOORS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select></label>
        <label className="dsb-min"><span>QR {door.doorQr}</span><input type="range" min={240} max={440} step={10} value={door.doorQr} onChange={(e) => setDoor({ ...door, doorQr: Number(e.target.value) })} /></label>
        <label><input type="checkbox" checked={!!door.doorSplit} onChange={(e) => setDoor({ ...door, doorSplit: e.target.checked ? 1 : 0 })} /> Two lines</label>
        <button type="button" onClick={() => void save()}>Save</button>{said ? <span className="dsb-next" role="status">{said}</span> : null}
        <label>Right <select value={right} onChange={(e) => setRight(e.target.value as StageDir)}>{LOOKS.slice(1).map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select></label>
      </header>
      <nav className="dsb-scenes" aria-label="Scenes">
        {deck.map((s) => (
          <button key={s.id} type="button" aria-current={s.id === cur?.id ? 'true' : undefined} onClick={() => go(s.id)}>
            {s.title}{s.id === cur?.id && stepsOf(s) > 1 ? <span> {snap.row.step + 1}/{stepsOf(s)}</span> : null}
          </button>
        ))}
      </nav>
      <section className="dsb-walls" data-remote="" data-one={show !== 'both' ? '' : undefined}>
        {(show === 'both' ? ['broadcast', right] as StageDir[] : [show]).map((dir) => (
          <figure key={dir} data-proj={proj}>
            <figcaption>{LOOKS.find(([d]) => d === dir)?.[1]}</figcaption>
            <StageWall driver={driver} cfg={cfgOf(dir)} name={NAME} url="https://supabase.com/builderday/city/london" seed={17} content={content} first={first} framed />
          </figure>
        ))}
      </section>
      {/* the host's phone, beside the walls: the views, the spotlight and every other key, on the same driver */}
      <aside className="dsb-remote" aria-label="Remote"><StageRemote driver={driver} name={NAME} first={first} entries={worldAt({ seed: 17, content, city: snap.city, now: driver.now(), rows: 40, arrivals: 500 }).arrivals.map((a) => ({ id: String(a.p.id), name: a.p.name, by: a.p.handle, at: a.at }))} /></aside>
    </main>
  );
}
