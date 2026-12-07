'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHECKS, cityLabel, atCity, entryName, nameFrom, pitchFrom, withScheme, type FieldName } from '@/lib/forms';
import { defaultTitle } from '@/lib/event/checks';
import { emit, meNow, store, useSubmission, type Entry, type EntryCheck, type StepId, type Submission } from './store';
import { FM_ACT, FM_DONE, FM_F, FM_FORM, FM_H, FM_L, FM_NOTE, FM_P, FM_T, ErrBox, Sheet, token, useSheet } from './sheet';
import { useForms } from './forms-provider';
import { EditorFold } from './editor-fold';
import type { Who } from './sign-in-sheet';
import { SERVER, MCP_ON } from '@/lib/hackday-server';
import { submit } from '@/lib/submit';
import { NOT_SAVED, checkInStep, notListedAnywhere } from '@/lib/event/rule';
import { at } from '@/lib/routes';
import { Swap } from './swap';
import { AnimatePresence, m } from 'motion/react';
import { Grow, Moves, moving, rootTimes } from '@/components/shared/moves';

/* Submit: one entry per person. The same sheet edits it until building closes, then says so. A new entry gets two
   parts under one sentence about the rules: from your editor first (the sentence to say), then in the browser (this
   form). Both run the same checks. Editing an entry is the form alone.
   On a site with the backend, a person on a list whom no host has checked in yet sees that step first (rule 7c): it
   looks again by itself and opens the form the moment the host has done it; a refusal for the same reason later
   brings the step back with everything typed kept. */
export type SubmitOpts = { city?: string; cityName?: string; deadline?: Date | string; off?: number };
type Fields = { name: string; pitch: string; repo: string; demo: string; video: string; rules: boolean };
const isPast = (d: Date | string) => Date.now() > new Date(d).getTime();

export function SubmitSheet({ o, who, done, again, share }: { o: SubmitOpts; who: Who; done: (e: Entry | null) => void; again: () => void; share: (e: Entry) => void }) {
  const [mine] = useState(() => store.entryFor(who.handle));
  const edit = !!mine, saved = useRef<Entry | null>(null), demoRef = useRef<HTMLInputElement>(null);
  const cityName = edit ? (mine!.cityName || cityLabel(mine!.city)) : (o.cityName || cityLabel(o.city));
  /* a submit still being checked (or waiting for a host, or just refused) opens on its steps; Edit from there opens the
     form (stepsSeen) */
  const [doneEntry, setDoneEntry] = useState<Entry | null>(() => { const sub = meNow()?.submission; return mine && sub && sub.state !== 'published' && sub.state !== 'replaced' && stepsSeen !== sub.id ? mine : null; });
  const [gone, setGone] = useState(false);
  const [needRoom] = useState(() => { const m = meNow(); return store.isLive() && !!m?.pass && !m.pass.checkedIn; }), roomRef = useRef<HTMLButtonElement>(null);
  /* signed in but on no city's list: they can vote, and the sheet says how to get on a list rather than show a form */
  const [unlisted] = useState(() => store.isLive() && !mine && !meNow()?.pass);
  return (
    <Sheet wide art={{ city: (edit ? mine!.city : o.city) || null }} label={doneEntry ? (edit ? 'Saved' : 'Submitted') : cityName ? 'Entry · ' + cityName : 'Entry'} focusRef={needRoom ? roomRef : edit ? undefined : demoRef} onDone={() => done(saved.current)}>
      {/* the form giving way to its result: the sheet eases to its new height instead of jumping */}
      <Grow step={unlisted ? 'unlisted' : gone ? 'gone' : doneEntry ? 'done' : 'form'}>
      {unlisted ? <NotListedView />
        : gone ? <GoneView cityName={cityName} />
        : doneEntry
        ? <DoneView edit={edit} entry={doneEntry} cityName={cityName} until={until(edit, mine, o)} again={again} share={share} />
        : <SubmitForm o={o} who={who} mine={mine} cityName={cityName} demoRef={demoRef} roomRef={roomRef} needRoom={needRoom} onSaved={(e) => { saved.current = e; setDoneEntry(e); }} onDeleted={() => { saved.current = null; setGone(true); }} />}
      </Grow>
    </Sheet>
  );
}
/* the submit whose steps were left by Edit: the next open shows the form */
let stepsSeen: string | null = null;
function deadlineOf(edit: boolean, mine: Entry | null, o: SubmitOpts) { return edit ? (mine!.deadline || o.deadline) : o.deadline; }
function until(edit: boolean, mine: Entry | null, o: SubmitOpts) { const d = deadlineOf(edit, mine, o); return d ? atCity(d, o.off) : ''; }

