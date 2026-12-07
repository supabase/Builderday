'use client';
/* An event admin's screens: Place (a place's times, venue, Luma event, prize, the clock), People (admins, hosts and
   judges, for the event or one place; super admins for a super admin), Switches (pause submissions or voting, in one
   place or every place of the event), Emails and Log. The event's own screens are in event.tsx. */
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { clockText, type DeskAct, type DeskCity, type DeskPerson, type DeskState, type RoleKind } from '@/lib/event/desk';
import { ago, copyText, More, Pick, Sec, Seg, Status, Tog, usePress, useUnsaved, type Ask } from './parts';
import { STATUS, TEMPLATE } from './guests';
import { dayText } from './events';
import { ImageField } from './image-field';
import type { Partner } from '@/lib/stage/types';
import './admin.css';

/* a place's planned start keeps its own day (Luma's), at the time typed, in the place's offset */
function plannedIso(c: DeskCity, hhmm: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const day = new Date(c.planned + c.offset * 60000).toISOString().slice(0, 10);
  return new Date(Date.parse(day + 'T' + hhmm + ':00Z') - c.offset * 60000).toISOString();
}
const localDayOf = (c: DeskCity) => dayText(new Date(c.planned + c.offset * 60000).toISOString().slice(0, 10));

/* where a place is in its day, in words, and whether it runs now (a pause there stops people mid-way) */
function phaseOf(c: DeskCity, now: number): { word: string; live: boolean } {
  if (c.buildStart == null) return { word: 'Starts ' + clockText(c.planned, c.offset), live: false };
  if (c.buildEnd != null && now < c.buildEnd) return { word: 'Building until ' + clockText(c.buildEnd, c.offset), live: true };
  if (c.voteEnd != null && now < c.voteEnd) return { word: 'Voting until ' + clockText(c.voteEnd, c.offset), live: true };
  return { word: 'Closed', live: false };
}
/* the clock, for screens the desk does not hand one: a tick every 20 seconds is enough for a phase */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 20000); return () => window.clearInterval(id); }, []);
  return now;
}

