'use client';
import clsx from 'clsx';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CHECKS, cityLabel, atCity, entryName, nameFrom, pitchFrom, withScheme, type FieldName } from '@/lib/forms';
import { defaultTitle } from '@/lib/event/checks';
import { emit, meNow, store, type Entry, type EntryCheck } from './store';
import { FM_ACT, FM_DONE, FM_F, FM_FORM, FM_H, FM_L, FM_NOTE, FM_P, FM_T, ErrBox, Sheet, token, useSheet } from './sheet';
import { useForms } from './forms-provider';
import { EditorFold } from './editor-fold';
import type { Who } from './sign-in-sheet';
import { SERVER } from '@/lib/hackday-server';
import { submit } from '@/lib/submit';
import { NOT_SAVED, checkInStep, notListedAnywhere } from '@/lib/event/rule';
import { at } from '@/lib/routes';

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
  const [doneEntry, setDoneEntry] = useState<Entry | null>(null), [gone, setGone] = useState(false);
  const [needRoom] = useState(() => { const m = meNow(); return store.isLive() && !!m?.pass && !m.pass.checkedIn; }), roomRef = useRef<HTMLButtonElement>(null);
  /* signed in but on no city's list: they can vote, and the sheet says how to get on a list rather than show a form */
  const [unlisted] = useState(() => store.isLive() && !mine && !meNow()?.pass);
  return (
    <Sheet wide art={{ city: (edit ? mine!.city : o.city) || null }} label={doneEntry ? (edit ? 'Saved' : 'Submitted') : cityName ? 'Entry · ' + cityName : 'Entry'} focusRef={needRoom ? roomRef : edit ? undefined : demoRef} onDone={() => done(saved.current)}>
      {unlisted ? <NotListedView />
        : gone ? <GoneView cityName={cityName} />
        : doneEntry
        ? <DoneView edit={edit} entry={doneEntry} cityName={cityName} until={until(edit, mine, o)} again={again} share={share} />
        : <SubmitForm o={o} who={who} mine={mine} cityName={cityName} demoRef={demoRef} roomRef={roomRef} needRoom={needRoom} onSaved={(e) => { saved.current = e; setDoneEntry(e); }} onDeleted={() => { saved.current = null; setGone(true); }} />}
    </Sheet>
  );
}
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
  /* "Read the page again": the same save, with the name and pitch taken from the page once more */
  const fromPage = useRef(false);
  /* what is asked: the preview link and the repo (and the pledge); an edit also shows the name and pitch the page gave */
  const names: FieldName[] = edit ? ['demo', 'repo', 'name', 'rules'] : ['demo', 'repo', 'rules'];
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
    const again = fromPage.current; fromPage.current = false;
    names.forEach((n) => { if (!(again && n === 'name') && !check(n, f[n]) && !first) first = (formRef.current?.elements.namedItem(n) as HTMLElement | null) || null; });
    if (askName && !by.trim()) { setByErr('Say your name as it should show beside your project.'); if (!first) first = byRef.current; }
    if (first) { (first as HTMLElement).focus(); return; }
    if (deadline && isPast(deadline)) { setClosed(true); headRef.current?.focus(); return; }
    busyRef.current = true; setBusy(true);
    /* live, the server names it from the page (an edit sends the name and pitch as typed); the stand-in names it here the same way */
    const typed = edit && !again, guess = named || (edit ? mine!.name : entryName(1));
    const fields = { name: typed ? f.name.trim() || guess : live ? '' : guess, pitch: typed ? f.pitch.trim() : live ? '' : pitchFrom(peek?.desc || '', 100), repo: withScheme(f.repo), demo: f.demo.trim() ? withScheme(f.demo) : '', video: f.video.trim() ? withScheme(f.video) : '', city: city || '', cityName: cityName || '', deadline: deadline ? new Date(deadline).toISOString() : '' };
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
        /* a name the page gave is not a field on a new entry: its refusal goes on the preview link */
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
      {edit && mine!.check ? <CheckBox c={mine!.check} /> : null}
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
        {field('demo', 'Preview link', <input {...attrs('demo')} {...text('demo')} onBlur={() => { onBlurField('demo'); peekAt(f.demo); }} onPaste={(e) => { const v = e.clipboardData.getData('text'); window.setTimeout(() => peekAt(v), 0); }} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://your-app.vercel.app" enterKeyHint="next" />,
          <small>Opens without a login</small>)}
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
          {field('name', 'Project name', <input {...attrs('name')} {...text('name')} type="text" maxLength={40} autoComplete="off" spellCheck={false} enterKeyHint="next" />, <small>From your page’s title</small>)}
          {field('pitch', 'One-line pitch', <input {...attrs('pitch')} {...text('pitch')} type="text" maxLength={100} autoComplete="off" spellCheck enterKeyHint="next" />,
            <span className={clsx('tabular-nums', f.pitch.length >= 100 ? 'text-ink' : 'text-ink-3')} id={id + '-ct'} aria-hidden="true">{f.pitch.length}/100</span>)}
          {defaultTitle(f.name) ? <p className={FM_NOTE}>That is your page’s starter title. Give the page a real title, deploy, then press Read the page again.</p> : null}
        </> : null}
        <div className={FM_F}>
          <label className="fm-chk"><input type="checkbox" name="rules" aria-describedby={id + '-e-rules'} aria-invalid={err.rules ? true : undefined} checked={f.rules}
            onChange={(e) => { setF((x) => ({ ...x, rules: e.target.checked })); if (err.rules) check('rules', e.target.checked); }} />
          <span>I built this during Builder Day.</span></label>
          <ErrBox id={id + '-e-rules'} msg={err.rules || ''} />
        </div>
        <ErrBox id={id + '-e-form'} msg={formErr} />
        <div className={FM_ACT}><button className="fm-b g" type="submit" disabled={busy} aria-busy={busy || undefined}>{busy ? (edit ? 'Saving changes…' : 'Submitting project…') : (edit ? 'Save changes' : 'Submit project')}</button>
          {edit && live ? <button className={FM_T} type="button" disabled={busy} onClick={() => { fromPage.current = true; formRef.current?.requestSubmit(); }}>Read the page again</button> : null}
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
            {del === 'ask' ? <button className={FM_T} type="button" onClick={() => setDel('')}>Keep it</button> : null}
          </div>
        ) : null}
      </form>
      {edit || !SERVER.live ? null : <EditorFold city={cityName || undefined} label="Or submit from your editor" roomNote={false} />}
      </>}
      </div>
    </>
  );
}