/* look: a state to start in, for the sheets' bench only (filled fields, errors, the check-in step, closed, busy) */
type Peek = { url: string; icon: string; title: string; desc: string; busy: boolean };
export type SubmitLook = { f?: Partial<Fields>; err?: Partial<Record<FieldName, string>>; hostSaid?: string; why?: string; closed?: boolean; busy?: boolean; formErr?: string; peek?: Peek; live?: boolean };
export function SubmitForm({ o, who, mine, cityName, demoRef, roomRef, needRoom, onSaved, onDeleted, look }: { o: SubmitOpts; who: Who; mine: Entry | null; cityName: string; demoRef: React.RefObject<HTMLInputElement | null>; roomRef: React.RefObject<HTMLButtonElement | null>; needRoom: boolean; onSaved: (e: Entry) => void; onDeleted: () => void; look?: SubmitLook }) {
  const { id, busy: busyRef, open: openRef, focus } = useSheet(), edit = !!mine;
  const city = edit ? mine!.city : o.city, deadline = deadlineOf(edit, mine, o), untilT = until(edit, mine, o);
  const otherCity = edit && o.city && mine!.city !== o.city;
  const [f, setF] = useState<Fields>(() => edit ? { name: mine!.name || '', pitch: mine!.pitch || '', repo: mine!.repo || '', demo: mine!.demo || '', video: mine!.video || '', rules: true, ...look?.f } : { name: '', pitch: '', repo: '', demo: '', video: '', rules: false, ...look?.f });
  const [err, setErr] = useState<Partial<Record<FieldName, string>>>(look?.err ?? {});
  const [busy, setBusy] = useState(!!look?.busy), [closed, setClosed] = useState(!!look?.closed);
  /* live: the public name is asked for once, when Luma gave none; never taken from the email */
  const live = look?.live ?? store.isLive(), askName = live && !who.handle;
  const [by, setBy] = useState(''), [byErr, setByErr] = useState(''), [formErr, setFormErr] = useState(look?.formErr ?? '');
  const [del, setDel] = useState<'' | 'ask' | 'busy'>(''), delRef = useRef<HTMLDivElement>(null);
  /* once asked, the whole confirmation (what it does, and the way back) comes into view, clear of the sheet's fade */
  useEffect(() => { if (del === 'ask') delRef.current?.scrollIntoView({ block: 'nearest' }); }, [del]);
  const byRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null), headRef = useRef<HTMLHeadingElement>(null);
  /* what is asked: the link to your app and the repo (and the pledge). The name and pitch are always the page's title and
     description, read again on every save; an edit shows them, never as fields */
  const names: FieldName[] = ['demo', 'repo', 'rules'];
  /* the check-in step: shown first when needed, and again if the server says so; the form below keeps its values */
  const [room, setRoom] = useState(needRoom), [inNote, setInNote] = useState('');
  const [why, setWhy] = useState(look?.why ?? ''), [hostSaid, setHostSaid] = useState(look?.hostSaid ?? '');
  const roomCity = meNow()?.pass?.cityName || cityName;
  const toRoom = (reason: string) => { setRoom(true); setWhy(reason); setHostSaid(''); window.setTimeout(() => roomRef.current?.focus(), 0); };
  const leaveRoom = () => {
    setRoom(false); setWhy(''); setHostSaid(''); setFormErr(''); setInNote('You’re checked in.'); emit();
    window.setTimeout(() => focus(document.getElementById(id + '-demo')), 0);
  };
  /* a host checks the person in at the desk while this step is open: look again when the step shows, every few
     seconds, when the page comes back into view, and when they say so */
  const [looking, setLooking] = useState(false);
  const hostChecked = () => {
    if (looking) return; setLooking(true); setHostSaid('');
    store.refresh().then(() => {
      setLooking(false); if (!openRef.current) return;
      if (meNow()?.pass?.checkedIn) leaveRoom(); else setHostSaid('Not checked in yet.');
    });
  };
  useEffect(() => {
    if (!room || !live || look) return;
    let on = true;
    const seek = () => { if (document.visibilityState !== 'visible') return; store.refresh().then(() => { if (on && meNow()?.pass?.checkedIn) { on = false; setRoom(false); setWhy(''); setHostSaid(''); setFormErr(''); setInNote('You’re checked in.'); window.setTimeout(() => focus(document.getElementById(id + '-demo')), 0); } }); };
    seek();
    const iv = window.setInterval(seek, 8000);
    window.addEventListener('focus', seek); document.addEventListener('visibilitychange', seek);
    return () => { on = false; window.clearInterval(iv); window.removeEventListener('focus', seek); document.removeEventListener('visibilitychange', seek); };
  }, [room, live, focus, id, look]);

  /* the preview page, read once its link is in: its icon and the name the entry will take show under the field */
  const [peek, setPeek] = useState<Peek | null>(look?.peek ?? null), asked = useRef('');
  const peekAt = async (raw: string) => {
    const url = withScheme(raw.trim());
    if (!url || CHECKS.demo(url)) { asked.current = ''; if (peek) setPeek(null); return; }
    if (!live || peek?.url === url) return;
    asked.current = url; setPeek({ url, icon: '', title: '', desc: '', busy: true });
    try {
      const r = await fetch(at('/api/entry/peek'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
      const j = (await r.json()) as { found?: boolean; title?: string; description?: string; icon?: string; error?: string };
      if (!openRef.current || asked.current !== url) return;
      if (j.error) { setPeek(null); setErr((e) => ({ ...e, demo: j.error })); return; }
      setPeek({ url, icon: j.found ? j.icon || '' : '', title: j.found ? (j.title || '').trim() : '', desc: j.found ? (j.description || '').trim() : '', busy: false });
    } catch { if (asked.current === url) setPeek({ url, icon: '', title: '', desc: '', busy: false }); }
  };
  const named = nameFrom(peek && !peek.busy ? peek.title : '');
  const check = (n: FieldName, v: string | boolean) => { const m = CHECKS[n](v); setErr((e) => ({ ...e, [n]: m })); return !m; };
  const set = (n: FieldName, v: string | boolean) => { setF((x) => ({ ...x, [n]: v })); if (err[n]) check(n, v); };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault(); if (busyRef.current) return;
    let first: HTMLElement | null = null;
    /* an edit's save reads the page again: a new title, description, screenshot and clip */
    const again = edit;
    names.forEach((n) => { if (!check(n, f[n]) && !first) first = (formRef.current?.elements.namedItem(n) as HTMLElement | null) || null; });
    if (askName && !by.trim()) { setByErr('Say your name as it should show beside your project.'); if (!first) first = byRef.current; }
    if (first) { (first as HTMLElement).focus(); return; }
    if (deadline && isPast(deadline)) { setClosed(true); headRef.current?.focus(); return; }
    busyRef.current = true; setBusy(true);
    /* live, the server names it from the page (an edit sends the name and pitch as typed); the stand-in names it here the same way */
    const guess = named || (edit ? mine!.name : entryName(1));
    const fields = { name: live ? '' : guess, pitch: live ? '' : pitchFrom(peek?.desc || '', 100), repo: withScheme(f.repo), demo: f.demo.trim() ? withScheme(f.demo) : '', video: f.video.trim() ? withScheme(f.video) : '', city: city || '', cityName: cityName || '', deadline: deadline ? new Date(deadline).toISOString() : '' };
    /* the same checks as the editor's way in (lib/submit.ts); the stand-in store saves */
    setFormErr('');
    submit(fields, { now: new Date(), hasEntry: edit, off: o.off }, (d) => store.saveEntry(who.handle, d, null, true, askName ? by.trim() : undefined, again)).catch((x: Error & { field?: string }) => {
      /* the server's refusal, in its own words, on the field it is about */
      busyRef.current = false; setBusy(false);
      const fld = x.field || '';
      if (fld === 'closed') { setClosed(true); setFormErr(x.message); headRef.current?.focus(); return { verdict: null, entry: null, handled: true }; }
      if (fld === 'by') { setByErr(x.message); byRef.current?.focus(); return { verdict: null, entry: null, handled: true }; }
      if (fld === 'room') { toRoom(NOT_SAVED); return { verdict: null, entry: null, handled: true }; }
      if (fld === 'repo' || fld === 'demo' || fld === 'name') {
        /* a name the page gave is not a field on a new entry: its refusal goes on the link to your app */
        const to = fld === 'name' && !edit ? 'demo' : fld;
        setErr((e) => ({ ...e, [to]: x.message })); (formRef.current?.elements.namedItem(to) as HTMLElement | null)?.focus();
      } else setFormErr(x.message);
      return { verdict: null, entry: null, handled: true };
    }).then((res) => {
      if ('handled' in res) return;
      const { verdict, entry } = res;
      busyRef.current = false;
      if (!entry) {
        setBusy(false);
        if (!verdict) return;
        if (verdict.refused.some((r) => r.check === 'closed')) { setClosed(true); headRef.current?.focus(); return; }
        const r = verdict.refused.find((x) => x.check === 'repo') ?? verdict.refused[0];
        if (r) { setErr((e) => ({ ...e, repo: r.say })); (formRef.current?.elements.namedItem('repo') as HTMLElement | null)?.focus(); }
        return;
      }
      emit(); if (!openRef.current) return; onSaved(entry);
    });
  };

  const attrs = (n: FieldName) => ({ className: 'fm-i', id: id + '-' + n, name: n, 'aria-describedby': id + '-e-' + n, 'aria-invalid': err[n] ? true : undefined, ref: n === 'demo' ? demoRef : undefined });
  const onBlurField = (n: FieldName) => { const v = f[n]; if (typeof v === 'string' && (v.trim() || err[n])) check(n, v); };
  const field = (n: FieldName, label: string, input: React.ReactNode, hint?: React.ReactNode) => (
    <div className={FM_F}><label className={FM_L} htmlFor={id + '-' + n}><span>{label}</span>{hint}</label>{input}<ErrBox id={id + '-e-' + n} msg={err[n] || ''} /></div>
  );
  const text = (n: 'name' | 'pitch' | 'repo' | 'demo' | 'video') => ({ value: f[n], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(n, e.target.value), onBlur: () => onBlurField(n) });

  return (
    <>
      {room ? (
        <div data-step="room">
          <h2 className={FM_H} id={id + '-h'} tabIndex={-1}>Get checked in</h2>
          <p className={FM_P} id={id + '-rp'}>{why ? <><b className="font-medium text-ink">{why}</b> </> : null}{checkInStep(roomCity)}</p>
          <div className={FM_FORM}>
          <p className={FM_NOTE}>Show the host this email: <b className="font-medium text-ink">{who.email}</b></p>
          <div className={FM_ACT}><button ref={roomRef} className="fm-b g" type="button" disabled={looking} aria-busy={looking || undefined} onClick={hostChecked}>{looking ? 'Checking…' : 'Check again'}</button></div>
          <p className={FM_NOTE + (hostSaid ? '' : ' sr-only')} role="status">{hostSaid}</p>
          </div>
        </div>
      ) : null}
      <p className="sr-only" role="status">{room ? '' : inNote}</p>
      <div hidden={room}>
      <h2 ref={headRef} className={FM_H} id={room ? undefined : id + '-h'} tabIndex={-1}>{closed ? (edit ? 'Your entry is set' : 'Submissions are closed') : edit ? 'Edit your project' : 'Submit your project'}</h2>
      {inNote ? <p className={FM_NOTE + ' mt-2'}>{inNote}</p> : null}
      {edit && mine!.check ? <CheckBox c={mine!.check} /> : edit && mine!.held ? <p className={FM_NOTE + ' mt-2'} data-check="waiting" role="status">We’re checking your entry. It shows on the list once the check is done, usually within a minute.</p> : null}
      {closed ? <>
        <p className={FM_P} role="status">{(formErr || cityName + ' closed at ' + untilT + '.') + (edit ? ' Your entry stays as it was.' : ' Nothing was saved.')}</p>
        <div className={FM_DONE}><div className={FM_ACT}><button className="fm-b" type="button" data-close>Done</button></div></div>
      </> : <>
      <p className={FM_P}>{otherCity ? 'You have an entry in ' + cityName + ' already, so this edits it. ' : ''}{edit ? <>Change a link and the entry updates from it</> : <>Two links are all we need. We fill in the rest</>}{untilT ? <>, and you can change it until {untilT}</> : null}.</p>
      <form ref={formRef} className={FM_FORM} noValidate onSubmit={onSubmit}>
        {askName ? (
          <div className={FM_F}><label className={FM_L} htmlFor={id + '-by'}><span>Your name</span><small>Shown beside your project</small></label>
            <input ref={byRef} className="fm-i" id={id + '-by'} name="by" type="text" maxLength={60} autoComplete="name" value={by} aria-describedby={id + '-e-by'} aria-invalid={byErr ? true : undefined}
              onChange={(e) => { setBy(e.target.value); if (byErr && e.target.value.trim()) setByErr(''); }} />
            <ErrBox id={id + '-e-by'} msg={byErr} /></div>
        ) : null}
        {field('demo', 'Link to your app', <input {...attrs('demo')} {...text('demo')} onBlur={() => { onBlurField('demo'); peekAt(f.demo); }} onPaste={(e) => { const v = e.clipboardData.getData('text'); window.setTimeout(() => peekAt(v), 0); }} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://your-app.com" enterKeyHint="next" />,
          <small>Any public address, no login</small>)}
        {/* always there, a line tall, so the field under it never moves while the page is read */}
        <p className="fm-peek" role="status" hidden={!!err.demo}>
          {peek?.busy ? <span className="text-ink-3">Reading the page…</span> : !peek ? <span className="text-ink-3">We take its title, description, a screenshot and a scroll video.</span> : <>
            {/* eslint-disable-next-line @next/next/no-img-element -- the page's own icon, from its own site */}
            {peek.icon ? <img src={peek.icon} alt="" width={16} height={16} onError={(e) => { e.currentTarget.hidden = true; }} /> : null}
            {named ? <><span className="text-ink-3">Shows as</span> <span className="text-ink">{named}</span></>
              : <span className="text-ink-3">{edit ? 'No page title, so it keeps its name, ' + mine!.name + '.' : 'No page title, so it shows as a number, like Entry 12.'}</span>}
          </>}
        </p>
        {field('repo', 'GitHub repo', <input {...attrs('repo')} {...text('repo')} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://github.com/you/project" enterKeyHint="done" />,
          <small>Checked: public, made after the start</small>)}
        {edit ? <>
          <dl className="fm-from">
            <dt>Name <small>your page’s title</small></dt><dd>{mine!.name}</dd>
            <dt>Pitch <small>your page’s description</small></dt><dd>{mine!.pitch || <span className="text-ink-3">None yet</span>}</dd>
          </dl>
          <p className={FM_NOTE}>{defaultTitle(mine!.name) ? 'That is your page’s starter title. ' : ''}To change them, change your page, deploy, then save here.</p>
        </> : null}
        <div className={FM_F}>
          <label className="fm-chk"><input type="checkbox" name="rules" aria-describedby={id + '-e-rules'} aria-invalid={err.rules ? true : undefined} checked={f.rules}
            onChange={(e) => { setF((x) => ({ ...x, rules: e.target.checked })); if (err.rules) check('rules', e.target.checked); }} />
          <span>I built this during Builder Day.</span></label>
          <ErrBox id={id + '-e-rules'} msg={err.rules || ''} />
        </div>
        <ErrBox id={id + '-e-form'} msg={formErr} />
        <div className={FM_ACT}><button className="fm-b g" type="submit" disabled={busy} aria-busy={busy || undefined}><Swap on={busy} idle={edit ? 'Save changes' : 'Submit project'} busy={edit ? 'Saving changes…' : 'Submitting project…'} /></button>
        </div>
        {/* delete stands apart from saving, under a rule; once asked, it becomes a framed button with a way back */}
        {edit && live ? (
          <div ref={delRef} className="-mt-2 flex scroll-mb-10 flex-wrap items-center gap-x-4 gap-y-1 pt-4 rule-t" data-del={del || undefined}>
            {del === 'ask' ? <p className={FM_NOTE + ' basis-full pb-2'}>This takes your project off the {cityName || 'city'} ranking. You can submit again until building closes.</p> : null}
            <button className={del ? 'fm-b' : FM_T} type="button" disabled={busy || del === 'busy'} aria-live="polite" aria-busy={del === 'busy' || undefined} onClick={async () => {
              if (del !== 'ask') { setDel('ask'); return; }
              setDel('busy'); const r = await store.deleteEntry();
              if (r.ok) { if (openRef.current) onDeleted(); } else if (r.field === 'room') { setDel(''); toRoom('Not deleted. Get checked in first.'); } else { setDel(''); setFormErr(r.error); }
            }}>{del === 'ask' ? 'Delete my entry' : del === 'busy' ? 'Deleting…' : 'Delete entry'}</button>
            {del === 'ask' ? <button className={FM_T} type="button" onClick={() => { setDel(''); requestAnimationFrame(() => delRef.current?.querySelector('button')?.focus()); }}>Keep it</button> : null}
          </div>
        ) : null}
      </form>
      {edit || !SERVER.live || !MCP_ON ? null : <EditorFold city={cityName || undefined} label="Or submit from your agent" roomNote={false} />}
      </>}
      </div>
    </>
  );
}