export function Place({ s, c, now, act, ask }: { s: DeskState; c: DeskCity; now: number; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run } = usePress(act);
  const ev = s.events.find((e) => e.id === s.event);
  const [f, setF] = useState(() => formOf(c));
  /* reset only when another city is chosen: the desk re-reads its state every few seconds, and that must never wipe
     what is being typed */
  const [was, setWas] = useState(c.id);
  if (was !== c.id) { setWas(c.id); setF(formOf(c)); }
  const dirty = JSON.stringify(f) !== JSON.stringify(formOf(c));
  useUnsaved(c.name + '’s settings', dirty);
  const set = (k: Exclude<keyof typeof f, 'partners'>) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const setPt = (i: number, v: Partial<Partner>) => setF((o) => ({ ...o, partners: o.partners.map((x, j) => (j === i ? { ...x, ...v } : x)) }));
  const live = c.buildStart != null, building = live && now < (c.buildEnd ?? 0);
  const save = (e: FormEvent) => {
    e.preventDefault();
    const planned = plannedIso(c, f.start);
    run('city', 'city.update', { city: c.id, name: f.name, venue: f.venue, luma: f.luma, lumaEvent: f.lumaEvent, editor: f.editor, prize: f.prize, partners: f.partners, ...(planned && !live ? { planned } : {}) }, () => f.name + ' is saved.');
  };

  const clock = (
    <Sec title="The clock" id="dk-clock" aside={live ? (building ? 'Building and voting until ' + clockText(c.buildEnd!, c.offset) : 'Closed') : 'Not started'}>
      <div className="da-clock">
        {!live ? (
          <>
            <p className="dk-note">A host starts building from Today once the room is ready. Start it here only if no host can.</p>
            <div className="dk-acts-row">
              <button type="button" className="fm-b" disabled={busy === 'clk'} onClick={() => ask({ title: 'Start building in ' + c.name + ' now?', text: 'The ' + c.buildMin + ' minutes start now and Submit appears on every phone there. This cannot be undone.', yes: 'Start building', danger: true, run: () => run('clk', 'clock.start', { city: c.id }, () => 'Building has started in ' + c.name + '.') })}>Start building now</button>
            </div>
          </>
        ) : building ? (
          <div className="da-clock-keys">
            <button type="button" className="fm-b" disabled={busy === 'clk'} onClick={() => ask({ title: 'Add 5 minutes to building in ' + c.name + '?', text: 'Building and voting both close 5 minutes later. The minutes cannot be taken back.', yes: 'Add 5 minutes', run: () => run('clk', 'clock.add', { city: c.id, what: 'build', mins: 5 }, () => 'Five minutes added.') })}>Add 5 minutes</button>
            <button type="button" className="fm-b is-danger" disabled={busy === 'clk'} onClick={() => ask({ title: 'End building in ' + c.name + ' now?', text: 'Building and voting close now, on every screen in the room. This cannot be undone.', yes: 'End building', danger: true, run: () => run('clk', 'clock.end', { city: c.id, what: 'build' }, () => 'Building has ended.') })}>End building now</button>
          </div>
        ) : <p className="dk-note">Building and voting have closed in {c.name}.</p>}
        <Status said={said} k="clk" />
      </div>
    </Sec>
  );

  const hint = (id: string, t: string) => <p className="dk-hint" id={id}>{t}</p>;
  const form = (
    <Sec title={live ? 'Settings' : c.name} id="dk-city" aside={c.zone.replace(/_/g, ' ')}>
      <form className="dk-form da-form" onSubmit={save} onReset={(e) => { e.preventDefault(); setF(formOf(c)); }}>
        <fieldset className="da-fs">
          <legend>Place</legend>
          <div className="dk-two">
            <div className="dk-f"><label className="dk-l" htmlFor="dk-c-n">Name</label><input id="dk-c-n" className="fm-i" required minLength={2} maxLength={60} autoComplete="off" value={f.name} onChange={set('name')} /></div>
            <div className="dk-f"><label className="dk-l" htmlFor="dk-c-v">Venue</label><input id="dk-c-v" className="fm-i" maxLength={120} autoComplete="off" value={f.venue} onChange={set('venue')} /></div>
          </div>
        </fieldset>
        <fieldset className="da-fs">
          <legend>Partners</legend>
          <p className="dk-hint">Shown after Supabase along the bottom of the stage, in this order, each logo in its own colours. None: Supabase alone.</p>
          {f.partners.length ? (
            <ol className="da-pts">
              {f.partners.map((pt, i) => (
                <li key={i} className="da-pt">
                  <div className="dk-f"><label className="dk-l" htmlFor={'dk-pt-n' + i}>Name</label><input id={'dk-pt-n' + i} className="fm-i" maxLength={60} autoComplete="off" value={pt.name} onChange={(e) => setPt(i, { name: e.target.value })} /></div>
                  <ImageField city={c.id} kind="logo" id={'dk-pt-l' + i} label="Logo" clear={false} value={pt.logo} onChange={(v) => setPt(i, { logo: v })} />
                  <div className="dk-f">
                    <label className="dk-l" htmlFor={'dk-pt-h' + i}>Height</label>
                    <input id={'dk-pt-h' + i} className="fm-i" type="number" inputMode="numeric" min={12} max={48} step={1} value={pt.h ?? 32} onChange={(e) => setPt(i, { h: Number(e.target.value) })} aria-describedby="dk-pt-h-h" />
                  </div>
                  <button type="button" className="dk-t" onClick={() => setF((o) => ({ ...o, partners: o.partners.filter((_, j) => j !== i) }))}>Remove<span className="sr-only">{' ' + (pt.name || 'partner ' + (i + 1))}</span></button>
                </li>
              ))}
            </ol>
          ) : null}
          {f.partners.length ? hint('dk-pt-h-h', 'Height in pixels beside the Supabase logo, which is 40.') : null}
          {f.partners.length < 4 ? <div className="dk-acts-row"><button type="button" className="fm-b is-quiet" onClick={() => setF((o) => ({ ...o, partners: [...o.partners, { name: '', logo: '', h: 32 }] }))}>Add a partner</button></div> : null}
        </fieldset>
        <fieldset className="da-fs">
          <legend>Time</legend>
          <div className="dk-two">
            <div className="dk-f">
              <label className="dk-l" htmlFor="dk-c-s">Building starts</label>
              <input id="dk-c-s" className="fm-i" type="time" required value={f.start} onChange={set('start')} disabled={live} aria-describedby="dk-c-s-h" />
              {hint('dk-c-s-h', live ? 'Locked: building has started. Change the end with the clock above.' : c.name + ' time, ' + localDayOf(c) + '.')}
            </div>
          </div>
        </fieldset>
        <fieldset className="da-fs">
          <legend>Luma</legend>
          <div className="dk-two">
            <div className="dk-f"><label className="dk-l" htmlFor="dk-c-l">Event page</label><input id="dk-c-l" className="fm-i" type="url" placeholder="https://lu.ma/…" autoComplete="off" spellCheck={false} value={f.luma} onChange={set('luma')} /></div>
            <div className="dk-f">
              <label className="dk-l" htmlFor="dk-c-le">Event ID</label>
              <input id="dk-c-le" className="fm-i" type="text" placeholder="evt-…" autoComplete="off" autoCapitalize="none" spellCheck={false} data-1p-ignore value={f.lumaEvent} onChange={set('lumaEvent')} aria-describedby="dk-c-le-h" />
              {hint('dk-c-le-h', s.luma ? 'Sync from Luma reads the guest list with it.' : 'Used once a Luma key is set.')}
            </div>
          </div>
        </fieldset>
        <fieldset className="da-fs">
          <legend>On the page</legend>
          <div className="dk-two">
            <div className="dk-f">
              <label className="dk-l" htmlFor="dk-c-p">Prize for first place</label>
              <input id="dk-c-p" className="fm-i" maxLength={120} autoComplete="off" value={f.prize} onChange={set('prize')} aria-describedby="dk-c-p-h" />
              {hint('dk-c-p-h', ev?.f.placePrize ? 'Left empty, the page says: ' + ev.f.placePrize + '.' : 'Optional.')}
            </div>
            <div className="dk-f">
              <label className="dk-l" htmlFor="dk-c-e">Editor named</label>
              <input id="dk-c-e" className="fm-i" maxLength={40} autoComplete="off" value={f.editor} onChange={set('editor')} aria-describedby="dk-c-e-h" />
              {hint('dk-c-e-h', 'Optional. A sponsor’s editor, named on the city page.')}
            </div>
          </div>
        </fieldset>
        {dirty || busy === 'city' ? (
          <div className="dk-savebar da-savebar">
            <p className="dk-status">Not saved yet.</p>
            <div className="da-savebar-k">
              <button type="reset" className="fm-b is-quiet" disabled={busy === 'city'}>Reset</button>
              <button type="submit" className="fm-b is-go" disabled={busy === 'city'} aria-busy={busy === 'city'}>{busy === 'city' ? 'Saving…' : 'Save changes'}</button>
            </div>
          </div>
        ) : null}
        <Status said={said} k="city" />
      </form>
    </Sec>
  );
  /* while the place runs, the clock is what a host came for */
  return live ? <>{clock}{form}</> : <>{form}{clock}</>;
}
function formOf(c: DeskCity) { return { name: c.name, prize: c.prize, start: clockText(c.planned, c.offset), venue: c.venue, luma: c.luma, lumaEvent: c.lumaEvent, editor: c.editor, partners: c.partners.map((x) => ({ ...x })) }; }

