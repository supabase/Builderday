'use client';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CHECKS, cityLabel, atCity, entryName, nameFrom, pitchFrom, withScheme, notAnApp, type FieldName } from '@/lib/forms';
import { defaultTitle } from '@/lib/event/checks';
import { emit, meNow, store, useMe, useSubmission, type Entry, type EntryCheck, type StepId, type Submission } from './store';
import { FM_ACT, FM_DONE, FM_F, FM_FORM, FM_H, FM_L, FM_NOTE, FM_P, FM_T, ErrBox, Sheet, token, useSheet } from './sheet';
import { useForms } from './forms-provider';
import { EditorFold } from './editor-fold';
import type { Who } from './sign-in-sheet';
import { SERVER, MCP_ON } from '@/lib/hackday-server';
import { submit } from '@/lib/submit';
import { NOT_SAVED, checkInStep, notListedAnywhere, onOtherAccount } from '@/lib/event/rule';
import { at, routes } from '@/lib/routes';
import { productNames } from '@/lib/reactions';
import { Swap } from './swap';
import { AnimatePresence, m } from 'motion/react';
import { Grow, Moves, moving, rootTimes } from '@/components/shared/moves';
import { serverNow } from '@/lib/server-clock';

/* Submit: one entry per person, submitted once (owner, 2026-12-07). A new entry gets two parts under one sentence
   about the rules: from your editor first (the sentence to say), then in the browser (this form). Both run the same
   checks. Once in, the sheet shows the entry as it was taken, with no way to change it: to send a different project,
   the person deletes it (and loses its votes) and submits again while building is open.
   On a site with the backend, a person on a list whom no host has checked in yet sees that step first (rule 7c): it
   looks again by itself and opens the form the moment the host has done it; a refusal for the same reason later
   brings the step back with everything typed kept. */
export type SubmitOpts = { city?: string; cityName?: string; deadline?: Date | string; off?: number };
type Fields = { name: string; pitch: string; repo: string; demo: string; video: string; rules: boolean };
const isPast = (d: Date | string) => serverNow() > new Date(d).getTime();