/* the checks, as the builder reads them: a host will come by (why, and what to have ready, and a word for the host), the
   host cleared it, or the host removed it and why */
export function CheckBox({ c }: { c: EntryCheck }) {
  const { id } = useSheet();
  const [note, setNote] = useState(c.note), [said, setSaid] = useState(''), [busy, setBusy] = useState(false);
  if (c.standing === 'cleared') return <p className={FM_NOTE + ' mt-2'} data-check="cleared">A host checked your entry. All good.</p>;
  if (c.standing === 'removed') return (
    <div className="fm-held" data-check="removed" role="status">
      <p className="fm-held-lead"><i className="fm-held-dot" aria-hidden="true" />A host removed your entry.</p>
      <dl className="fm-held-rows">
        <div><dt>Why</dt><dd>{c.removedWhy || 'It is off the list.'}</dd></div>
        <div><dt>Think it’s wrong?</dt><dd>Talk to the host in the room.</dd></div>
      </dl>
    </div>
  );
  const save = async () => {
    setBusy(true); setSaid('');
    const r = await store.noteEntry(note);
    setBusy(false); setSaid(r.ok ? (note.trim() ? 'Sent to the hosts.' : 'Note removed.') : r.error);
  };
  /* older answers carry only the sentence: show it whole */
  const have = c.have ?? (c.ready ? [c.ready] : []);
  return (
    <div className="fm-held" data-check="check">
      <p className="fm-held-lead"><i className="fm-held-dot" aria-hidden="true" />A host comes by before your entry goes on the list.</p>
      <dl className="fm-held-rows">
        {c.reasons.length ? <div><dt>Why</dt><dd>{c.reasons.map((r) => <span key={r}>{r}</span>)}</dd></div> : null}
        {c.fix ? <div><dt>To fix it</dt><dd>{c.fix}</dd></div> : null}
        {have.length ? <div><dt>Have open</dt><dd>{have.map((h) => <span key={h}>{h}</span>)}</dd></div> : null}
        <div><dt><label htmlFor={id + '-note'}>Note for the host</label></dt><dd>
          <form className="fm-held-in" onSubmit={(e) => { e.preventDefault(); if (!busy && note.trim() !== c.note) save(); }}>
            <input className="fm-i" id={id + '-note'} maxLength={500} value={note} placeholder="Optional" onChange={(e) => setNote(e.target.value)} />
            <button className={FM_T} type="submit" disabled={busy || note.trim() === c.note} aria-busy={busy || undefined}><Swap on={busy} idle="Send" busy="Sending…" /></button>
          </form>
          <p className={FM_NOTE + (said ? '' : ' sr-only')} role="status">{said}</p>
        </dd></div>
      </dl>
    </div>
  );
}

