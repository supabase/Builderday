'use client';
/* An event's own screens on the desk:
   - Overview: what needs a look first (places that are late, places live now, places with no Luma event), then every
     place by its local start, and a row opens the place.
   - Places: add a place by picking its Luma event from the calendar (or by hand), and remove an empty one.
   - Format: the name and day, and the seven rules (block, voting, counts, scouts, finalists), locked once a place starts.
   - Final: each place's finalists, the global 1st to 3rd entered as they are said, and Publish. */
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from '@ui-sdk/react/number-input';
import { clockText, FINAL_VOTES, type DeskAct, type DeskState } from '@/lib/event/desk';
import { formatLine, formatProblem, rankUnit, type Format } from '@/lib/event/format';
import { EVENT } from '@/lib/day-data';
import { productNames } from '@/lib/reactions';
import { at as at0 } from '@/lib/routes';
import { useSecond } from './today';
import { m } from 'motion/react';
import { rootTimes } from '@/components/shared/moves';
import { countdown } from '@/components/final/window';
import { ord } from '@/lib/format';
import { Sec, Status, usePress, useUnsaved, IconGo, More, type Ask } from './parts';
import { dayText } from './events';
import './event.css';

type City = DeskState['cities'][number];
const evOf = (s: DeskState) => s.events.find((e) => e.id === s.event)!;
const byStart = (s: DeskState) => s.cities.slice().sort((a, b) => a.planned - b.planned);

/* a span of time in plain words: "40 min", "3 h", "2 d" */
function span(ms: number): string {
  const m = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (m < 60) return m + ' min';
  if (m < 36 * 60) return Math.round(m / 60) + ' h';
  return Math.round(m / 1440) + ' d';
}
/* an instant at a place, spelled out: "Thu 10 Dec, 18:00" */
function when(ms: number, offset: number): string {
  const d = new Date(ms + offset * 60000);
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + ', ' + clockText(ms, offset);
}
const zoneCity = (z: string) => (z.split('/').pop() || z).replace(/_/g, ' ');

/* where a place stands now, in two to four words */
type Phase = { key: 'next' | 'late' | 'build' | 'vote' | 'done'; word: string };
function phaseOf(c: City, now: number): Phase {
  if (c.buildStart == null) return now >= c.planned ? { key: 'late', word: 'Late by ' + span(now - c.planned) } : { key: 'next', word: 'In ' + span(c.planned - now) };
  if (now < (c.buildEnd ?? 0)) return { key: 'build', word: 'Building, ' + span(c.buildEnd! - now) + ' left' };
  if (now < (c.voteEnd ?? 0)) return { key: 'vote', word: 'Voting, ' + span(c.voteEnd! - now) + ' left' };
  return { key: 'done', word: 'Ended' };
}
const isLive = (p: Phase) => p.key === 'build' || p.key === 'vote';

/* a list of names as a sentence: "Manta, Seoul and Lima" */
function names(nodes: ReactNode[]): ReactNode[] {
  return nodes.flatMap((n, i) => (i === 0 ? [n] : [i === nodes.length - 1 ? ' and ' : ', ', n]));
}