/* the kinds, in the order the list shows them, with what each can do */
const KINDS: { id: RoleKind; one: string; many: string; can: string }[] = [
  { id: 'admin', one: 'Admin', many: 'Admins', can: 'Everything in this event: its places, people, format and final.' },
  { id: 'host', one: 'Host', many: 'Hosts', can: 'Runs a place on the day: the guest list, the door, the stage and the clock.' },
  { id: 'judge', one: 'Judge', many: 'Judges', can: 'Votes on the entries from the minute judges come in, and sees their flags.' },
  { id: 'scout', one: 'Scout', many: 'Scouts', can: 'Votes on the city page like everyone, and each vote counts more (Format sets how much). Nobody sees who they are, and they get no desk.' },
  { id: 'super', one: 'Super admin', many: 'Super admins', can: 'Everything in every event, and makes new events.' },
];
const asA = (k: RoleKind) => (k === 'admin' ? 'an admin' : 'a ' + KINDS.find((x) => x.id === k)!.one.toLowerCase());

export function People({ s, act, ask }: { s: DeskState; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run } = usePress(act);
  const ev = s.events.find((e) => e.id === s.event)!;
  const many = s.cities.length > 1;
  const [f, setF] = useState({ email: '', name: '', role: 'host' as RoleKind, city: s.city || (many ? '' : s.cities[0]?.id || ''), budget: String(ev.f.judgeBudget) });
  const [open, setOpen] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const cityName = (id: string | null) => (id ? s.cities.find((x) => x.id === id)?.name || id : many ? 'every place' : ev.short);
  const kinds = KINDS.filter((k) => k.id !== 'super' || s.me.super);
  const budgets = ev.f.decide !== 'votes' && ev.f.judging === 'budget';
  const scopeOf = (r: RoleKind) => (r === 'admin' || r === 'super' ? null : f.city || null);
  const outbox = s.mail === 'outbox';
  const add = (e: FormEvent) => {
    e.preventDefault();
    run('add', 'role.add', { event: ev.id, email: f.email, name: f.name, role: f.role, roleCity: scopeOf(f.role), budget: Number(f.budget) }, () => {
      const t = (f.name || f.email) + ' is ' + asA(f.role) + (f.role === 'super' ? '' : f.role === 'admin' ? ' of ' + ev.short : ' for ' + cityName(scopeOf(f.role))) + '. ' + (outbox ? 'Email is not connected here, so nothing was sent.' : 'They have an email with the link.');
      setF((o) => ({ ...o, email: '', name: '' })); return t;
    });
  };
  /* "Add a host" on a place with none: the form opens on that place, with the email field ready */
  const addHostFor = (city: string) => {
    setF((o) => ({ ...o, role: 'host', city }));
    setOpen(true);
    requestAnimationFrame(() => { const el = document.getElementById('dk-p-e'); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus({ preventScroll: true }); });
  };
  const all = s.people.concat(s.me.super ? s.supers : []);
  const roleWord = KINDS.find((k) => k.id === f.role)!.one.toLowerCase();

  const row = (p: DeskPerson, kind: (typeof KINDS)[number], showWhere: boolean) => {
    const k = 'r:' + p.role;
    const where = kind.id === 'super' ? 'Every event' : kind.id === 'admin' ? 'The whole event' : p.city ? cityName(p.city) : kind.id === 'judge' || kind.id === 'scout' ? 'The whole event' : 'Every place';
    const work = kind.id !== 'judge' ? null : ev.f.judging === 'scores' ? p.scored + (p.scored === 1 ? ' project scored' : ' projects scored') : budgets ? p.used + ' of ' + p.budget + ' votes used' : null;
    const who = p.name || p.email;
    const removable = p.email !== s.me.email || (kind.id !== 'super' && kind.id !== 'admin');
    /* the email again only where it can help: they have not signed in, or it did not arrive */
    const again = !p.signedIn || !!p.mailFailed;
    return (
      <li key={p.role} className="dk-row da-prow">
        <div className="dk-who">
          <b>{who}</b>
          <span>{[p.name ? p.email : '', showWhere ? where : ''].filter(Boolean).join(' · ')}</span>
          <div className="dk-marks">
            <span className={p.signedIn ? 'is-on' : ''}>{p.signedIn ? 'Has signed in' : 'Not signed in yet'}</span>
            {work ? <span className="is-on">{work}</span> : null}
            {p.mailFailed ? <span className="dk-bad">The email did not arrive: {p.mailFailed}</span> : null}
          </div>
          <Status said={said} k={k} />
        </div>
        <div className="da-more">
          <More label={'More for ' + who} items={[
            again && { label: p.mailFailed ? 'Send the email again' : 'Send their link again', off: busy === k, run: () => run(k, 'role.again', { id: p.role }, () => outbox ? 'Email is not connected here, so nothing was sent.' : 'Sent again.') },
            removable && { label: 'Remove as ' + kind.one.toLowerCase(), danger: true, off: busy === 'gone:' + kind.id, run: () => ask({ title: 'Remove ' + who + ' as ' + asA(kind.id) + '?', text: kind.id === 'judge' ? 'What they have given stays counted.' : 'They lose the desk for ' + where.toLowerCase() + ' at once.', yes: 'Remove', danger: true, run: () => run('gone:' + kind.id, 'role.remove', { id: p.role }, () => who + ' is no longer ' + asA(kind.id) + '.') }) },
          ]} />
        </div>
      </li>
    );
  };

  return (
    <>
      <Collapsible open={open} onOpenChange={setOpen} className="da-add">
        <div className="da-addhead">
          <p className="dk-note">Admins run {ev.short}; hosts run one place on the day; judges vote from the minute they come in.</p>
          <CollapsibleTrigger className="fm-b da-addt">{open ? 'Close' : 'Add a person'}</CollapsibleTrigger>
        </div>
        <CollapsiblePanel keepMounted className="da-addp">
          <form className="dk-form da-addform" onSubmit={add} aria-labelledby="dk-p-add">
            <h2 className="dk-h2" id="dk-p-add">Add someone to {ev.short}</h2>
            <div className="dk-two">
              <div className="dk-f"><label className="dk-l" htmlFor="dk-p-e">Email</label><input id="dk-p-e" className="fm-i" type="email" required autoComplete="off" spellCheck={false} data-1p-ignore value={f.email} onChange={set('email')} /></div>
              <div className="dk-f"><label className="dk-l" htmlFor="dk-p-n">Name{' '}<small>Optional</small></label><input id="dk-p-n" className="fm-i" maxLength={60} autoComplete="off" data-1p-ignore value={f.name} onChange={set('name')} /></div>
            </div>
            <div className="dk-f">
              <span className="dk-l" id="dk-p-rl">Role</span>
              <div className="da-seg">
                <Seg label="Role" value={f.role} items={kinds.map((k) => ({ value: k.id, label: k.one }))} onPick={(v) => set('role')({ target: { value: v } })} />
              </div>
              <p className="dk-hint" id="dk-p-rh">{KINDS.find((k) => k.id === f.role)!.can}</p>
            </div>
            {f.role === 'host' || f.role === 'judge' || f.role === 'scout' ? (
              <div className="dk-two">
                {many ? (
                  <div className="dk-f"><span className="dk-l" id="dk-p-cl">Where</span>
                    <Pick id="dk-p-c" label="Where" labelledBy="dk-p-cl" wide value={f.city} onPick={(v) => set('city')({ target: { value: v } })}
                      items={[{ value: '', label: f.role === 'judge' || f.role === 'scout' ? 'The whole event' : 'Every place' }].concat(s.cities.map((x) => ({ value: x.id, label: x.name })))} /></div>
                ) : null}
                {f.role === 'judge' && budgets ? <div className="dk-f"><label className="dk-l" htmlFor="dk-p-b">Votes{' '}<small>{f.city || !many ? 'For this place' : 'Across the event'}</small></label><input id="dk-p-b" className="fm-i" type="number" inputMode="numeric" min={1} max={1000} value={f.budget} onChange={set('budget')} /></div> : null}
              </div>
            ) : null}
            {f.role === 'judge' && ev.f.decide === 'votes' ? <p className="dk-warn" style={{ margin: 0 }}><b>In this event only the votes decide.</b> A judge can see the entries and their flags, but has no say until Format gives judges one.</p> : null}
            <div className="dk-acts-row">
              <button type="submit" className="fm-b is-go" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : outbox ? 'Add ' + roleWord : 'Add ' + roleWord + ' and email them'}</button>
              {outbox ? <span className="dk-hint">Email is not connected here: nothing is sent.</span> : null}
            </div>
            <Status said={said} k="add" />
          </form>
        </CollapsiblePanel>
      </Collapsible>

      {kinds.map((kind) => {
        const list = all.filter((p) => p.kind === kind.id).sort((a, b) => Number(!!a.city) - Number(!!b.city) || cityName(a.city).localeCompare(cityName(b.city)));
        if (!list.length && kind.id === 'super') return null;
        /* hosts by place, so a place with nobody to run it shows */
        if (kind.id === 'host' && many) {
          const everywhere = list.filter((p) => !p.city);
          const places = s.cities.slice().sort((a, b) => a.name.localeCompare(b.name));
          const none = places.filter((x) => !list.some((p) => p.city === x.id)).length;
          return (
            <Sec key={kind.id} title={kind.many} id={'dk-p-' + kind.id} aside={list.length + (none ? ' · ' + none + (none === 1 ? ' place' : ' places') + ' without one' : '')}>
              <ul className="dk-list da-groups">
                {everywhere.length ? <li className="da-gh">Every place</li> : null}
                {everywhere.map((p) => row(p, kind, false))}
                {places.map((x) => {
                  const hs = list.filter((p) => p.city === x.id);
                  return (
                    hs.length ? (
                      <Fragment key={x.id}>
                        <li className="da-gh">{x.name}</li>
                        {hs.map((p) => row(p, kind, false))}
                      </Fragment>
                    ) : (
                      <li key={x.id} className="dk-row da-nohost">
                        <div className="dk-who"><b>{x.name}</b><span>No host yet</span></div>
                        <div className="da-more"><button type="button" className="dk-t" aria-label={'Add a host for ' + x.name} onClick={() => addHostFor(x.id)}>Add a host</button></div>
                      </li>
                    )
                  );
                })}
              </ul>
              <Status said={said} k={'gone:' + kind.id} />
            </Sec>
          );
        }
        return (
          <Sec key={kind.id} title={kind.many} id={'dk-p-' + kind.id} aside={String(list.length)}>
            {list.length ? <ul className="dk-list">{list.map((p) => row(p, kind, true))}</ul>
              : <p className="dk-empty"><b>No {kind.many.toLowerCase()} yet</b>{kind.can} Press Add a person to give someone this role.</p>}
            <Status said={said} k={'gone:' + kind.id} />
          </Sec>
        );
      })}
    </>
  );
}