export function NotListedView() {
  const { id, close } = useSheet(), h = useRef<HTMLHeadingElement>(null), forms = useForms();
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>You can’t submit yet</h2>
      <p className={FM_P}>{notListedAnywhere}</p>
      <div className={FM_DONE}><div className={FM_ACT}>
        {forms ? <button className="fm-b g" type="button" onClick={() => { close(); window.setTimeout(() => forms.account(), token('--dur-panel-exit') + 20); }}>Open your account</button> : null}
        <button className="fm-b" type="button" data-close>Done</button>
      </div></div>
    </>
  );
}

export function GoneView({ cityName }: { cityName: string }) {
  const { id } = useSheet(), h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>Entry deleted</h2>
      <p className={FM_P}>It’s gone from {cityName || 'the city'}’s ranking. You can submit again while building is open.</p>
      <div className={FM_DONE}><div className={FM_ACT}><button className="fm-b" type="button" data-close>Done</button></div></div>
    </>
  );
}

export function DoneView({ edit, entry, cityName, until: untilT, again, share }: { edit: boolean; entry: Entry; cityName: string; until: string; again: () => void; share: (e: Entry) => void }) {
  const { id, close } = useSheet(), h = useRef<HTMLHeadingElement>(null);
  const sub = useSubmission();
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  if (sub && sub.state !== 'replaced') return <StepsView sub={sub} edit={edit} entry={entry} cityName={cityName} until={untilT} again={again} share={share} h={h} id={id} close={close} />;
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>{edit ? 'Saved' : entry.name + ' is in'}</h2>
      <p className={FM_P}>{(edit ? 'Your entry is up to date' : 'It shows in ' + (cityName || 'the city') + '’s ranking now') + (untilT ? '. You can change it until ' + untilT + '.' : '.')}</p>
      {store.isLive() && defaultTitle(entry.name) ? <p className={FM_NOTE}>{entry.name} is your page’s starter title. Give the page a real title, deploy, then Edit and Save.</p> : null}
      <div className={FM_DONE}><div className={FM_ACT}>
        <button className="fm-b g" type="button" data-share onClick={() => share(entry)}>Share</button>
        <button className="fm-b" type="button" data-again onClick={() => { close(); again(); }}>Edit</button>
        <button className="fm-b" type="button" data-close>Done</button>
      </div></div>
    </>
  );
}