/* ---------------------------------------------------------------- Overview */
export function Overview({ s, now, act, ask, open }: { s: DeskState; now: number; act: DeskAct; ask: (a: Ask) => void; open: (id: string) => void }) {
  const ev = evOf(s);
  const { busy, said, run } = usePress(act);
  const sum = s.overview.reduce((a, p) => ({ listed: a.listed + p.listed, inRoom: a.inRoom + p.inRoom, entries: a.entries + (p.entries ?? 0) }), { listed: 0, inRoom: 0, entries: 0 });
  const known = s.has.indexOf('standings') >= 0 || s.overview.some((p) => p.entries != null);
  const cities = byStart(s);
  const phase = new Map(cities.map((c) => [c.id, phaseOf(c, now)] as const));
  const late = cities.filter((c) => phase.get(c.id)!.key === 'late');
  const live = cities.filter((c) => isLive(phase.get(c.id)!));
  const noLuma = s.luma ? cities.filter((c) => !c.lumaEvent && c.buildStart == null) : [];
  const next = cities.find((c) => phase.get(c.id)!.key === 'next');
  /* an admin starts a place whose host has not: building starts at once there */
  const start = (c: City) => ask({ title: 'Start building in ' + c.name + '?', text: 'Its host has not started yet. The ' + c.buildMin + ' minutes start now and Submit appears on every phone there. This cannot be undone.', yes: 'Start building', danger: true,
    run: () => run('st:' + c.id, 'clock.start', { city: c.id }, () => 'Building has started in ' + c.name + '.') });
  const go = (c: City) => <button key={c.id} type="button" className="de-link" onClick={() => open(c.id)}>{c.name}</button>;
  const calm = !late.length && !live.length && !noLuma.length;
  return (
    <>
      <div className="dk-top">
        <div>
          <h2 className="dk-h">{ev.name}</h2>
          <p className="dk-p">{dayText(ev.day)} · {formatLine(ev.f, ev.places)}</p>
        </div>
      </div>

      {cities.length ? (
        <section className={'de-attn' + (calm ? ' is-calm' : '')} aria-label="Needs a look">
          {late.map((c) => (
            <div key={c.id} className="de-attn-row is-late">
              <span className="de-dot" aria-hidden="true" />
              <div className="de-attn-txt">
                <p><b>{c.name} has not started.</b> It was planned for {clockText(c.planned, c.offset)} {zoneCity(c.zone)} time, {span(now - c.planned)} ago.</p>
                <Status said={said} k={'st:' + c.id} />
              </div>
              {s.can.admin ? <button type="button" className="fm-b de-attn-b" disabled={busy === 'st:' + c.id} aria-busy={busy === 'st:' + c.id} onClick={() => start(c)}>{busy === 'st:' + c.id ? 'Starting…' : 'Start ' + c.name}</button> : null}
            </div>
          ))}
          {live.length ? (
            <div className="de-attn-row is-live">
              <span className="de-dot" aria-hidden="true" />
              <div className="de-attn-txt"><p><b>Live now:</b> {names(live.map((c) => <span key={c.id}>{go(c)} <span className="dk-dim">({phase.get(c.id)!.word.toLowerCase()})</span></span>))}.</p></div>
            </div>
          ) : null}
          {noLuma.length ? (
            <div className="de-attn-row is-warn">
              <span className="de-dot" aria-hidden="true" />
              <div className="de-attn-txt"><p><b>No Luma event:</b> {names(noLuma.map(go))}. Guests there are added by hand until one is linked in the place’s settings.</p></div>
            </div>
          ) : null}
          {calm ? (
            <div className="de-attn-row">
              <span className="de-dot" aria-hidden="true" />
              <div className="de-attn-txt"><p><b>Nothing needs a look.</b> {next ? <>Next to start: {go(next)} at {clockText(next.planned, next.offset)} {zoneCity(next.zone)} time, in {span(next.planned - now)}.</> : 'Every place has ended.'}</p></div>
            </div>
          ) : null}
        </section>
      ) : null}

      <dl className="dk-stats">
        <div><dt>Places</dt><dd>{s.cities.length}</dd></div>
        <div><dt>On the lists</dt><dd>{sum.listed}</dd></div>
        <div><dt>In the room</dt><dd>{sum.inRoom}</dd></div>
        <div><dt>Entries</dt><dd>{known ? sum.entries : <span className="dk-dim">…</span>}</dd></div>
      </dl>
      <Sec title="Places" id="dk-ov" aside="By start time">
        {cities.length ? (
          <table className="dk-tbl dk-ov de-ov">
            <thead><tr><th>Place</th><th>Local start</th><th>Now</th><th className="dk-r">Listed</th><th className="dk-r">In the room</th><th className="dk-r">Entries</th><th>Leading</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>
              {cities.map((c) => {
                const p = s.overview.find((x) => x.id === c.id), ph = phase.get(c.id)!, started = c.buildStart != null;
                const lead = !started ? <span className="dk-dim">Not started</span> : p?.leader === undefined ? <span className="dk-dim">…</span> : p.leader || <span className="dk-dim">None yet</span>;
                return (
                  <tr key={c.id} className="dk-tr-go" onClick={() => open(c.id)}>
                    <td className="dk-lead"><button type="button" className="dk-rowgo" onClick={(e) => { e.stopPropagation(); open(c.id); }}>{c.name}</button>
                      <span className="dk-oneline"><span className="de-tnum">{clockText(c.planned, c.offset)}</span> · <span className={'de-ph is-' + ph.key}>{ph.word}</span>{' · ' + (p?.listed ?? 0) + ' listed'}{p?.entries ? ' · ' + p.entries + ' entries' : ''}{p?.leader ? ' · Leading: ' + p.leader : ''}</span></td>
                    <td className="dk-mid de-tnum">{clockText(c.planned, c.offset)}<span className="dk-dim"> {zoneCity(c.zone)}</span></td>
                    <td className="dk-mid"><span className={'de-ph is-' + ph.key}>{isLive(ph) ? <span className="de-live" aria-hidden="true" /> : null}{ph.word}</span></td>
                    <td className="dk-mid dk-r dk-tnum">{p?.listed ?? 0}</td>
                    <td className="dk-mid dk-r dk-tnum">{p?.inRoom ?? 0}</td>
                    <td className="dk-mid dk-r dk-tnum">{p?.entries == null ? <span className="dk-dim">…</span> : p.entries}</td>
                    <td className="dk-mid">{lead}</td>
                    <td className="dk-go-cell"><span aria-hidden="true"><IconGo /></span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <div className="dk-empty"><b>No places yet</b>Add each room on Places: pick its Luma event, or fill it in by hand.</div>}
      </Sec>
    </>
  );
}

/* ---------------------------------------------------------------- Places */
type LumaEv = { id: string; name: string; start: string; zone: string; url: string; city: string | null; address: string | null; visibility: string; open: boolean; taken: string | null };

/* the local time on a day in a zone, as an instant */
function localToIso(day: string, hhmm: string, zone: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  try {
    const guess = Date.parse(day + 'T' + hhmm + ':00Z');
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
    const off = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) - guess;
    return new Date(guess - off).toISOString();
  } catch { return null; }
}
const localHHMM = (iso: string, zone: string) => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)); } catch { return ''; } };
const localDay = (iso: string, zone: string) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); } catch { return ''; } };
/* a place's name from its Luma event: the city Luma knows, else what follows the last colon or dash in the name */
const placeName = (e: LumaEv) => e.city || (e.name.split(/[:–—|-]\s*/).pop() || e.name).trim().slice(0, 60);
const ZONES: string[] = (() => { try { return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone'); } catch { return ['UTC', 'Europe/London', 'America/New_York', 'Asia/Singapore']; } })();

export function Places({ s, now, act, ask, open }: { s: DeskState; now: number; act: DeskAct; ask: (a: Ask) => void; open: (id: string) => void }) {
  const ev = evOf(s);
  const { busy, said, run, say } = usePress(act);
  const [luma, setLuma] = useState<LumaEv[] | null>(null);
  const [q, setQ] = useState('');
  const blank = { name: '', zone: 'Europe/London', time: '18:00', start: '', lumaEvent: '', luma: '', venue: '' };
  const [f, setF] = useState(blank);
  const [adding, setAdding] = useState(!s.cities.length);
  const load = () => run('luma', 'luma.events', { event: ev.id }, (r) => { setLuma((r.list as LumaEv[]) || []); });
  const pickLuma = (e: LumaEv) => { setF({ name: placeName(e), zone: e.zone, time: localHHMM(e.start, e.zone), start: e.start, lumaEvent: e.id, luma: e.url, venue: e.address || '' }); requestAnimationFrame(() => document.getElementById('dk-pl-name')?.focus()); };
  const shown = useMemo(() => {
    if (!luma) return [];
    const w = q.trim().toLowerCase();
    const day = ev.day;
    return luma.filter((e) => !w || (e.name + ' ' + (e.city || '') + ' ' + (e.address || '')).toLowerCase().indexOf(w) >= 0)
      .sort((a, b) => Number(localDay(b.start, b.zone) === day) - Number(localDay(a.start, a.zone) === day) || Date.parse(a.start) - Date.parse(b.start)).slice(0, 60);
  }, [luma, q, ev.day]);
  const close = () => { setAdding(false); setLuma(null); setF(blank); setQ(''); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    /* a start picked from Luma is kept as Luma has it; a time typed by hand is on the event's day in the place's zone */
    const day = f.lumaEvent && f.start ? localDay(f.start, f.zone) : ev.day;
    const start = f.lumaEvent && f.start && localHHMM(f.start, f.zone) === f.time ? f.start : localToIso(day, f.time, f.zone);
    if (!start) return say('add', 'Check the start time and the time zone.', true);
    run('add', 'place.add', { event: ev.id, name: f.name, zone: f.zone, start, lumaEvent: f.lumaEvent || null, luma: f.luma || null, venue: f.venue || null }, () => { const n = f.name; setF(blank); return n + ' is added, with its own stage and the usual deck.'; });
  };
  const timeDay = f.lumaEvent && f.start ? localDay(f.start, f.zone) : ev.day;
  return (
    <Sec title={'Places in ' + ev.short} id="dk-pl" aside={s.cities.length === 1 ? 'One place' : s.cities.length + ' places'}>
      <Collapsible open={adding} onOpenChange={(o) => (o ? setAdding(true) : close())} className="de-add">
        <div className="de-add-bar">
          <p className="dk-note">Each place is one room with its own list, stage and clock.</p>
          <CollapsibleTrigger className={'fm-b' + (adding ? ' is-quiet' : '')}>{adding ? 'Close' : 'Add a place'}</CollapsibleTrigger>
        </div>
        <CollapsiblePanel className="de-add-p">
          <div className="de-add-card">
            {s.luma ? (
              <div className="dk-luma">
                {luma == null ? (
                  <div className="de-add-luma">
                    <p className="dk-note">Pick the place’s Luma event: its name, time zone, start and address fill in, and its guests come onto the list as Luma approves them.</p>
                    <button type="button" className="fm-b" disabled={busy === 'luma'} aria-busy={busy === 'luma'} onClick={load}>{busy === 'luma' ? 'Reading Luma…' : 'Choose from Luma'}</button>
                    <Status said={said} k="luma" />
                  </div>
                ) : (
                  <>
                    <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-q">Find the Luma event</label>
                      <input id="dk-pl-q" className="fm-i" type="search" autoComplete="off" spellCheck={false} placeholder="City or name" aria-describedby="dk-pl-q-h" value={q} onChange={(e) => setQ(e.target.value)} />
                      <p className="dk-hint" id="dk-pl-q-h">{luma.length} on the calendar; the event’s day first.</p></div>
                    <ul className="dk-pickl" aria-label="Luma events">
                      {shown.map((e) => {
                        const on = f.lumaEvent === e.id;
                        return (
                          <li key={e.id}>
                            <button type="button" className="dk-pickr" aria-pressed={on} disabled={!!e.taken} onClick={() => pickLuma(e)}>
                              <b>{e.name}</b>
                              <span>{new Date(e.start).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: e.zone })} {zoneCity(e.zone)} time{e.address ? ' · ' + e.address : ''}</span>
                              {e.taken ? <span className="dk-dim">Already a place: {e.taken}</span> : e.visibility === 'private' ? <span className="dk-dim">Private on Luma</span> : null}
                            </button>
                          </li>
                        );
                      })}
                      {!shown.length ? <li className="dk-note de-pad">Nothing on the calendar matches “{q}”.</li> : null}
                    </ul>
                  </>
                )}
              </div>
            ) : <p className="dk-note">Luma is not connected on this server, so fill the place in by hand. Its guests are added one by one on Guests.</p>}
            <form className="dk-form" onSubmit={submit}>
              <div className="dk-two">
                <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-name">Name</label><input id="dk-pl-name" className="fm-i" required minLength={2} maxLength={60} autoComplete="off" data-1p-ignore aria-describedby="dk-pl-name-h" value={f.name} onChange={(e) => setF((o) => ({ ...o, name: e.target.value }))} /><p className="dk-hint" id="dk-pl-name-h">Usually the city.</p></div>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-zone">Time zone</label><input id="dk-pl-zone" className="fm-i" required list="dk-zones" autoComplete="off" spellCheck={false} value={f.zone} onChange={(e) => setF((o) => ({ ...o, zone: e.target.value }))} /></div>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-time">Building starts</label><input id="dk-pl-time" className="fm-i" type="time" required aria-describedby="dk-pl-time-h" value={f.time} onChange={(e) => setF((o) => ({ ...o, time: e.target.value }))} /><p className="dk-hint" id="dk-pl-time-h">Local time, {dayText(timeDay)}.</p></div>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-venue">Venue <small>Optional</small></label><input id="dk-pl-venue" className="fm-i" maxLength={120} autoComplete="off" value={f.venue} onChange={(e) => setF((o) => ({ ...o, venue: e.target.value }))} /></div>
              </div>
              <datalist id="dk-zones">{ZONES.map((z) => <option key={z} value={z} />)}</datalist>
              {f.lumaEvent ? <p className="dk-note">Linked to Luma event <b>{f.lumaEvent}</b>. <button type="button" className="dk-t" onClick={() => setF((o) => ({ ...o, lumaEvent: '', luma: '', start: '' }))}>Unlink</button></p> : null}
              <div className="dk-acts-row">
                <button type="submit" className="fm-b is-go" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : f.name ? 'Add ' + f.name : 'Add the place'}</button>
              </div>
              <Status said={said} k="add" />
            </form>
          </div>
        </CollapsiblePanel>
      </Collapsible>

      {s.cities.length ? (
        <ul className="dk-list de-pl">
          {byStart(s).map((c) => {
            const p = s.overview.find((x) => x.id === c.id), k = 'rm:' + c.id, empty = !p || (p.listed === 0 && !p.entries);
            const ph = phaseOf(c, now);
            return (
              <li key={c.id} className="dk-row">
                <div className="dk-who">
                  <b>{c.name}</b>
                  <span className="de-bits"><span className="de-tnum">{when(c.planned, c.offset)} {zoneCity(c.zone)} time</span> <span><span className={'de-ph is-' + ph.key}>{ph.word}</span></span> <span>{(p?.listed ?? 0) + ' listed'}</span>{c.venue ? <> <span>{c.venue}</span></> : null}</span>
                  {!c.lumaEvent ? <span className="de-warn">No Luma event linked: guests are added by hand.</span> : null}
                  <Status said={said} k={k} />
                </div>
                <div className="dk-acts">
                  <More label={'More for ' + c.name} items={[
                    { label: 'Settings', run: () => open(c.id) },
                    empty && { label: 'Remove ' + c.name, danger: true, off: busy === 'gone', run: () => ask({ title: 'Remove ' + c.name + ' from ' + ev.short + '?', text: 'Its stage and deck go with it. Nobody is on its list yet.', yes: 'Remove', danger: true, run: () => run('gone', 'place.remove', { event: ev.id, place: c.id }, () => c.name + ' is removed.') }) },
                  ]} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : !adding ? <div className="dk-empty"><b>No places yet</b>Add one for each room: pick its Luma event, or fill it in by hand.</div> : null}
      <Status said={said} k="gone" />
    </Sec>
  );
}

/* ---------------------------------------------------------------- Format */
/* the seven rules the desk keeps (owner, 2026-12-01), each in minutes or a count; locked once any place has started */
/* and the votes per person (2026-12-07): 0 here for no limit (null saved) */
type Rules = Pick<Format, 'buildMin' | 'publicAt' | 'showAt' | 'scoutAt' | 'scoutBudget' | 'scoutWeight' | 'finalists'> & { voteBudget: number };
const rulesOf = (f: Format): Rules => ({ buildMin: f.buildMin, publicAt: f.publicAt ?? 0, showAt: f.showAt ?? 0, scoutAt: f.scoutAt ?? f.publicAt ?? 0, scoutBudget: f.scoutBudget, scoutWeight: f.scoutWeight, voteBudget: f.voteBudget ?? 0, finalists: f.finalists });
const RULE_KEYS: (keyof Rules)[] = ['buildMin', 'publicAt', 'showAt', 'scoutAt', 'scoutBudget', 'scoutWeight', 'voteBudget', 'finalists'];

export function FormatTab({ s, act, ask }: { s: DeskState; act: DeskAct; ask: (a: Ask) => void }) {
  const ev = evOf(s);
  const { busy, said, run } = usePress(act);
  const [f, setF] = useState<Rules>(() => rulesOf(ev.f));
  const [head, setHead] = useState({ name: ev.name, short: ev.short, day: ev.day });
  /* reset only when another event is opened: the desk re-reads every few seconds and must not wipe what is typed */
  const [was, setWas] = useState(ev.id);
  if (was !== ev.id) { setWas(ev.id); setF(rulesOf(ev.f)); setHead({ name: ev.name, short: ev.short, day: ev.day }); }
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setF((o) => ({ ...o, [k]: v }));
  const first = s.cities.filter((c) => c.buildStart != null).sort((a, b) => a.buildStart! - b.buildStart!)[0];
  const locked = !!first;
  const base = rulesOf(ev.f);
  const ruleDiffs = RULE_KEYS.filter((k) => f[k] !== base[k]).length;
  const rulesChanged = ruleDiffs > 0;
  const headDiffs = Number(head.name !== ev.name) + Number(head.short !== ev.short) + Number(head.day !== ev.day);
  const n = headDiffs + (locked ? 0 : ruleDiffs);
  const problem = formatProblem({ ...ev.f, ...f });
  const changed = n > 0;
  useUnsaved('Format', changed);
  const reset = () => { setF(rulesOf(ev.f)); setHead({ name: ev.name, short: ev.short, day: ev.day }); };
  const save = (e: FormEvent) => { e.preventDefault(); run('fmt', 'event.update', { event: ev.id, ...head, ...(rulesChanged && !locked ? { f: { ...f, voteBudget: f.voteBudget || null } } : {}) }, () => 'Saved.'); };
  const end = f.buildMin;
  const bad = rulesChanged && !locked && !!problem;
  return (
    <form className="dk-fmt de-fmt" onSubmit={save}>
      {locked ? (
        <p className="de-lock">
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>
          <span><b>The rules are locked.</b> {first.name} started building {when(first.buildStart!, first.offset)} {zoneCity(first.zone)} time, so they stay as they are until the event is over. The name and day can still change.</span>
        </p>
      ) : null}

      <fieldset className="de-grp">
        <legend>The event</legend>
        <div className="dk-two">
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-name">Name</label><input id="dk-f-name" className="fm-i" required minLength={2} maxLength={60} autoComplete="off" value={head.name} onChange={(e) => setHead((o) => ({ ...o, name: e.target.value }))} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-short">Short name</label><input id="dk-f-short" className="fm-i" required minLength={2} maxLength={30} autoComplete="off" aria-describedby="dk-f-short-h" value={head.short} onChange={(e) => setHead((o) => ({ ...o, short: e.target.value }))} /><p className="dk-hint" id="dk-f-short-h">For the desk and emails.</p></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-day">Day</label><input id="dk-f-day" className="fm-i" type="date" required aria-describedby="dk-f-day-h" value={head.day} onChange={(e) => setHead((o) => ({ ...o, day: e.target.value }))} /><p className="dk-hint" id="dk-f-day-h">{head.day ? longDay(head.day) + '. ' : ''}Each place keeps its own start time.</p></div>
        </div>
      </fieldset>

      <p className="de-fmt-lede">Every minute counts from when a place’s host starts building.</p>
      <div className="de-pair">
      <fieldset className="de-grp" disabled={locked}>
        <legend>Timing</legend>
        <div className="dk-two">
          <Num id="dk-f-b" label="The block lasts" unit="min" hint="Building, submitting and voting all close at the end." min={15} max={600} value={f.buildMin} onNum={(v) => set('buildMin', v)} />
        </div>
      </fieldset>
      {ev.places > 1 ? (
        <fieldset className="de-grp" disabled={locked}>
          <legend>Final</legend>
          <div className="dk-two">
            <Num id="dk-f-n" label="To the final from each place" hint={f.finalists * ev.places + ' finalists in all, from ' + ev.places + ' places.'} min={1} max={20} value={f.finalists} onNum={(v) => set('finalists', v)} />
          </div>
        </fieldset>
      ) : null}
      </div>
      <fieldset className="de-grp" disabled={locked}>
        <legend>Voting</legend>
        <div className="dk-two">
          <Num id="dk-f-po" label="Voting opens at minute" hint="For everyone signed in." min={0} max={end - 1} value={f.publicAt ?? 0} onNum={(v) => set('publicAt', v)} />
          <Num id="dk-f-sh" label="Counts shown from minute" hint="Before this, the ranking is in arrival order." min={0} max={end - 1} value={f.showAt ?? 0} onNum={(v) => set('showAt', v)} />
          <Num id="dk-f-vb" label="Votes per person" hint="In one place, one per project. A scout’s own votes are apart. 0: no limit." min={0} max={100} value={f.voteBudget} onNum={(v) => set('voteBudget', v)} />
        </div>
      </fieldset>
      <fieldset className="de-grp" disabled={locked}>
        <legend>Scouts</legend>
        <div className="dk-two">
          <Num id="dk-f-ja" label="Scouts vote from minute" min={0} max={end - 1} value={f.scoutAt ?? 0} onNum={(v) => set('scoutAt', v)} />
          <Num id="dk-f-bud" label="Votes per scout" hint="Several can go on one project." min={1} max={1000} value={f.scoutBudget} onNum={(v) => set('scoutBudget', v)} />
          <Num id="dk-f-w" label="A scout’s vote counts as" unit="votes" hint={'A scout’s ' + f.scoutBudget + ' votes add up to ' + f.scoutBudget * f.scoutWeight + '.'} min={1} max={20} value={f.scoutWeight} onNum={(v) => set('scoutWeight', v)} />
        </div>
      </fieldset>
      {ev.id === EVENT.id ? <p className="dk-note">The public pages describe Builder Day’s rules in their own words. If you change a minute here, tell whoever edits the pages.</p> : null}

      <div className={'dk-savebar de-save' + (changed ? ' is-dirty' : '')}>
        <p className={'dk-status' + (bad || (said?.key === 'fmt' && said.error) ? ' is-error' : '')}>{bad ? problem : changed ? (n === 1 ? 'One change' : n + ' changes') + ' not saved.' : said?.key === 'fmt' ? said.text : 'Everything is saved.'}</p>
        <div className="de-save-b">
          {changed ? <button type="button" className="fm-b is-quiet" onClick={reset} disabled={busy === 'fmt'}>Reset</button> : null}
          <button type="submit" className="fm-b is-go" disabled={!changed || bad || busy === 'fmt'} aria-busy={busy === 'fmt'}>{busy === 'fmt' ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>

      {s.me.super ? (
        <Sec title={ev.archived ? 'Archived' : 'Archive'} id="dk-f-arch">
          <p className="dk-note">{ev.archived ? 'This event is in the archive: it is kept, and off the list of events.' : 'When it is over, archive it: everything is kept, and it moves to the bottom of Events.'}</p>
          <div className="dk-acts-row"><button type="button" className="fm-b" disabled={busy === 'arch'} onClick={() => ev.archived ? run('arch', 'event.archive', { event: ev.id, archived: false }, () => 'Back on the list.') : ask({ title: 'Archive ' + ev.short + '?', text: 'Nothing is deleted. It moves to the archive, and can be brought back.', yes: 'Archive', run: () => run('arch', 'event.archive', { event: ev.id }, () => 'Archived.') })}>{ev.archived ? 'Bring it back' : 'Archive the event'}</button></div>
          <Status said={said} k="arch" />
        </Sec>
      ) : null}
    </form>
  );
}
const longDay = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/* a whole number with steps either side; it passes on a number only when there is one, and a fieldset can disable it */
function Num({ id, label, hint, unit, min, max, value, onNum }: { id: string; label: string; hint?: string; unit?: string; min: number; max: number; value: number; onNum: (v: number) => void }) {
  return (
    <div className="dk-f">
      <label className="dk-l" htmlFor={id}>{label}</label>
      <NumberInput value={value} min={min} max={Math.max(min, max)} step={1} required onValueChange={(v) => { if (v != null && !isNaN(v)) onNum(Math.trunc(v)); }}>
        <NumberInputGroup className="de-num">
          <NumberInputDecrement className="de-num-b" aria-label={'One less: ' + label}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" /></svg></NumberInputDecrement>
          <NumberInputControl id={id} className="de-num-i" aria-describedby={hint ? id + '-h' : undefined} />
          {unit ? <span className="de-num-u" aria-hidden="true">{unit}</span> : null}
          <NumberInputIncrement className="de-num-b" aria-label={'One more: ' + label}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8M8 4v8" /></svg></NumberInputIncrement>
        </NumberInputGroup>
      </NumberInput>
      {hint ? <p className="dk-hint" id={id + '-h'}>{hint}</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- Final */
const PLACE_WORD = ['1st', '2nd', '3rd'];
export function Final({ s, now, act, ask }: { s: DeskState; now: number; act: DeskAct; ask: (a: Ask) => void }) {
  const ev = evOf(s);
  const { busy, said, run } = usePress(act);
  const unit = rankUnit(ev.f);
  const cityName = (id: string) => s.cities.find((x) => x.id === id)?.name || id;
  const at = (place: number) => s.picks.find((p) => p.place === place);
  const placeOf = (city: string, no: number) => s.picks.find((p) => p.city === city && p.no === no)?.place;
  const shown = s.picksShown != null;
  const loading = s.has.indexOf('standings') < 0 && !s.finalists.length;
  const cities = byStart(s);
  const withList = cities.filter((c) => s.finalists.some((x) => x.city === c.id));
  const without = cities.filter((c) => !s.finalists.some((x) => x.city === c.id));
  return (
    <>
      {!loading ? <TeamVote s={s} now={now} act={act} ask={ask} /> : null}
      <Sec title="Global winners" id="dk-fin-w" aside={shown ? 'On the site' : s.picks.length ? 'Not on the site yet' : 'Not entered'}>
        <p className="dk-note">{cap(ev.f.pickers || 'the pickers')} choose the global 1st, 2nd and 3rd from the {ev.f.finalists * s.cities.length} finalists. Enter them below as they are decided; the site shows them only once you publish.</p>
        <ol className="dk-list de-wins">
          {[1, 2, 3].map((n) => {
            const p = at(n);
            return (
              <li key={n} className="dk-row">
                <div className="dk-who de-win"><span className="de-place">{PLACE_WORD[n - 1]}</span><span><b>{p ? p.name : <span className="dk-dim">Not entered yet</span>}</b>{p ? <span className="de-sub">From {cityName(p.city)}</span> : null}</span>
                  <Status said={said} k={'clr' + n} /></div>
                {p ? <div className="dk-acts"><More label={'More for ' + PLACE_WORD[n - 1]} items={[{ label: 'Clear ' + PLACE_WORD[n - 1], danger: true, off: busy === 'clr' + n, run: () => ask({ title: 'Clear ' + PLACE_WORD[n - 1] + '?', text: p.name + ' is no longer ' + PLACE_WORD[n - 1] + (shown ? ', on the desk and on the site.' : '.'), yes: 'Clear', danger: true, run: () => run('clr' + n, 'pick.clear', { event: ev.id, place: n }, () => PLACE_WORD[n - 1] + ' is cleared.') }) }]} /></div> : null}
              </li>
            );
          })}
        </ol>
        <div className="dk-acts-row de-pub">
          {shown
            ? <button type="button" className="fm-b" disabled={busy === 'pub'} onClick={() => ask({ title: 'Take the winners off the site?', text: 'The site goes back to saying the winners are being picked.', yes: 'Take them off', danger: true, run: () => run('pub', 'picks.show', { event: ev.id, on: false }, () => 'The winners are off the site.') })}>Take off the site</button>
            : <button type="button" className="fm-b is-go" disabled={busy === 'pub' || !s.picks.length} aria-describedby={!s.picks.length ? 'de-pub-why' : undefined} onClick={() => ask({ title: 'Publish the winners?', text: s.picks.slice().sort((a, b) => a.place - b.place).map((p) => PLACE_WORD[p.place - 1] + ': ' + p.name).join(', ') + '. They show on the site for everyone from this moment.', yes: 'Publish', run: () => run('pub', 'picks.show', { event: ev.id, on: true }, () => 'The winners are on the site.') })}>Publish on the site</button>}
          {!shown && !s.picks.length ? <p className="dk-hint" id="de-pub-why">Enter at least one winner first.</p> : null}
        </div>
        <Status said={said} k="pub" />
      </Sec>
      {loading ? <p className="dk-note" aria-busy="true">Reading the finalists…</p> : (
        <>
          {withList.map((c) => {
            const list = s.finalists.filter((x) => x.city === c.id), closed = c.voteEnd != null && now >= c.voteEnd;
            const why = 'dk-fin-why-' + c.id;
            return (
              <Sec key={c.id} title={c.name} id={'dk-fin-' + c.id} aside={<span id={why}>{closed ? 'Voting closed' : c.voteEnd ? 'Picks open when voting closes, ' + clockText(c.voteEnd, c.offset) + ' ' + zoneCity(c.zone) + ' time' : 'Not started'}</span>}>
                <ol className="dk-list">
                  {list.map((e) => {
                    const k = 'p:' + c.id + ':' + e.no, has = placeOf(c.id, e.no);
                    return (
                      <li key={e.no} className="dk-row de-fin" onPointerEnter={(ev) => { if (ev.pointerType !== 'touch') clipPlay(ev.currentTarget, true); }} onPointerLeave={(ev) => clipPlay(ev.currentTarget, false)}>
                        <FinPic e={e} />
                        <div className="dk-who"><b>{e.name}</b><span>{['First', 'Second', 'Third'][e.place - 1] || e.place + 'th'} in {c.name} · {e.by || 'No name'} · <span className="de-tnum">{e.value}</span> {e.value === 1 ? unit.replace(/s$/, '') : unit}</span>
                          <FinLinks e={e} />
                          {has ? <div className="dk-marks"><span className="is-on">Global {PLACE_WORD[has - 1]}{shown ? '' : ' · not published'}</span></div> : null}
                          <Status said={said} k={k} /></div>
                        <div className={'dk-acts dk-podium de-podium' + (closed ? '' : ' is-wait')} role="group" aria-label={'Enter ' + e.name + ' as'} aria-describedby={closed ? undefined : why}>
                          {[1, 2, 3].map((n) => {
                            const taken = at(n);
                            return <button key={n} type="button" className="dk-t" aria-pressed={has === n} disabled={busy === k || !closed || has === n}
                              onClick={() => ask({ title: 'Enter ' + e.name + ' as global ' + PLACE_WORD[n - 1] + '?', text: (taken ? 'It replaces ' + taken.name + '. ' : '') + (has ? 'It moves from ' + PLACE_WORD[has - 1] + '. ' : '') + (shown ? 'The site shows it at once.' : 'The site shows it once you publish.'), yes: 'Enter as ' + PLACE_WORD[n - 1],
                                run: () => run(k, 'pick.set', { city: c.id, no: e.no, place: n }, () => e.name + ' is global ' + PLACE_WORD[n - 1] + '.') })}>{PLACE_WORD[n - 1]}</button>;
                          })}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </Sec>
            );
          })}
          {without.length ? <p className="de-none"><b>No finalists yet:</b> {without.map((c) => c.name).join(', ')}.</p> : null}
        </>
      )}
    </>
  );
}
/* The vote on the finalists (2026-12-10): anyone who may vote on the city pages votes for up to FINAL_VOTES finalists on
   /final, one vote a project, once their place's voting has closed; here the admins see that ranking with who gave the
   votes, and may vote too. It guides the global 1st to 3rd below, which stay entered by hand. */
function TeamVote({ s, now, act, ask }: { s: DeskState; now: number; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run } = usePress(act);
  const ev = evOf(s), shown = s.picksShown != null;
  const closed = new Set(s.cities.filter((c) => c.voteEnd != null && now >= c.voteEnd).map((c) => c.id));
  const cityName = (id: string) => s.cities.find((x) => x.id === id)?.name || id;
  /* a press on 1st, 2nd or 3rd shows at once (the row rises to the top in its place) and the server catches up; a press
     on the place it already holds clears it. Nothing reaches the site before Publish, so no question first */
  const [mine, setMine] = useState<Readonly<Record<string, number>>>({});
  const picks = useMemo(() => {
    let out = s.picks;
    Object.entries(mine).forEach(([key, place]) => {
      const [city, no] = key.split(':');
      out = out.filter((p) => !(p.city === city && p.no === Number(no)) && p.place !== place);
      if (place) out = out.concat([{ place, no: Number(no), city, name: '', at: 0 }]);
    });
    return out;
  }, [s.picks, mine]);
  const placeOf = (city: string, no: number) => picks.find((p) => p.city === city && p.no === no)?.place;
  const byVotes = s.finalists.filter((e) => closed.has(e.city))
    .sort((a, b) => (b.team || 0) - (a.team || 0) || a.place - b.place || b.value - a.value || a.name.localeCompare(b.name));
  /* a shared place for a tie: 1, 2, 2, 4, by votes */
  const voteRank = new Map(byVotes.map((e) => [e.city + ':' + e.no, byVotes.findIndex((x) => (x.team || 0) === (e.team || 0)) + 1]));
  const list = byVotes.slice().sort((a, b) => (placeOf(a.city, a.no) || 9) - (placeOf(b.city, b.no) || 9));
  const used = s.teamUsed || 0, left = Math.max(0, FINAL_VOTES - used), waiting = s.cities.length - closed.size;
  const pick = (e: { city: string; no: number; name: string }, p: number, has: number | undefined) => {
    const k = e.city + ':' + e.no, clear = has === p;
    setMine((m) => ({ ...m, [k]: clear ? 0 : p }));
    void run('tp:' + k, clear ? 'pick.clear' : 'pick.set', clear ? { event: ev.id, place: p } : { city: e.city, no: e.no, place: p },
      () => clear ? e.name + ' is no longer global ' + PLACE_WORD[p - 1] + '.' : e.name + ' is global ' + PLACE_WORD[p - 1] + (shown ? ', on the site now.' : '. Publish to show it on the site.'))
      .then(() => setMine((m) => { const n = { ...m }; delete n[k]; return n; }));
  };
  /* the window, counted down by the desk's clock (a tick a second) */
  const t = useSecond(now), w = s.finalWindow, open = !!w && w.state === 'open' && w.endsAt != null && t < w.endsAt;
  const left_ms = open && w?.endsAt ? w.endsAt - t : 0;
  const winText = !w || w.state === 'not' ? (w?.opensAt ? 'Scheduled' : 'Not open yet') : open ? 'Open · ' + countdown(left_ms) + ' left' : 'Closed';
  return (
    <Sec title="Votes on the finalists" id="dk-fin-tv" aside={<span className="de-tnum" aria-live="off">{winText}</span>}>
      <p className="dk-note">Anyone signed in gives up to {FINAL_VOTES} votes to the finalists, one a project, on <a href={at0('/final')} target="_blank" rel="noopener noreferrer">the finalists’ page<span className="sr-only"> (opens in a new tab)</span></a>, while it is open. The ranking helps decide the global 1st, 2nd and 3rd; you can enter any finalist as 1st, 2nd or 3rd whatever the votes, and nothing shows on the site until you publish below.{waiting > 0 ? ' Finalists show here once their place’s voting closes (' + waiting + (waiting === 1 ? ' place' : ' places') + ' to go).' : ''}</p>
      <VoteTimes key={(w?.state || 'none') + ':' + (w?.endsAt || 0)} w={w} t={t} open={open} ready={list.length > 0} busy={busy === 'win'} ask={ask}
        send={(p, done) => run('win', 'finalvote.window', { event: ev.id, ...p }, () => done)} />
      <Status said={said} k="win" />
      {list.length ? (
        <ol className="dk-list de-tv">
          {list.map((e) => {
            const k = 'tv:' + e.city + ':' + e.no, n = e.team || 0, full = !e.mine && left === 0, has = placeOf(e.city, e.no), pk = 'tp:' + e.city + ':' + e.no, r = voteRank.get(e.city + ':' + e.no) || 0;
            return (
              <m.li key={e.city + e.no} layout="position" transition={rootTimes().move} className="dk-row de-fin de-tv-row" onPointerEnter={(ev) => { if (ev.pointerType !== 'touch') clipPlay(ev.currentTarget, true); }} onPointerLeave={(ev) => clipPlay(ev.currentTarget, false)}>
                <FinPic e={e} />
                <div className="dk-who">
                  <span className="de-tv-head"><span className="de-place" aria-label={n ? ord(r) + ' by votes' : 'No votes yet'}>{n ? ord(r) : '–'}</span><b>{e.name}</b></span>
                  <span>{['First', 'Second', 'Third'][e.place - 1] || e.place + 'th'} in {cityName(e.city)} · {e.by || 'No name'}</span>
                  <span className="de-tv-n"><span className="de-tnum">{n}</span> {n === 1 ? 'vote' : 'votes'}{n ? <span className="dk-dim"> · {(e.voters || []).slice(0, 6).join(', ')}{n > 6 ? ' and ' + (n - 6) + ' more' : ''}</span> : null}</span>
                  <FinLinks e={e} />
                  {has ? <div className="dk-marks"><span className="is-on">Global {PLACE_WORD[has - 1]}{shown ? '' : ' · not published'}</span></div> : null}
                  <Status said={said} k={k} /><Status said={said} k={pk} />
                </div>
                <div className="dk-acts dk-podium de-tv-acts">
                  <button type="button" className="dk-t" aria-pressed={!!e.mine} disabled={busy === k} aria-disabled={full || !open || undefined}
                    aria-label={(e.mine ? 'Take back your vote for ' : 'Vote for ') + e.name}
                    onClick={() => run(k, 'team.vote', { city: e.city, no: e.no, on: !e.mine }, () => e.mine ? 'Vote taken back.' : 'Voted for ' + e.name + '.')}>
                    {e.mine ? 'Voted' : 'Vote'}
                  </button>
                  <span className="de-tv-pick" role="group" aria-label={'Enter ' + e.name + ' as'}>
                    {[1, 2, 3].map((p) => (
                      <button key={p} type="button" className="dk-t" aria-pressed={has === p} disabled={busy === pk}
                        aria-label={(has === p ? 'Clear ' : 'Enter as ') + 'global ' + PLACE_WORD[p - 1] + ': ' + e.name}
                        onClick={() => pick(e, p, has)}>{PLACE_WORD[p - 1]}</button>
                    ))}
                  </span>
                </div>
              </m.li>
            );
          })}
        </ol>
      ) : <p className="de-none">No place has closed its voting yet.</p>}
    </Sec>
  );
}
/* the vote's times. Not open: Opens (empty = now) and Closes, in the admin's own time, with two quick ends; scheduled: the
   times, Change and Cancel; open: Closes can move, 15 more minutes, Close now. A time earlier than the start is the
   next day (23:30 to 00:30) */
function VoteTimes({ w, t, open, ready, busy, ask, send }: {
  w: DeskState['finalWindow']; t: number; open: boolean; ready: boolean; busy: boolean; ask: (a: Ask) => void;
  send: (p: Record<string, unknown>, done: string) => void;
}) {
  const hm = (x: number) => { const d = new Date(x); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const later = (m: number) => hm(Math.ceil((t + m * 60000) / 300000) * 300000);
  const scheduled = !!w && w.state === 'not' && w.opensAt != null && w.opensAt > t;
  const [edit, setEdit] = useState(false), [from, setFrom] = useState(''), [to, setTo] = useState(() => open && w?.endsAt ? hm(w.endsAt) : later(30));
  const [err, setErr] = useState('');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ');
  /* "hh:mm" today in the browser's zone, as ms; on or before `after`, the next day */
  const when = (v: string, after: number) => { const [h, m] = v.split(':').map(Number); const d = new Date(t); d.setHours(h, m, 0, 0); let x = d.getTime(); if (x <= after) x += 86400000; return x; };
  const submit = (e: FormEvent) => {
    e.preventDefault(); setErr('');
    if (!/^\d\d:\d\d$/.test(to)) { setErr('Give the time it closes.'); return; }
    let opens: number | null = null;
    if (!open && from) {
      const [h, m] = from.split(':').map(Number), d = new Date(t); d.setHours(h, m, 0, 0); opens = d.getTime();
      if (opens < t - 60000) { setErr('That start has passed. Leave it empty to open now.'); return; }
    }
    const base = open ? t : opens ?? t, ends = when(to, base);
    /* on an open vote a time already gone today is a slip, not tomorrow: say so instead of closing in a day */
    if (open) { const [h, mi] = to.split(':').map(Number), d = new Date(t); d.setHours(h, mi, 0, 0); if (d.getTime() <= t) { setErr('That time has passed. Use Close now to end it.'); return; } }
    const next = new Date(ends).toDateString() !== new Date(t).toDateString() ? ' tomorrow' : '';
    const words = open ? 'Close the vote at ' + hm(ends) + next + ' instead?' : opens ? 'Schedule the vote from ' + hm(opens) + ' to ' + hm(ends) + next + '?' : 'Open the vote now until ' + hm(ends) + next + '?';
    ask({ title: words, text: open ? 'The countdown on the site moves with it.' : 'Anyone signed in can vote on the finalists’ page while it is open, and the home page shows the time left.' + (w && w.state === 'closed' ? ' Votes given before stay.' : ''),
      yes: open ? 'Save' : opens ? 'Schedule' : 'Open now',
      run: () => { setEdit(false); send({ opens, ends }, open ? 'It now closes at ' + hm(ends) + '.' : opens ? 'Scheduled for ' + hm(opens) + ' to ' + hm(ends) + '.' : 'The vote is open until ' + hm(ends) + '.'); } });
  };
  if (scheduled && !edit) return (
    <div className="de-win">
      <p className="de-win-now">Opens at <b className="de-tnum">{hm(w!.opensAt!)}</b>, closes at <b className="de-tnum">{hm(w!.endsAt!)}</b> <span className="dk-dim">({zone} time)</span></p>
      <div className="dk-acts-row">
        <button type="button" className="fm-b" disabled={busy} onClick={() => { setFrom(hm(w!.opensAt!)); setTo(hm(w!.endsAt!)); setEdit(true); }}>Change</button>
        <button type="button" className="fm-b" disabled={busy} onClick={() => ask({ title: 'Cancel the scheduled vote?', text: 'Nothing opens at ' + hm(w!.opensAt!) + '. You can set new times after.', yes: 'Cancel it', danger: true, run: () => send({ cancel: true }, 'The scheduled vote is cancelled.') })}>Cancel it</button>
      </div>
    </div>
  );
  return (
    <form className="de-win" noValidate onSubmit={submit}>
      {open ? <p className="de-win-now">Closes at <b className="de-tnum">{w?.endsAt ? hm(w.endsAt) : ''}</b> <span className="dk-dim">({zone} time)</span></p> : null}
      <div className="de-win-f">
        {!open ? (
          <div className="dk-f"><label className="dk-l" htmlFor="de-win-a">Opens</label>
            <input id="de-win-a" className="fm-i" type="time" value={from} onChange={(e) => { setFrom(e.target.value); setErr(''); }} aria-describedby="de-win-h" /></div>
        ) : null}
        <div className="dk-f"><label className="dk-l" htmlFor="de-win-b">{open ? 'New close' : 'Closes'}</label>
          <input id="de-win-b" className="fm-i" type="time" required value={to} onChange={(e) => { setTo(e.target.value); setErr(''); }} aria-describedby="de-win-h" aria-invalid={err ? true : undefined} /></div>
        <div className="de-win-q" role="group" aria-label="Quick close times">
          {[30, 60].map((m) => <button key={m} type="button" className="dk-t" onClick={() => { const b = !open && from ? when(from, t - 86400000) : open && w?.endsAt ? w.endsAt : t; setTo(hm(Math.ceil((b + m * 60000) / 300000) * 300000)); setErr(''); }}>{(open ? '+' : 'Then ') + (m === 60 ? '1 hour' : m + ' min')}</button>)}
        </div>
      </div>
      <p className="dk-hint" id="de-win-h">{open ? 'Your time, ' + zone + '.' : 'Your time, ' + zone + '. Leave Opens empty to open now.'}{!ready && !open ? ' Finalists show once a place’s voting closes.' : ''}</p>
      {err ? <p className="dk-status is-error" role="alert">{err}</p> : null}
      <div className="dk-acts-row">
        <button type="submit" className="fm-b is-go" disabled={busy || (!ready && !open)}>{open ? 'Save' : from ? 'Schedule' : w && w.state === 'closed' ? 'Open again' : 'Open now'}</button>
        {open ? <button type="button" className="fm-b" disabled={busy} onClick={() => ask({ title: 'Close the vote now?', text: 'Nobody can vote or take a vote back after this. The votes so far stay, and you can open it again.', yes: 'Close the vote', danger: true, run: () => send({ close: true }, 'The vote is closed.') })}>Close now</button> : null}
        {edit ? <button type="button" className="fm-b" onClick={() => setEdit(false)}>Keep as it was</button> : null}
      </div>
    </form>
  );
}
/* a finalist's page: its picture, and its scroll clip playing while a mouse is over the row (never under reduced motion;
   leaving rewinds it), so the Supabase team can tell the projects apart before entering a place */
type Fin = DeskState['finalists'][number];
function clipPlay(row: HTMLElement, on: boolean) {
  const v = row.querySelector('video'); if (!v) return;
  if (on && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) { v.play().catch(() => {}); }
  else { v.pause(); v.currentTime = 0; }
}
function FinPic({ e }: { e: Fin }) {
  return (
    <span className="de-fin-pic" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- the entry's picture from our bucket */}
      {e.picture ? <img src={e.picture} alt="" loading="lazy" /> : <span className="is-empty">{(e.name.trim()[0] || '?').toUpperCase()}</span>}
      {e.clip ? <video src={e.clip} muted loop playsInline preload="none" poster={e.picture ?? undefined} tabIndex={-1} /> : null}
    </span>
  );
}
/* where to look: the live page and the code, each in a new tab, and what the page was built with */
function FinLinks({ e }: { e: Fin }) {
  const built = productNames(e.products);
  const links = [e.url ? { href: e.url, label: 'Preview' } : null, e.repo ? { href: e.repo, label: 'GitHub' } : null].filter((x): x is { href: string; label: string } => !!x);
  if (!links.length && !built.length) return null;
  return (
    <span className="de-fin-links">
      {links.map((l) => <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer">{l.label}<span aria-hidden="true"> ↗</span><span className="sr-only"> for {e.name} (opens in a new tab)</span></a>)}
      {built.length ? <span className="de-fin-built">Built with {built.join(', ')}</span> : null}
    </span>
  );
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