/* the checks, as the builder reads them: a host will come by (why, and what to have ready, and a word for the host), the
   host cleared it, or the host removed it and why */
function CheckBox({ c }: { c: EntryCheck }) {
  const { id } = useSheet();
  const [note, setNote] = useState(c.note), [said, setSaid] = useState(''), [busy, setBusy] = useState(false);
  if (c.standing === 'cleared') return <p className={FM_NOTE + ' mt-2'} data-check="cleared">A host checked your entry. All good.</p>;
  if (c.standing === 'removed') return (
    <div className="fm-check mt-3" data-check="removed" role="status">
      <h3 className="gr-in">A host removed your entry</h3>
      <p className={FM_P}>{c.removedWhy || 'It is off the list.'} If you think this is wrong, talk to the host in the room.</p>
    </div>
  );
  const save = async () => {
    setBusy(true); setSaid('');
    const r = await store.noteEntry(note);
    setBusy(false); setSaid(r.ok ? (note.trim() ? 'Sent to the hosts.' : 'Note removed.') : r.error);
  };
  return (
    <div className="fm-check mt-3" data-check="check">
      <h3 className="gr-in">A host will come by to look at your project with you</h3>
      <p className={FM_P}>Our checks found something a host needs to see in the room. Your entry stays in the list and can get votes meanwhile.</p>
      {c.reasons.length ? <ul className="fm-reasons">{c.reasons.map((r) => <li key={r}>{r}</li>)}</ul> : null}
      <p className={FM_NOTE}>{c.ready}</p>
      <div className={FM_F + ' mt-2'}>
        <label className={FM_L} htmlFor={id + '-note'}><span>Anything the host should know?</span><small>Optional</small></label>
        <textarea className="fm-i" id={id + '-note'} rows={2} maxLength={500} value={note} placeholder="For example: I started from the Supabase Next.js template" onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className={FM_ACT}><button className="fm-b" type="button" disabled={busy || note.trim() === c.note} aria-busy={busy || undefined} onClick={save}>{busy ? 'Sending…' : 'Send to the hosts'}</button></div>
      <p className={FM_NOTE + (said ? '' : ' sr-only')} role="status">{said}</p>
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
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>{edit ? 'Saved' : entry.name + ' is in'}</h2>
      <p className={FM_P}>{(edit ? 'Your entry is up to date' : 'It shows in ' + (cityName || 'the city') + '’s ranking now') + (untilT ? '. You can change it until ' + untilT + '.' : '.')}</p>
      {store.isLive() && defaultTitle(entry.name) ? <p className={FM_NOTE}>{entry.name} is your page’s starter title. Give the page a real title, deploy, then Edit and Read the page again.</p> : null}
      <div className={FM_DONE}><div className={FM_ACT}>
        <button className="fm-b g" type="button" data-share onClick={() => share(entry)}>Share</button>
        <button className="fm-b" type="button" data-again onClick={() => { close(); again(); }}>Edit</button>
        <button className="fm-b" type="button" data-close>Done</button>
      </div></div>
    </>
  );
}