export function Switches({ s, c, act, ask }: { s: DeskState; c: DeskCity | null; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run } = usePress(act);
  const now = useNow();
  const ev = s.events.find((e) => e.id === s.event)!;
  const anySub = s.cities.some((x) => x.submissionsPaused), anyVote = s.cities.some((x) => x.votingPaused);
  const allSub = s.cities.every((x) => x.submissionsPaused), allVote = s.cities.every((x) => x.votingPaused);
  const voting = ev.f.decide !== 'judges';
  const g = s.gate;
  const opens = g ? new Date(g.opensAt).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : '';
  const gateSay = !g ? '' : g.why === 'desk' ? (g.open ? 'Open: opened here at the desk, before the time.' : 'Closed: kept closed here at the desk.') + ' The time says ' + opens + '.'
    : g.open ? 'Open since ' + opens + '.' : 'Closed until ' + opens + '. Until then, everyone but hosts, judges and admins is sent to the preview page.';
  const one = s.cities.length === 1 ? s.cities[0] : c;

  /* a flip: resuming goes at once; pausing a place that runs now asks first, since people there are mid-way */
  const flip = (key: string, x: DeskCity, what: 'submissions' | 'voting') => {
    const paused = what === 'submissions' ? x.submissionsPaused : x.votingPaused;
    const field = what === 'submissions' ? 'submissionsPaused' : 'votingPaused', Word = what === 'submissions' ? 'Submissions' : 'Voting';
    const go = () => run(key, 'switch', { city: x.id, [field]: !paused }, () => paused ? Word + ' is open again in ' + x.name + '.' : Word + ' is paused in ' + x.name + '.');
    if (!paused && phaseOf(x, now).live) {
      ask({ title: 'Pause ' + what + ' in ' + x.name + '?', text: x.name + ' is running now. ' + (what === 'submissions' ? 'Nobody there can submit or edit' : 'Votes there are refused') + ' until you turn it back on.', yes: 'Pause ' + what, danger: true, run: go });
    } else go();
  };
  /* the switch is a pause; what the word says is what people there can do now: before the start and after the close the
     clock decides, not the switch */
  const state = (paused: boolean, x: DeskCity) => {
    const closed = x.buildStart != null && now >= Math.max(x.voteEnd ?? 0, x.buildEnd ?? 0), before = x.buildStart == null;
    return <span className={'da-state' + (paused ? ' is-paused' : '')} aria-hidden="true">{paused ? 'Paused' : closed ? 'Closed' : before ? 'Not yet' : 'Open'}</span>;
  };
  const sorted = s.cities.slice().sort((a, b) => (a.buildStart ?? a.planned) - (b.buildStart ?? b.planned) || a.name.localeCompare(b.name));

  return (
    <>
      {one ? (
        <Sec title={one.name} id="dk-sw-c" aside={phaseOf(one, now).word}>
          <div className="dk-list da-swcard">
            <div className="dk-sw">
              <div><b>Submissions</b><span className={one.submissionsPaused ? 'is-paused' : ''}>{one.submissionsPaused ? 'Paused: nobody in ' + one.name + ' can submit or edit.' : (one.buildStart != null && now >= (one.buildEnd ?? 0) ? 'Closed by the clock. The switch only pauses while building runs.' : 'Open while building runs.')}</span></div>
              <div className="da-swk">{state(one.submissionsPaused, one)}<Tog on={!one.submissionsPaused} disabled={busy === 'sub'} label={'Submissions open in ' + one.name} onFlip={() => flip('sub', one, 'submissions')} /></div>
            </div>
            {voting ? (
              <div className="dk-sw">
                <div><b>Voting</b><span className={one.votingPaused ? 'is-paused' : ''}>{one.votingPaused ? 'Paused: votes in ' + one.name + ' are refused.' : 'Open from the start of building until voting closes.'}</span></div>
                <div className="da-swk">{state(one.votingPaused, one)}<Tog on={!one.votingPaused} disabled={busy === 'vote'} label={'Voting open in ' + one.name} onFlip={() => flip('vote', one, 'voting')} /></div>
              </div>
            ) : null}
          </div>
          <Status said={said} k="sub" />
          <Status said={said} k="vote" />
        </Sec>
      ) : null}
      {s.cities.length > 1 ? (
        <Sec title={'Every place in ' + ev.short} id="dk-sw-all">
          <div className="dk-acts-row">
            {([['submissions', anySub, allSub, 'submit or edit'], ...(voting ? [['voting', anyVote, allVote, 'vote']] as const : [])] as const).map(([what, any, every, verb]) => {
              const key = what === 'submissions' ? 'submissionsPaused' : 'votingPaused', Word = what === 'submissions' ? 'Submissions' : 'Voting';
              return (
                <Fragment key={what}>
                  {every ? null : <button type="button" className="fm-b" disabled={busy === 'all'} onClick={() => ask({ title: 'Pause ' + what + ' in every place?', text: 'Nobody in ' + ev.short + ' can ' + verb + ' until you resume.', yes: 'Pause everywhere', danger: true, run: () => run('all', 'switch', { event: ev.id, all: true, [key]: true }, () => Word + ' is paused in every place.') })}>Pause {what} everywhere</button>}
                  {any ? <button type="button" className="fm-b" disabled={busy === 'all'} onClick={() => ask({ title: 'Resume ' + what + ' everywhere?', text: 'Every place opens again at once.', yes: 'Resume everywhere', run: () => run('all', 'switch', { event: ev.id, all: true, [key]: false }, () => Word + ' is open in every place.') })}>Resume {what} everywhere</button> : null}
                </Fragment>
              );
            })}
          </div>
          <Status said={said} k="all" />
          <ul className="dk-list da-swlist">
            {sorted.map((x) => {
              const ph = phaseOf(x, now);
              return (
                <li key={x.id} className="dk-row dk-swrow da-swrow">
                  <div className="dk-who"><b>{x.name}</b><span className={ph.live ? 'da-live' : undefined}>{ph.word}</span><Status said={said} k={'row' + x.id} /></div>
                  <label><span className="da-swl">Submissions</span>{state(x.submissionsPaused, x)}<Tog on={!x.submissionsPaused} disabled={busy === 'row' + x.id} label={'Submissions open in ' + x.name} onFlip={() => flip('row' + x.id, x, 'submissions')} /></label>
                  {voting ? <label><span className="da-swl">Voting</span>{state(x.votingPaused, x)}<Tog on={!x.votingPaused} disabled={busy === 'row' + x.id} label={'Voting open in ' + x.name} onFlip={() => flip('row' + x.id, x, 'voting')} /></label> : <span />}
                </li>
              );
            })}
          </ul>
        </Sec>
      ) : null}
      {g ? (
        <Sec title="The day pages" id="dk-sw-gate" aside={g.open ? 'Open' : 'Closed'}>
          <div className="dk-list da-swcard">
            <div className="dk-sw">
              <div><b>The home and the city pages</b><span>{gateSay}</span></div>
              <button type="button" className="fm-b" disabled={busy === 'gate'} onClick={() => g.open
                ? ask({ title: 'Close the day pages?', text: 'Everyone but hosts, judges and admins is sent to the preview page until you open them again.', yes: 'Close them', danger: true, run: () => run('gate', 'gate.set', { open: 'closed' }, () => 'The day pages are closed.') })
                : ask({ title: 'Open the day pages now?', text: 'The home and every city page open for everyone, before the time.', yes: 'Open now', run: () => run('gate', 'gate.set', { open: 'open' }, () => 'The day pages are open.') })}>{g.open ? 'Close' : 'Open now'}</button>
            </div>
          </div>
          {g.override !== 'auto' ? <div className="dk-acts-row da-after"><button type="button" className="dk-t" disabled={busy === 'gate'} onClick={() => run('gate', 'gate.set', { open: 'auto' }, () => 'Back to the time: the pages open at ' + opens + '.')}>Follow the time again</button></div> : null}
          <Status said={said} k="gate" />
        </Sec>
      ) : null}
    </>
  );
}

