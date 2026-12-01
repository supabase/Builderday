'use client';
/* An event's own screens on the desk:
   - Overview: every place at a glance (when it starts, where it stands, how many are listed and in the room, entries,
     who leads), and a row opens the place.
   - Places: add a place by picking its Luma event from the calendar (or by hand), and remove an empty one.
   - Format: the name and day, and the seven rules (block, voting, counts, judges, finalists), locked once a place starts.
   - Final: each place's finalists, the global 1st to 3rd entered as they are said, and Publish. */
import { useMemo, useState, type FormEvent } from 'react';
import { clockText, type DeskAct, type DeskState } from '@/lib/event/desk';
import { formatLine, formatProblem, rankUnit, type Format } from '@/lib/event/format';
import { EVENT } from '@/lib/day-data';
import { Sec, Status, usePress, useUnsaved, IconGo, type Ask } from './parts';
import { dayText } from './events';

const phaseOf = (c: DeskState['cities'][number], now: number) => c.buildStart == null ? 'Starts ' + clockText(c.planned, c.offset) : now < (c.buildEnd ?? 0) ? 'Building' : now < (c.voteEnd ?? 0) ? 'Voting' : 'Closed';
const evOf = (s: DeskState) => s.events.find((e) => e.id === s.event)!;

/* ---------------------------------------------------------------- Overview */
export function Overview({ s, now, act, ask, open }: { s: DeskState; now: number; act: DeskAct; ask: (a: Ask) => void; open: (id: string) => void }) {
  const ev = evOf(s);
  const { busy, said, run } = usePress(act);
  const sum = s.overview.reduce((a, p) => ({ listed: a.listed + p.listed, inRoom: a.inRoom + p.inRoom, entries: a.entries + (p.entries ?? 0) }), { listed: 0, inRoom: 0, entries: 0 });
  const known = s.has.indexOf('standings') >= 0 || s.overview.some((p) => p.entries != null);
  const num = (v: number | null | undefined) => (v == null ? <span className="dk-dim">…</span> : v);
  /* an admin starts a place whose host has not: building starts at once there */
  const start = (c: DeskState['cities'][number]) => ask({ title: 'Start building in ' + c.name + '?', text: 'Its host has not started yet. The ' + c.buildMin + ' minutes start now and Submit appears on every phone there. This cannot be undone.', yes: 'Start building', danger: true,
    run: () => run('st:' + c.id, 'clock.start', { city: c.id }, () => 'Building has started in ' + c.name + '.') });
  return (
    <>
      <div className="dk-top">
        <div>
          <h2 className="dk-h">{ev.name}</h2>
          <p className="dk-p">{dayText(ev.day)} · {formatLine(ev.f, ev.places)}</p>
        </div>
      </div>
      <dl className="dk-stats">
        <div><dt>Places</dt><dd>{s.cities.length}</dd></div>
        <div><dt>On the lists</dt><dd>{sum.listed}</dd></div>
        <div><dt>In the room</dt><dd>{sum.inRoom}</dd></div>
        <div><dt>Entries</dt><dd>{known ? sum.entries : <span className="dk-dim">…</span>}</dd></div>
      </dl>
      <Sec title="Places" id="dk-ov" aside={'By start time'}>
        {s.cities.length ? (
          <table className="dk-tbl dk-ov">
            <thead><tr><th>Place</th><th>Now</th><th className="dk-r">Listed</th><th className="dk-r">In the room</th><th className="dk-r">Entries</th><th>Leading</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {s.cities.slice().sort((a, b) => a.planned - b.planned).map((c) => {
                const p = s.overview.find((x) => x.id === c.id), late = s.can.admin && c.buildStart == null && now >= c.planned;
                return (
                  <tr key={c.id} className="dk-tr-go" onClick={() => open(c.id)}>
                    <td className="dk-lead"><button type="button" className="dk-rowgo" onClick={(e) => { e.stopPropagation(); open(c.id); }}>{c.name}</button>
                      <span className="dk-oneline">{[phaseOf(c, now), (p?.listed ?? 0) + ' listed', p?.entries != null ? p.entries + ' entries' : '', p?.leader ? 'Leading: ' + p.leader : ''].filter(Boolean).join(' · ')}</span>
                      <Status said={said} k={'st:' + c.id} /></td>
                    <td className="dk-mid">{phaseOf(c, now)}</td>
                    <td className="dk-mid dk-r dk-tnum">{p?.listed ?? 0}</td>
                    <td className="dk-mid dk-r dk-tnum">{p?.inRoom ?? 0}</td>
                    <td className="dk-mid dk-r dk-tnum">{num(p?.entries)}</td>
                    <td className="dk-mid">{p?.leader === undefined ? <span className="dk-dim">…</span> : p.leader || <span className="dk-dim">None yet</span>}</td>
                    <td className="dk-go-cell">{s.can.admin && c.buildStart == null
                      ? <button type="button" className={'dk-t' + (late ? ' is-late' : '')} disabled={busy === 'st:' + c.id} onClick={(e) => { e.stopPropagation(); start(c); }} aria-label={'Start building in ' + c.name}>Start</button>
                      : <span aria-hidden="true"><IconGo /></span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="dk-note">No places yet. Add them on Places.</p>}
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    /* a start picked from Luma is kept as Luma has it; a time typed by hand is on the event's day in the place's zone */
    const day = f.lumaEvent && f.start ? localDay(f.start, f.zone) : ev.day;
    const start = f.lumaEvent && f.start && localHHMM(f.start, f.zone) === f.time ? f.start : localToIso(day, f.time, f.zone);
    if (!start) return say('add', 'Check the start time and the time zone.', true);
    run('add', 'place.add', { event: ev.id, name: f.name, zone: f.zone, start, lumaEvent: f.lumaEvent || null, luma: f.luma || null, venue: f.venue || null }, () => { const n = f.name; setF(blank); return n + ' is added, with its own stage and the usual deck.'; });
  };
  return (
    <>
      <Sec title={'Places in ' + ev.short} id="dk-pl" aside={s.cities.length === 1 ? 'One place' : s.cities.length + ' places'}>
        {s.cities.length ? (
          <ul className="dk-list">
            {s.cities.slice().sort((a, b) => a.planned - b.planned).map((c) => {
              const p = s.overview.find((x) => x.id === c.id), k = 'rm:' + c.id, empty = !p || (p.listed === 0 && !p.entries);
              return (
                <li key={c.id} className="dk-row">
                  <div className="dk-who">
                    <b>{c.name}</b>
                    <span>{phaseOf(c, now)} · {c.zone.replace(/_/g, ' ')} time{c.venue ? ' · ' + c.venue : ''}</span>
                    <div className="dk-marks">
                      <span className={c.lumaEvent ? 'is-on' : ''}>{c.lumaEvent ? 'Linked to Luma' : 'No Luma event'}</span>
                      <span>{p?.listed ?? 0} listed</span>
                      {c.prize ? <span>Prize: {c.prize}</span> : null}
                    </div>
                    <Status said={said} k={k} />
                  </div>
                  <div className="dk-acts">
                    <button type="button" className="dk-t" aria-label={'Settings for ' + c.name} onClick={() => open(c.id)}>Settings</button>
                    {empty ? <button type="button" className="dk-t" disabled={busy === 'gone'} onClick={() => ask({ title: 'Remove ' + c.name + ' from ' + ev.short + '?', text: 'Its stage and deck go with it. Nobody is on its list yet.', yes: 'Remove', danger: true, run: () => run('gone', 'place.remove', { event: ev.id, place: c.id }, () => c.name + ' is removed.') })} aria-label={'Remove ' + c.name}>Remove</button> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="dk-note" style={{ marginTop: 0 }}>No places yet. Each place is one room with its own list, stage and clock.</p>}
        <Status said={said} k="gone" />
        {!adding ? <div className="dk-acts-row"><button type="button" className="fm-b" onClick={() => setAdding(true)}>Add a place</button></div> : null}
      </Sec>
      {adding ? (
        <Sec title="Add a place" id="dk-pl-add">
          {s.luma ? (
            <div className="dk-luma">
              {luma == null ? (
                <>
                  <p className="dk-note" style={{ marginTop: 0 }}>Pick the place’s Luma event: its name, time zone, start and address fill in, and its guests come onto the list as Luma approves them.</p>
                  <div className="dk-acts-row"><button type="button" className="fm-b" disabled={busy === 'luma'} aria-busy={busy === 'luma'} onClick={load}>{busy === 'luma' ? 'Reading Luma…' : 'Choose from Luma'}</button></div>
                  <Status said={said} k="luma" />
                </>
              ) : (
                <>
                  <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-q">Find the Luma event{' '}<small>{luma.length} on the calendar; the event’s day first</small></label>
                    <input id="dk-pl-q" className="fm-i" type="search" autoComplete="off" spellCheck={false} placeholder="City or name" value={q} onChange={(e) => setQ(e.target.value)} /></div>
                  <ul className="dk-pickl" aria-label="Luma events">
                    {shown.map((e) => {
                      const on = f.lumaEvent === e.id;
                      return (
                        <li key={e.id}>
                          <button type="button" className="dk-pickr" aria-pressed={on} disabled={!!e.taken} onClick={() => pickLuma(e)}>
                            <b>{e.name}</b>
                            <span>{new Date(e.start).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: e.zone })} {e.zone.replace(/_/g, ' ')}{e.address ? ' · ' + e.address : ''}</span>
                            {e.taken ? <span className="dk-dim">Already a place: {e.taken}</span> : e.visibility === 'private' ? <span className="dk-dim">Private on Luma</span> : null}
                          </button>
                        </li>
                      );
                    })}
                    {!shown.length ? <li className="dk-note">Nothing on the calendar matches.</li> : null}
                  </ul>
                </>
              )}
            </div>
          ) : <p className="dk-note" style={{ marginTop: 0 }}>Luma is not connected on this server, so fill the place in by hand. Its guests are added one by one on Guests.</p>}
          <form className="dk-form" onSubmit={submit} style={{ marginTop: 'var(--s-5)' }}>
            <div className="dk-two">
              <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-name">Name{' '}<small>Usually the city</small></label><input id="dk-pl-name" className="fm-i" required minLength={2} maxLength={60} autoComplete="off" data-1p-ignore value={f.name} onChange={(e) => setF((o) => ({ ...o, name: e.target.value }))} /></div>
              <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-zone">Time zone</label><input id="dk-pl-zone" className="fm-i" required list="dk-zones" autoComplete="off" spellCheck={false} value={f.zone} onChange={(e) => setF((o) => ({ ...o, zone: e.target.value }))} /></div>
              <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-time">Building starts{' '}<small>Local time, {dayText(f.lumaEvent && f.start ? localDay(f.start, f.zone) : ev.day)}</small></label><input id="dk-pl-time" className="fm-i" type="time" required value={f.time} onChange={(e) => setF((o) => ({ ...o, time: e.target.value }))} /></div>
              <div className="dk-f"><label className="dk-l" htmlFor="dk-pl-venue">Venue{' '}<small>Optional</small></label><input id="dk-pl-venue" className="fm-i" maxLength={120} autoComplete="off" value={f.venue} onChange={(e) => setF((o) => ({ ...o, venue: e.target.value }))} /></div>
            </div>
            <datalist id="dk-zones">{ZONES.map((z) => <option key={z} value={z} />)}</datalist>
            {f.lumaEvent ? <p className="dk-note" style={{ margin: 0 }}>Linked to Luma event <b>{f.lumaEvent}</b>. <button type="button" className="dk-t" onClick={() => setF((o) => ({ ...o, lumaEvent: '', luma: '', start: '' }))}>Unlink</button></p> : null}
            <div className="dk-acts-row">
              <button type="submit" className="fm-b" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : f.name ? 'Add ' + f.name : 'Add the place'}</button>
              {s.cities.length ? <button type="button" className="fm-b" onClick={() => { setAdding(false); setLuma(null); setF(blank); }}>Done</button> : null}
            </div>
            <Status said={said} k="add" />
          </form>
        </Sec>
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------------- Format */
/* the seven rules the desk keeps (owner, 2026-12-01), each in minutes or a count; locked once any place has started */
type Rules = Pick<Format, 'buildMin' | 'publicAt' | 'showAt' | 'judgeAt' | 'judgeBudget' | 'judgeWeight' | 'finalists'>;
const rulesOf = (f: Format): Rules => ({ buildMin: f.buildMin, publicAt: f.publicAt ?? 0, showAt: f.showAt ?? 0, judgeAt: f.judgeAt ?? f.publicAt ?? 0, judgeBudget: f.judgeBudget, judgeWeight: f.judgeWeight, finalists: f.finalists });

export function FormatTab({ s, act, ask }: { s: DeskState; act: DeskAct; ask: (a: Ask) => void }) {
  const ev = evOf(s);
  const { busy, said, run } = usePress(act);
  const [f, setF] = useState<Rules>(() => rulesOf(ev.f));
  const [head, setHead] = useState({ name: ev.name, short: ev.short, day: ev.day });
  /* reset only when another event is opened: the desk re-reads every few seconds and must not wipe what is typed */
  const [was, setWas] = useState(ev.id);
  if (was !== ev.id) { setWas(ev.id); setF(rulesOf(ev.f)); setHead({ name: ev.name, short: ev.short, day: ev.day }); }
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setF((o) => ({ ...o, [k]: v }));
  const locked = s.cities.some((c) => c.buildStart != null);
  const rulesChanged = JSON.stringify(f) !== JSON.stringify(rulesOf(ev.f));
  const problem = formatProblem({ ...ev.f, ...f });
  const changed = rulesChanged || head.name !== ev.name || head.short !== ev.short || head.day !== ev.day;
  useUnsaved('Format', changed);
  const save = (e: FormEvent) => { e.preventDefault(); run('fmt', 'event.update', { event: ev.id, ...head, ...(rulesChanged && !locked ? { f } : {}) }, () => 'Saved.'); };
  const end = f.buildMin;
  return (
    <form className="dk-fmt" onSubmit={save}>
      <Sec title="The event" id="dk-f-ev">
        <div className="dk-two">
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-name">Name</label><input id="dk-f-name" className="fm-i" required minLength={2} maxLength={60} value={head.name} onChange={(e) => setHead((o) => ({ ...o, name: e.target.value }))} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-short">Short name</label><input id="dk-f-short" className="fm-i" required minLength={2} maxLength={30} value={head.short} onChange={(e) => setHead((o) => ({ ...o, short: e.target.value }))} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-day">Day{' '}<small>Each place keeps its own start</small></label><input id="dk-f-day" className="fm-i" type="date" required value={head.day} onChange={(e) => setHead((o) => ({ ...o, day: e.target.value }))} /></div>
        </div>
      </Sec>
      <Sec title="The rules" id="dk-f-rules" aside={locked ? 'Locked: a place has started' : 'Minutes from when a host starts building'}>
        {locked ? <p className="dk-note" style={{ marginTop: 0 }}>A place has started, so these stay as they are until the event is over.</p> : null}
        <fieldset className="dk-two dk-fs" disabled={locked}>
          <legend className="sr-only">The rules, for every place</legend>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-b">The block lasts{' '}<small>Minutes; building, submitting and voting all close at the end</small></label><NumIn id="dk-f-b" min={15} max={600} value={f.buildMin} onNum={(v) => set('buildMin', v)} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-po">Voting opens{' '}<small>Minute, for everyone</small></label><NumIn id="dk-f-po" min={0} max={end - 1} value={f.publicAt ?? 0} onNum={(v) => set('publicAt', v)} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-sh">Counts shown from{' '}<small>Minute; hidden before</small></label><NumIn id="dk-f-sh" min={0} max={end - 1} value={f.showAt ?? 0} onNum={(v) => set('showAt', v)} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-ja">Judges vote from{' '}<small>Minute</small></label><NumIn id="dk-f-ja" min={0} max={end - 1} value={f.judgeAt ?? 0} onNum={(v) => set('judgeAt', v)} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-bud">Votes per judge{' '}<small>Several can go on one project</small></label><NumIn id="dk-f-bud" min={1} max={1000} value={f.judgeBudget} onNum={(v) => set('judgeBudget', v)} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-f-w">A judge’s vote counts as{' '}<small>Votes</small></label><NumIn id="dk-f-w" min={1} max={20} value={f.judgeWeight} onNum={(v) => set('judgeWeight', v)} /></div>
          {ev.places > 1 ? <div className="dk-f"><label className="dk-l" htmlFor="dk-f-n">To the final from each place{' '}<small>{f.finalists * ev.places} finalists in all</small></label><NumIn id="dk-f-n" min={1} max={20} value={f.finalists} onNum={(v) => set('finalists', v)} /></div> : null}
        </fieldset>
        {ev.id === EVENT.id ? <p className="dk-note">The public pages describe Builder Day’s rules in their own words. If you change a minute here, tell whoever edits the pages.</p> : null}
      </Sec>
      <div className="dk-savebar">
        <p className={'dk-status' + (problem && rulesChanged ? ' is-error' : '')}>{(rulesChanged && problem) || (changed ? 'Not saved yet.' : said?.key === 'fmt' ? said.text : 'Saved.')}</p>
        <button type="submit" className="fm-b" disabled={!changed || (rulesChanged && !!problem) || busy === 'fmt'} aria-busy={busy === 'fmt'}>{busy === 'fmt' ? 'Saving…' : 'Save'}</button>
      </div>
      {s.me.super ? (
        <Sec title={ev.archived ? 'Archived' : 'Archive'} id="dk-f-arch">
          <p className="dk-note" style={{ marginTop: 0 }}>{ev.archived ? 'This event is in the archive: it is kept, and off the list of events.' : 'When it is over, archive it: everything is kept, and it moves to the bottom of Events.'}</p>
          <div className="dk-acts-row"><button type="button" className="fm-b" disabled={busy === 'arch'} onClick={() => ev.archived ? run('arch', 'event.archive', { event: ev.id, archived: false }, () => 'Back on the list.') : ask({ title: 'Archive ' + ev.short + '?', text: 'Nothing is deleted. It moves to the archive, and can be brought back.', yes: 'Archive', run: () => run('arch', 'event.archive', { event: ev.id }, () => 'Archived.') })}>{ev.archived ? 'Bring it back' : 'Archive the event'}</button></div>
          <Status said={said} k="arch" />
        </Sec>
      ) : null}
    </form>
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
  return (
    <>
      <Sec title="Global winners" id="dk-fin-w" aside={shown ? 'On the site' : s.picks.length ? 'Not on the site yet' : 'Not entered'}>
        <p className="dk-note" style={{ marginTop: 0 }}>{cap(ev.f.pickers || 'the pickers')} choose the global 1st, 2nd and 3rd from the {ev.f.finalists * s.cities.length} finalists. Enter them below as they are decided; the site shows them only once you publish.</p>
        <ol className="dk-list">
          {[1, 2, 3].map((n) => {
            const p = at(n);
            return (
              <li key={n} className="dk-row">
                <div className="dk-who"><b>{PLACE_WORD[n - 1]}{p ? ': ' + p.name : ''}</b><span>{p ? 'From ' + cityName(p.city) : 'Not entered yet'}</span></div>
                {p ? <div className="dk-acts"><button type="button" className="dk-t" disabled={busy === 'clr' + n} onClick={() => ask({ title: 'Clear ' + PLACE_WORD[n - 1] + '?', text: p.name + ' is no longer ' + PLACE_WORD[n - 1] + (shown ? ', on the desk and on the site.' : '.'), yes: 'Clear', danger: true, run: () => run('clr' + n, 'pick.clear', { event: ev.id, place: n }, () => PLACE_WORD[n - 1] + ' is cleared.') })}>Clear</button></div> : null}
              </li>
            );
          })}
        </ol>
        <div className="dk-acts-row">
          {shown
            ? <button type="button" className="fm-b" disabled={busy === 'pub'} onClick={() => ask({ title: 'Take the winners off the site?', text: 'The site goes back to saying the winners are being picked.', yes: 'Take them off', danger: true, run: () => run('pub', 'picks.show', { event: ev.id, on: false }, () => 'The winners are off the site.') })}>Take off the site</button>
            : <button type="button" className="fm-b g" disabled={busy === 'pub' || !s.picks.length} onClick={() => ask({ title: 'Publish the winners?', text: s.picks.slice().sort((a, b) => a.place - b.place).map((p) => PLACE_WORD[p.place - 1] + ': ' + p.name).join(', ') + '. They show on the site for everyone from this moment.', yes: 'Publish', run: () => run('pub', 'picks.show', { event: ev.id, on: true }, () => 'The winners are on the site.') })}>Publish on the site</button>}
        </div>
        <Status said={said} k="pub" />
        {[1, 2, 3].map((n) => <Status key={n} said={said} k={'clr' + n} />)}
      </Sec>
      {loading ? <p className="dk-note" aria-busy="true">Reading the finalists…</p> : s.cities.slice().sort((a, b) => a.planned - b.planned).map((c) => {
        const list = s.finalists.filter((x) => x.city === c.id), closed = c.voteEnd != null && now >= c.voteEnd;
        return (
          <Sec key={c.id} title={c.name} id={'dk-fin-' + c.id} aside={closed ? 'Final' : c.voteEnd ? 'Final at ' + clockText(c.voteEnd, c.offset) : 'Not started'}>
            {list.length && !closed ? <p className="dk-note" style={{ marginTop: 0 }}>{c.voteEnd ? 'These can be entered once voting here closes, at ' + clockText(c.voteEnd, c.offset) + '.' : 'These can be entered once this place has closed.'}</p> : null}
            {list.length ? (
              <ol className="dk-list">
                {list.map((e) => {
                  const k = 'p:' + c.id + ':' + e.no, has = placeOf(c.id, e.no);
                  return (
                    <li key={e.no} className="dk-row">
                      <div className="dk-who"><b>{e.name}</b><span>{['First', 'Second', 'Third'][e.place - 1] || e.place + 'th'} in {c.name} · {e.by || 'No name'} · {e.value} {unit}</span>
                        {has ? <div className="dk-marks"><span className="is-on">Global {PLACE_WORD[has - 1]}</span></div> : null}
                        <Status said={said} k={k} /></div>
                      <div className="dk-acts dk-podium" role="group" aria-label={'Enter ' + e.name + ' as'}>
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
            ) : <p className="dk-note" style={{ marginTop: 0 }}>No entries yet.</p>}
          </Sec>
        );
      })}
    </>
  );
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/* a whole number field that can be cleared and retyped: it keeps what is typed, passes on a number only when there is
   one, and shows the last good number again if it is left empty */
function NumIn({ id, min, max, value, onNum }: { id: string; min: number; max: number; value: number; onNum: (v: number) => void }) {
  const [text, setText] = useState(String(value)), [was, setWas] = useState(value);
  if (was !== value) { setWas(value); if (Number(text) !== value) setText(String(value)); }
  return (
    <input id={id} className="fm-i" type="number" inputMode="numeric" min={min} max={max} step={1} required value={text}
      onChange={(e) => { const t = e.target.value; setText(t); if (t.trim() !== '' && !isNaN(Number(t))) onNum(Math.trunc(Number(t))); }}
      onBlur={() => { if (text.trim() === '' || isNaN(Number(text))) setText(String(value)); }} />
  );
}