/* A submit on the live site: taken at once, then checked step by step, each step shown as it moves. The entry reaches
   the city page only at the last step. */
const STEP_WORDS: Record<StepId, string> = {
  link: 'Your app’s link opens', repo: 'Repository is yours and new',
  capture: 'Screenshot and video of the page', checks: 'Fair-play checks', publish: 'On the city page',
};
const STATE_WORDS = { wait: 'Waiting', run: 'Checking', ok: 'Done', warn: 'Look', fail: 'Stopped', skip: '' } as const;
function StepsView({ sub, edit, entry, cityName, until: untilT, again, share, h, id, close }: { sub: Submission; edit: boolean; entry: Entry; cityName: string; until: string; again: () => void; share: (e: Entry) => void; h: React.RefObject<HTMLHeadingElement | null>; id: string; close: () => void }) {
  const name = sub.name || entry.name, city = cityName || 'the city';
  const pressed = new Date(sub.pressedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const head = sub.state === 'published' ? (edit ? 'Saved' : name + ' is in')
    : sub.state === 'held' ? 'A host will take a look'
    : sub.state === 'refused' ? 'Not entered yet'
    : edit ? 'Checking your changes' : 'Checking your entry';
  const lede = sub.state === 'published' ? (edit ? 'The new version is on ' + city + '’s page' : 'It shows in ' + city + '’s ranking now') + (untilT ? '. You can change it until ' + untilT + '.' : '.')
    : sub.state === 'held' ? (sub.note ? sub.note + ' ' : '') + (edit ? 'Your earlier version stays up meanwhile.' : 'It shows once a host has looked.') + ' You were in at ' + pressed + ', so you are on time.'
    : sub.state === 'refused' ? (sub.error || 'The checks stopped it.') + (edit ? ' Your entry stays as it was.' : '')
    : 'You pressed Submit at ' + pressed + '. That time counts, however long this takes. It shows on ' + city + '’s page once every check is done; you can close this.';
  const rows = (Object.keys(STEP_WORDS) as StepId[]).filter((k) => sub.steps[k] && sub.steps[k].s !== 'skip');
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>{head}</h2>
      <p className={FM_P} role="status" aria-live="polite">{lede}</p>
      {/* a step that turns out not to apply leaves: it fades, the rest close up, the sheet eases to its height */}
      <Moves><Grow step={rows.join(',')}>
      <ol className="fm-steps" aria-label="Checks">
        <AnimatePresence initial={false} mode="popLayout">
        {rows.map((k) => {
          const st = sub.steps[k];
          return (
            <m.li key={k} {...moving(rootTimes(), rows.join(','))} data-s={st.s}>
              <span className="fm-step-dot" aria-hidden="true" />
              <span className="fm-step-w">{STEP_WORDS[k]}{st.say ? <small>{st.say}</small> : null}</span>
              <span className="fm-step-s">{STATE_WORDS[st.s]}</span>
            </m.li>
          );
        })}
        </AnimatePresence>
      </ol>
      </Grow></Moves>
      {store.isLive() && sub.state === 'published' && defaultTitle(name) ? <p className={FM_NOTE}>{name} is your page’s starter title. Give the page a real title, deploy, then Edit and Save.</p> : null}
      <div className={FM_DONE}><div className={FM_ACT}>
        {sub.state === 'published' ? <button className="fm-b g" type="button" data-share onClick={() => share(entry)}>Share</button> : null}
        {sub.state === 'refused'
          ? <button className="fm-b g" type="button" data-again onClick={() => { stepsSeen = sub.id; close(); again(); }}>Fix it</button>
          : <button className="fm-b" type="button" data-again onClick={() => { stepsSeen = sub.id; close(); again(); }}>Edit</button>}
        <button className="fm-b" type="button" data-close>{sub.state === 'checking' ? 'Close' : 'Done'}</button>
      </div></div>
    </>
  );
}