const PAGE = 50;
function Emails({ s, now, act }: { s: DeskState; now: number; act: DeskAct }) {
  const { busy, said, run, say } = usePress(act);
  /* when the browser refuses the clipboard, the link shows in a field that selects itself */
  const [shown, setShown] = useState<{ id: string; link: string } | null>(null);
  const [which, setWhich] = useState<'all' | 'unsent'>('all'), [q, setQ] = useState(''), [n, setN] = useState(PAGE);
  const what = (o: DeskState['outbox'][number]) => (TEMPLATE[o.template] || o.template) + (o.city ? ', ' + (s.cities.find((x) => x.id === o.city)?.name || o.city) : '');
  const unsent = s.outbox.filter((o) => o.status !== 'sent').length;
  const t = q.trim().toLowerCase();
  const list = s.outbox.filter((o) => (which === 'all' || o.status !== 'sent') && (!t || (o.to + ' ' + what(o)).toLowerCase().includes(t)));
  /* the state only where it says something: a failure, or a wait when email is connected */
  const note = (o: DeskState['outbox'][number]) => o.status === 'failed' ? 'Failed' + (o.error ? ': ' + o.error : '') : s.mail !== 'outbox' && o.status !== 'sent' ? STATUS[o.status] || o.status : '';
  return (
    <section className="dk-sec da-log" aria-labelledby="dk-out">
      <h2 className="dk-h2" id="dk-out">Emails<small>{s.mail === 'outbox' ? 'Email not connected: nothing is sent' : 'Codes and role emails, through Resend'}</small></h2>
      {s.outbox.length ? (
        <>
          <div className="dk-listhead da-lh">
            <input className="fm-i" type="search" aria-label="Search emails by address" placeholder="Search by address" autoComplete="off" spellCheck={false} value={q} onChange={(e) => { setQ(e.target.value); setN(PAGE); }} />
            <div className="da-seg"><Seg label="Which emails" value={which} items={[{ value: 'all', label: 'All ' + s.outbox.length }, { value: 'unsent', label: 'Not sent ' + unsent }]} onPick={(v) => { setWhich(v as 'all' | 'unsent'); setN(PAGE); }} /></div>
          </div>
          {list.length ? (
            <table className="dk-tbl">
              <thead><tr><th>To</th><th>What</th><th>When</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.slice(0, n).map((o) => (
                  <tr key={o.id}>
                    <td className="dk-lead">{o.to}{o.code ? <> · code <b className="dk-codev">{o.code}</b></> : null}
                      <span className="dk-oneline">{[what(o), note(o), ago(o.at, now)].filter(Boolean).join(' · ')}</span>
                      {shown?.id === o.id ? <input className="fm-i" style={{ marginTop: 'var(--s-2)' }} readOnly value={shown.link} aria-label={'Link sent to ' + o.to} onFocus={(e) => e.target.select()} /> : null}
                      <Status said={said} k={'o:' + o.id} /></td>
                    <td className="dk-mid">{what(o)}{note(o) ? <span className={'da-sub' + (o.status === 'failed' ? ' dk-bad' : '')}>{note(o)}</span> : null}</td>
                    <td className="dk-tnum dk-mid">{ago(o.at, now)}</td>
                    <td><div className="dk-cell-acts">
                      {o.link ? <button type="button" className="dk-t" aria-label={'Copy the link sent to ' + o.to} onClick={async () => { if (await copyText(o.link)) say('o:' + o.id, 'Link copied.'); else { setShown({ id: o.id, link: o.link }); say('o:' + o.id, 'Copy the link above.'); } }}>Copy link</button> : null}
                      {o.status === 'failed' ? <button type="button" className="dk-t" disabled={busy === 'o:' + o.id} aria-label={'Retry the email to ' + o.to} onClick={() => run('o:' + o.id, 'outbox.retry', { id: o.id, event: s.event }, () => 'Sent again.')}>Retry</button> : null}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="dk-empty"><b>No emails match</b>{t ? 'Nothing sent to an address with “' + q.trim() + '”.' : 'Every email has gone out.'}</p>}
          {list.length > n ? <div className="dk-acts-row da-after"><button type="button" className="fm-b" onClick={() => setN(n + PAGE)}>Show {Math.min(PAGE, list.length - n)} more</button><span className="dk-hint">{n} of {list.length} shown</span></div> : null}
        </>
      ) : <p className="dk-empty"><b>No emails yet</b>Sign-in codes and role emails show here once the site sends one.</p>}
      {s.devCodes ? <p className="dk-note">Codes show here because this is the development server.</p> : null}
    </section>
  );
}

function LogList({ s, now }: { s: DeskState; now: number }) {
  const [n, setN] = useState(PAGE);
  return (
    <section className="dk-sec da-log" aria-labelledby="dk-log">
      <h2 className="dk-h2" id="dk-log">Log<small>{'Last ' + s.log.length}</small></h2>
      {s.log.length ? (
        <>
          <table className="dk-tbl">
            <thead><tr><th>When</th><th>What</th><th>Who</th><th>Place</th></tr></thead>
            <tbody>
              {s.log.slice(0, n).map((l) => {
                const what = l.what.charAt(0).toUpperCase() + l.what.slice(1), where = l.city ? s.cities.find((x) => x.id === l.city)?.name || l.city : 'The event';
                return <tr key={l.id}><td className="dk-tnum dk-mid">{ago(l.at, now)}</td><td className="dk-lead">{what}<span className="dk-oneline">{[l.who || 'The system', where, ago(l.at, now)].join(' · ')}</span></td><td className="dk-mid">{l.who || 'The system'}</td><td className="dk-mid">{where}</td></tr>;
              })}
            </tbody>
          </table>
          {s.log.length > n ? <div className="dk-acts-row da-after"><button type="button" className="fm-b" onClick={() => setN(n + PAGE)}>Show {Math.min(PAGE, s.log.length - n)} more</button><span className="dk-hint">{n} of {s.log.length} shown</span></div> : null}
        </>
      ) : <p className="dk-empty"><b>Nothing logged yet</b>Starts, pauses, check-ins and role changes made on the desk show here.</p>}
    </section>
  );
}

/* Log: what was done on the desk, and the emails the site sent (sign-in and claim codes, role emails) */
export function Log({ s, now, act }: { s: DeskState; now: number; act: DeskAct }) {
  const [view, setView] = useState<'log' | 'emails'>('log');
  if (s.has.indexOf('log') < 0 && !s.log.length) return <p className="dk-note" aria-busy="true">Reading the log…</p>;
  return (
    <>
      <div className="da-seg da-view"><Seg label="Show" value={view} items={[{ value: 'log', label: 'Log' }, { value: 'emails', label: 'Emails' }]} onPick={(v) => setView(v as 'log' | 'emails')} /></div>
      {view === 'log' ? <LogList s={s} now={now} /> : <Emails s={s} now={now} act={act} />}
    </>
  );
}