export function SubmitSheet({ o, who, done, again, share }: { o: SubmitOpts; who: Who; done: (e: Entry | null) => void; again: () => void; share: (e: Entry) => void }) {
  const [mine] = useState(() => store.entryFor(who.handle));
  const edit = !!mine, saved = useRef<Entry | null>(null), demoRef = useRef<HTMLInputElement>(null);
  const cityName = edit ? (mine!.cityName || cityLabel(mine!.city)) : (o.cityName || cityLabel(o.city));
  /* a submit still being checked (or waiting for a host, or just refused) opens on its steps; Edit from there opens the
     form (stepsSeen) */
  /* a removed entry opens on why it was removed, never on its submit's steps (they still say it waits for a host) */
  const [doneEntry, setDoneEntry] = useState<Entry | null>(() => { const sub = meNow()?.submission; return mine && mine.check?.standing !== 'removed' && sub && sub.state !== 'published' && sub.state !== 'replaced' && stepsSeen !== sub.id ? mine : null; });
  const [gone, setGone] = useState(false);
  const [needRoom] = useState(() => { const m = meNow(); return store.isLive() && !!m?.pass && !m.pass.checkedIn; }), roomRef = useRef<HTMLButtonElement>(null);
  /* signed in but on no city's list: they can vote, and the sheet says how to get on a list rather than show a form */
  const [unlisted] = useState(() => store.isLive() && !mine && !meNow()?.pass);
  /* your entry, once in: its own picture (the clip when there is one) on top, as voters see it on the project sheet */
  const face = edit && !doneEntry && !gone && !!(mine!.clip || mine!.picture);
  return (
    <Sheet wide art={{ city: (edit ? mine!.city : o.city) || null }} cover={face ? <EntryCover e={mine!} /> : undefined} label={doneEntry ? 'Submitted' : edit ? 'Your entry' + (cityName ? ' · ' + cityName : '') : cityName ? 'Entry · ' + cityName : 'Entry'} focusRef={needRoom ? roomRef : edit ? undefined : demoRef} onDone={() => done(saved.current)}>
      {/* the form giving way to its result: the sheet eases to its new height instead of jumping */}
      <Grow step={unlisted ? 'unlisted' : gone ? 'gone' : doneEntry ? 'done' : 'form'}>
      {unlisted ? <NotListedView />
        : gone ? <GoneView cityName={cityName} />
        : doneEntry
        ? <DoneView entry={doneEntry} cityName={cityName} off={o.off} again={again} share={share} />
        : <SubmitForm o={o} who={who} mine={mine} cityName={cityName} demoRef={demoRef} roomRef={roomRef} needRoom={needRoom} onShare={() => share(mine!)} onSaved={(e) => { saved.current = e; setDoneEntry(e); }} onDeleted={() => { saved.current = null; setGone(true); }} />}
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
export function SubmitForm({ o, who, mine, cityName, demoRef, roomRef, needRoom, onSaved, onDeleted, onShare, look }: { o: SubmitOpts; who: Who; mine: Entry | null; cityName: string; demoRef: React.RefObject<HTMLInputElement | null>; roomRef: React.RefObject<HTMLButtonElement | null>; needRoom: boolean; onSaved: (e: Entry) => void; onDeleted: () => void; onShare?: () => void; look?: SubmitLook }) {
  const { id, busy: busyRef, open: openRef, focus } = useSheet(), edit = !!mine;
  const city = edit ? mine!.city : o.city, deadline = deadlineOf(edit, mine, o), untilT = until(edit, mine, o);
  const otherCity = edit && o.city && mine!.city !== o.city;
  const [f, setF] = useState<Fields>(() => edit ? { name: mine!.name || '', pitch: mine!.pitch || '', repo: mine!.repo || '', demo: mine!.demo || '', video: mine!.video || '', rules: true, ...look?.f } : { name: '', pitch: '', repo: '', demo: '', video: '', rules: false, ...look?.f });
  const [err, setErr] = useState<Partial<Record<FieldName, string>>>(look?.err ?? {});
  const [busy, setBusy] = useState(!!look?.busy), [closed, setClosed] = useState(!!look?.closed);
  /* live: the public name is asked for once, when Luma gave none; never taken from the email */
  const live = look?.live ?? store.isLive(), askName = live && !who.handle;
  const [by, setBy] = useState(''), [byErr, setByErr] = useState(''), [formErr, setFormErr] = useState(look?.formErr ?? '');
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
    if (!url || CHECKS.demo(url)) { asked.current = ''; if (peek) setPeek(null);
      /* a repo, a video or a doc pasted as the app: say so now, not only on blur */
      const why = url ? notAnApp(url) : ''; if (why) setErr((e) => ({ ...e, demo: why })); return; }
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
    submit(fields, { now: new Date(serverNow()), hasEntry: edit, off: o.off }, (d) => store.saveEntry(who.handle, d, null, true, askName ? by.trim() : undefined, again)).catch((x: Error & { field?: string }) => {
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
  const status = !edit ? null : mine!.check ? <CheckBox c={mine!.check} /> : mine!.held ? <p className={FM_NOTE + ' mt-3'} data-check="waiting" role="status">We’re checking your entry. It shows on the list once the check is done, usually within a minute.</p> : null;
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
      <h2 ref={headRef} className={FM_H + (edit && !closed ? ' fm-mine-h' : '')} id={room ? undefined : id + '-h'} tabIndex={-1}>{closed ? (edit ? 'Your entry is set' : 'Submissions are closed') : edit ? <>{/* eslint-disable-next-line @next/next/no-img-element -- the page's own icon, from our bucket */}
        {mine!.favicon ? <img className="fm-mine-fav" src={mine!.favicon} alt="" width={20} height={20} /> : null}{mine!.name}</> : 'Submit your project'}</h2>
      {inNote ? <p className={FM_NOTE + ' mt-2'}>{inNote}</p> : null}
      {/* where the entry stands with the checks; on your entry it comes after the byline, in EntryFace */}
      {edit && closed ? status : null}
      {closed ? <>
        <p className={FM_P} role="status">{(formErr || cityName + ' closed at ' + untilT + '.') + (edit ? ' Your entry stays as it was.' : ' Nothing was saved.')}</p>
        <div className={FM_DONE}><div className={FM_ACT}><button className="fm-b" type="button" data-close>Done</button></div></div>
      </> : <>
      {edit ? <>
        <EntryFace e={mine!} cityName={cityName} status={status} at={otherCity || !mine!.createdAt ? '' : atCity(mine!.createdAt, o.off).split(' (')[0]} />
        <ErrBox id={id + '-e-form'} msg={formErr} />
        <div className={FM_DONE}><div className={FM_ACT}>
          {onShare && !mine!.held ? <button className="fm-b g" type="button" data-share onClick={onShare}>Share</button> : null}
          <button className="fm-b" type="button" data-close>Done</button>
        </div></div>
        {/* a removed entry stays removed: breaking the rules can't be undone by sending another project */}
        {live && mine!.check?.standing !== 'removed' ? <DeleteEntry name={mine!.name} cityName={cityName} onDeleted={() => { if (openRef.current) onDeleted(); }} onRoom={() => toRoom('Not deleted. Get checked in first.')} /> : null}
      </> : <>
      <p className={FM_P}>Submit a functional app, deployed. Paste where it runs and its GitHub repo. We fill in the rest.</p>
      <p className={FM_NOTE + ' mt-3'}><b className="font-medium text-ink">Submit when your page explains your project.</b> Your entry can’t be edited: we take your preview then, and it doesn’t change. You can keep building until minute 90.</p>
      <form ref={formRef} className={FM_FORM} noValidate onSubmit={onSubmit}>
        {askName ? (
          <div className={FM_F}><label className={FM_L} htmlFor={id + '-by'}><span>Your name</span><small>Shown beside your project</small></label>
            <input ref={byRef} className="fm-i" id={id + '-by'} name="by" type="text" maxLength={60} autoComplete="name" value={by} aria-describedby={id + '-e-by'} aria-invalid={byErr ? true : undefined}
              onChange={(e) => { setBy(e.target.value); if (byErr && e.target.value.trim()) setByErr(''); }} />
            <ErrBox id={id + '-e-by'} msg={byErr} /></div>
        ) : null}
        {field('demo', 'Your deployed app', <input {...attrs('demo')} {...text('demo')} onBlur={() => { onBlurField('demo'); peekAt(f.demo); }} onPaste={(e) => { const v = e.clipboardData.getData('text'); window.setTimeout(() => peekAt(v), 0); }} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://my-app.vercel.app" enterKeyHint="next" />,
          <small>Working, live, public</small>)}
        {/* always there, a line tall, so the field under it never moves while the page is read */}
        <p className="fm-peek" role="status" hidden={!!err.demo}>
          {peek?.busy ? <span className="text-ink-3">Reading the page…</span> : !peek ? <span className="text-ink-3">We take its title, description, a screenshot and a scroll video.</span> : <>
            {/* eslint-disable-next-line @next/next/no-img-element -- the page's own icon, from its own site */}
            {peek.icon ? <img src={peek.icon} alt="" width={16} height={16} onError={(e) => { e.currentTarget.hidden = true; }} /> : null}
            {named ? <><span className="text-ink-3">Shows as</span> <span className="text-ink">{named}</span></>
              : <span className="text-ink-3">No page title, so it shows as a number, like Entry 12.</span>}
          </>}
        </p>
        {field('repo', 'GitHub repo', <input {...attrs('repo')} {...text('repo')} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://github.com/you/project" enterKeyHint="done" />,
          <small>Checked: public, made after the start</small>)}
        <div className={FM_F}>
          <label className="fm-chk"><input type="checkbox" name="rules" aria-describedby={id + '-e-rules'} aria-invalid={err.rules ? true : undefined} checked={f.rules}
            onChange={(e) => { setF((x) => ({ ...x, rules: e.target.checked })); if (err.rules) check('rules', e.target.checked); }} />
          <span>I built this during Builder Day.</span></label>
          <ErrBox id={id + '-e-rules'} msg={err.rules || ''} />
        </div>
        <ErrBox id={id + '-e-form'} msg={formErr} />
        <div className={FM_ACT}><button className="fm-b g" type="submit" disabled={busy} aria-busy={busy || undefined}><Swap on={busy} idle="Submit project" busy="Submitting project…" /></button>
        </div>
      </form>
      {!SERVER.live || !MCP_ON ? null : <EditorFold city={cityName || undefined} label="Or submit from your agent" roomNote={false} />}
      </>}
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
  const { id, close } = useSheet(), h = useRef<HTMLHeadingElement>(null), forms = useForms(), there = useMe()?.elsewhere;
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>You can’t submit yet</h2>
      <p className={FM_P}>{there ? onOtherAccount(there.cityName, there.account, !there.canMove) : notListedAnywhere}</p>
      <div className={FM_DONE}><div className={FM_ACT}>
        {forms ? <button className="fm-b g" type="button" onClick={() => { close(); window.setTimeout(() => forms.account(), token('--dur-panel-exit') + 20); }}>Open your account</button> : null}
        <button className="fm-b" type="button" data-close>Done</button>
      </div></div>
    </>
  );
}

/* Your entry as voters see it, in the project sheet's order: who, where and when; the pitch; what the page read gave
   (the links, the Supabase products). The picture is the sheet's cover. */
function EntryFace({ e, cityName, at: t, status }: { e: Entry; cityName: string; at: string; status?: React.ReactNode }) {
  const products = productNames(e.products);
  return (
    <div className="fm-mine">
      <p className="fm-mine-by">{e.handle ? 'by @' + e.handle + ' · ' : ''}{cityName}{t ? <> · in at <span className="tabular-nums">{t}</span></> : null}</p>
      {status}
      {e.pitch ? <p className={FM_P + ' fm-mine-p'}>{e.pitch}</p> : null}
      <div className="fm-mine-links">
        {e.demo ? <a className="fm-mine-a" href={withScheme(e.demo)} target="_blank" rel="noopener">Open the demo<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a> : null}
        {e.repo ? <a className="fm-mine-a" href={withScheme(e.repo)} target="_blank" rel="noopener">See the code<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a> : null}
        {e.slug && !e.held ? <a className="fm-mine-a" href={routes.project(e.city, e.slug)}>On the {cityName || 'city'} page</a> : null}
      </div>
      {products.length ? <p className="fm-mine-built">Built with {products.join(', ')}</p> : null}
    </div>
  );
}
/* the cover: the scroll clip over its still, played while a mouse is over it (a tap plays and stops); the still alone
   when there is no clip */
export function EntryCover({ e }: { e: Entry }) {
  const ref = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element -- the entry's screenshot, from our bucket
  if (!e.clip) return e.picture ? <span className="oa-pass-pic is-fill"><img className="oa-pass-img" src={e.picture} alt="" /></span> : null;
  const play = () => { const v = ref.current; if (v) v.play().then(() => setOn(true), () => setOn(false)); };
  const stop = () => { const v = ref.current; if (v) { v.pause(); v.currentTime = 0; } setOn(false); };
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <button type="button" className="oa-clip is-fill" aria-pressed={on} data-on={on ? '' : undefined} aria-label={'Play the scroll-through of ' + e.name}
      onPointerEnter={(x) => { if (x.pointerType === 'mouse' && !calm()) play(); }}
      onPointerLeave={(x) => { if (x.pointerType === 'mouse') stop(); }}
      onClick={(x) => { if (x.detail && !calm() && on && matchMedia('(hover: hover)').matches) return; if (on) stop(); else play(); }}>
      <video ref={ref} src={e.picture ? e.clip : e.clip + '#t=0.1'} poster={e.picture || undefined} muted loop playsInline preload="metadata" tabIndex={-1} aria-hidden="true" />
      <span className="oa-clip-tag" aria-hidden="true"><span className="oa-clip-g">{on ? '■' : '▶'}</span><span className="oa-clip-hover">Hover to play</span><span className="oa-clip-tap">{on ? 'Stop' : 'Play'}</span></span>
    </button>
  );
}

/* Delete your entry: apart at the sheet's foot under a rule, one line on why you would; once asked, a framed button with
   a way back. The same on the Your entry sheet and on your own project's sheet over the ranking. */
export function DeleteEntry({ name, cityName, onDeleted, onRoom }: { name: string; cityName: string; onDeleted: () => void; onRoom?: () => void }) {
  const [del, setDel] = useState<'' | 'ask' | 'busy'>(''), [err, setErr] = useState(''), ref = useRef<HTMLDivElement>(null), errId = useId(), noteId = useId();
  /* the ask takes the same spot as the first press: presses in the first moments after it are a double tap, not a yes */
  const askedAt = useRef(0);
  /* once asked, the whole confirmation (what it does, and the way back) comes into view, clear of the sheet's fade */
  useEffect(() => { if (del === 'ask') ref.current?.scrollIntoView({ block: 'nearest' }); }, [del]);
  return (
    <div ref={ref} className="fm-mine-del flex scroll-mb-10 flex-wrap items-center gap-x-4 gap-y-1 rule-t" data-del={del || undefined}>
      <p id={noteId} className={FM_NOTE + ' basis-full pb-2'} aria-live="polite">{del === 'ask' ? <>This takes {name} off the {cityName || 'city'} ranking, and its votes go with it. You can submit a different project until building closes.</> : 'Submitting a different project instead? Delete this entry first. Its votes go with it.'}</p>
      {/* busy, the key stays focusable (aria-disabled) so focus does not fall to the page */}
      <button className={del ? 'fm-b' : FM_T} type="button" aria-disabled={del === 'busy' || undefined} aria-busy={del === 'busy' || undefined} aria-describedby={[noteId, err ? errId : ''].filter(Boolean).join(' ')} onClick={async () => {
        if (del === 'busy') return;
        if (del !== 'ask') { setErr(''); askedAt.current = Date.now(); setDel('ask'); return; }
        if (Date.now() - askedAt.current < 400) return;
        setDel('busy'); const r = await store.deleteEntry();
        if (r.ok) { emit(); onDeleted(); } else if (r.field === 'room' && onRoom) { setDel(''); onRoom(); } else { setDel(''); setErr(r.error); }
      }}>{del === 'ask' ? 'Delete my entry' : del === 'busy' ? 'Deleting…' : 'Delete entry'}</button>
      {del === 'ask' ? <button className={FM_T} type="button" onClick={() => { setDel(''); requestAnimationFrame(() => ref.current?.querySelector('button')?.focus()); }}>Keep it</button> : null}
      <div className="basis-full"><ErrBox id={errId} msg={err} /></div>
    </div>
  );
}

export function GoneView({ cityName }: { cityName: string }) {
  const { id } = useSheet(), h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>Entry deleted</h2>
      <p className={FM_P}>It’s gone from {cityName || 'the city'}’s ranking, and its votes are gone too. You can submit a different project while building is open.</p>
      <div className={FM_DONE}><div className={FM_ACT}><button className="fm-b" type="button" data-close>Done</button></div></div>
    </>
  );
}

export function DoneView({ entry, cityName, off, again, share }: { entry: Entry; cityName: string; off?: number; again: () => void; share: (e: Entry) => void }) {
  const { id, close } = useSheet(), h = useRef<HTMLHeadingElement>(null);
  const sub = useSubmission();
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  if (sub && sub.state !== 'replaced') return <StepsView sub={sub} entry={entry} cityName={cityName} off={off} again={again} share={share} h={h} id={id} close={close} />;
  return (
    <>
      <h2 ref={h} className={FM_H} id={id + '-h'} tabIndex={-1}>{entry.name + ' is in'}</h2>
      <p className={FM_P}>It shows in {cityName || 'the city'}’s ranking now.</p>
      {store.isLive() && defaultTitle(entry.name) ? <p className={FM_NOTE}>{entry.name} is your page’s starter title, and voters see it. To use a real title, set it on your page and deploy, then delete this entry and submit again.</p> : null}
      <div className={FM_DONE}><div className={FM_ACT}>
        <button className="fm-b g" type="button" data-share onClick={() => share(entry)}>Share</button>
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
function StepsView({ sub, entry, cityName, off, again, share, h, id, close }: { sub: Submission; entry: Entry; cityName: string; off?: number; again: () => void; share: (e: Entry) => void; h: React.RefObject<HTMLHeadingElement | null>; id: string; close: () => void }) {
  const name = sub.name || entry.name, city = cityName || 'the city';
  /* the city's own time, as everywhere on its page (UTC when the city is not known) */
  const pressed = atCity(sub.pressedAt, off).split(' (')[0];
  const head = sub.state === 'published' ? name + ' is in'
    : sub.state === 'held' ? 'A host will take a look'
    : sub.state === 'refused' ? 'Not entered yet'
    : 'Checking your entry';
  const lede = sub.state === 'published' ? 'It shows in ' + city + '’s ranking now.'
    : sub.state === 'held' ? (sub.note ? sub.note + ' ' : '') + 'It shows once a host has looked. You were in at ' + pressed + ', so you are on time.'
    : sub.state === 'refused' ? (sub.error || 'The checks stopped it.')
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
      {store.isLive() && sub.state === 'published' && defaultTitle(name) ? <p className={FM_NOTE}>{name} is your page’s starter title, and voters see it. To use a real title, set it on your page and deploy, then delete this entry and submit again.</p> : null}
      <div className={FM_DONE}><div className={FM_ACT}>
        {sub.state === 'published' ? <button className="fm-b g" type="button" data-share onClick={() => share(entry)}>Share</button> : null}
        {sub.state === 'refused'
          ? <button className="fm-b g" type="button" data-again onClick={() => { stepsSeen = sub.id; close(); again(); }}>Fix it</button>
          : null}
        <button className="fm-b" type="button" data-close>{sub.state === 'checking' ? 'Close' : 'Done'}</button>
      </div></div>
    </>
  );
}
