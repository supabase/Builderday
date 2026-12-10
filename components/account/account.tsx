'use client';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { emailOK } from '@/lib/forms';
import { CODE } from '@/lib/places';
import { CITIES, DAY_SHORT, EVENT } from '@/lib/day-data';
import { LUMA_LIVE, lumaHref } from '@/lib/luma';
import { MCP_ON, checkIt } from '@/lib/hackday-server';
import { Say } from '@/components/day/get-ready';
import { EditorFold } from '@/components/forms/editor-fold';
import { claimLive, meKnown, meLoaded, meNow, store, useFormsState, type Me, useMe } from '@/components/forms/store';
import { useForms } from '@/components/forms/forms-provider';
import { token, ErrBox, FM_ACT, FM_F, FM_FORM, FM_H, FM_L, FM_NOTE, FM_P, FM_T, Sheet, useSheet, useSheetId } from '@/components/forms/sheet';
import '@/components/forms/forms.css';
import type { ArtSubject } from '@/components/forms/art-config';
import './account.css';
import { at, away } from '@/lib/routes';
import { Swap } from '@/components/forms/swap';
import { serverNow } from '@/lib/server-clock';

/* The account: a cell in the header of every page, and the sheet it opens.
   - The cell. Signed out it says "Sign in". Signed in with a place it shows the place's city code; with no place,
     "Account". Its width is kept for the longest of these, so the header never moves when /api/me answers. The first
     answer swaps the label at once (the page is still arriving); a sign-in or sign-out after that fades the new label
     in over the hover duration.
   - The sheet: the city, the date and the local start; the editor line with
     its picker and Copy, and whether the editor has called yet; "Registered on Luma with a different email?" (add it
     by a code) when there is no place; the desk for a host or a scout; Sign out. Signing in is a supabase.com account.
   Everything is drawn from /api/me after the page loads, so the first paint is the signed-out page. On a site
   without the backend the cell still signs in through the stand-in, and the sheet says there is no list here. */

/* the day, in words: "Thursday 10 December" */
const DAY = new Date(Date.UTC(EVENT.year, EVENT.month - 1, EVENT.day)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/* the start in the city's own clock, from the place's planned start and the city's offset */
function localStart(p: NonNullable<Me['pass']>): string {
  const t = Date.parse(p.start || '');
  if (isNaN(t)) return '';
  const d = new Date(t + (p.offset || 0) * 60000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
/* where the person's city is on its clock: before (the planned start), building (closes at), or closed */
function cityNow(p: NonNullable<Me['pass']>): { state: 'before' | 'build' | 'closed'; at: string } {
  const s = Date.parse(p.buildStart || ''), e = Date.parse(p.buildEnd || ''), now = serverNow();
  const hm = (t: number) => { const d = new Date(t + (p.offset || 0) * 60000); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  if (isNaN(s) || s > now) return { state: 'before', at: localStart(p) };
  if (!isNaN(e) && e <= now) return { state: 'closed', at: hm(e) };
  return { state: 'build', at: isNaN(e) ? '' : hm(e) };
}
function clockOf(iso: string | null | undefined): string {
  const t = Date.parse(iso || '');
  if (isNaN(t)) return '';
  return new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export type CellState = 'out' | 'place' | 'none';
export const cellState = (signedIn: boolean, me: Me | null): CellState => (!signedIn ? 'out' : me && me.pass ? 'place' : 'none');

/* the header cell. `look` lets the lab show a state without a session. */
export function AccountCell({ here, look, onOpen }: { here?: string; look?: { state: CellState; city?: string }; onOpen?: () => void }) {
  const s = useFormsState(), forms = useForms(), me = useMe(), btn = useRef<HTMLButtonElement>(null);
  const state = look ? look.state : cellState(s.signedIn, me);
  const city = look ? look.city : me?.pass?.city;
  /* once the person is known, a later change fades the new label in. data-ready is set once, outside React, and the
     label showing then is marked seen, so only a label that arrives after it plays. */
  const loaded = meLoaded();
  useEffect(() => {
    if (look || !loaded || btn.current?.dataset.ready != null) return;
    /* two frames after the answer is drawn: the label it brought is on screen, and only a later one fades */
    let r = window.requestAnimationFrame(() => { r = window.requestAnimationFrame(() => {
      const b = btn.current; if (!b) return;
      b.querySelector<HTMLElement>('.ac-l')?.setAttribute('data-seen', '');
      b.dataset.ready = '';
    }); });
    return () => window.cancelAnimationFrame(r);
  }, [look, loaded, state]);
  /* a page without the forms (an old lab) has nothing to sign in to */
  if (!forms && !look && !onOpen) return null;
  const code = city ? CODE[city] || city.slice(0, 3).toUpperCase() : '';
  const label = state === 'out' ? 'Sign in' : state === 'place' ? code : 'Account';
  const aria = state === 'out' ? 'Sign in' : state === 'place' ? code + ', your account, on the list for ' + (me?.pass?.cityName || look?.city || code) : 'Your account';
  const open = () => {
    if (onOpen) { onOpen(); return; }
    if (forms) openAccount(forms, here);
  };
  return (
    <button ref={btn} className="ac-cell" type="button" data-me-dep="" data-state={state} aria-label={aria} aria-haspopup="dialog" onClick={open}>
      <span key={state} className="ac-l"><Person on={state !== 'out'} /><span className={state === 'place' ? undefined : 'ac-w'}>{label}</span></span>
    </button>
  );
}

/* the account's one way in, for the cell and for the preview's own presses: until /api/me has answered, wait for it,
   then sign in or open the account, whichever the person needs */
export function openAccount(forms: NonNullable<ReturnType<typeof useForms>>, here?: string) {
  meKnown().then(() => {
    if (store.session()) forms.account(here);
    else forms.signIn({ title: 'Sign in to ' + EVENT.short }).then((who) => { if (who) forms.account(here); });
  });
}

/* on a phone the cell is a 44px press with a figure, as the sound and screen keys are: an outline signed out, filled
   when signed in; a place still shows its city code */
export const Person = ({ on }: { on: boolean }) => (
  <svg className="ac-i" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="7" r="3.25" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" /><path d="M3.75 17c.6-3.3 3.1-5.25 6.25-5.25s5.65 1.95 6.25 5.25" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" /></svg>
);

/* the sheet's picture: a place prints its city's code with the globe on the city, and the stub carries the city, the
   day and the start; signed in with no place, or signed out, it prints YOU */
export function accountArt(me: Me | null): ArtSubject {
  const p = me?.pass;
  if (!p) return { word: 'You', lines: [EVENT.short, DAY_SHORT] };
  const start = localStart(p);
  return { word: CODE[p.city] || p.city.slice(0, 3), city: p.city, lines: [p.cityName, DAY_SHORT].concat(start ? [start + ' local'] : []) };
}

/* the account sheet, opened by the cell */
export function AccountSheet({ here, done }: { here?: string; done: () => void }) {
  /* Sign out closes the sheet first and signs out once it is gone, so the sheet leaves with what it showed */
  const forms = useForms(), outRef = useRef(false), st = useFormsState(), me = meNow();
  return (
    <Sheet label="Your account" wide art={accountArt(st.signedIn ? me : null)} onDone={() => { if (outRef.current) forms?.signOut(); done(); }}>
      <AccountLive here={here} outRef={outRef} />
    </Sheet>
  );
}
function AccountLive({ here, outRef }: { here?: string; outRef: RefObject<boolean> }) {
  const s = useFormsState(), me = meNow(), { close } = useSheet();
  const [moved, setMoved] = useState<Moved | null>(null);
  const forms = useForms();
  /* signed out (a sign-out elsewhere, or a session that ended): the sheet closes, gives focus back to what opened it,
     and then sign-in opens in its place, so sign-in hands focus back to the header cell too */
  if (!s.signedIn) return <AccountBody me={null} here={here} onSignOut={() => close()} onSignIn={forms ? () => { close(); window.setTimeout(() => { openAccount(forms, here); }, token('--dur-panel-exit') + 20); } : undefined} />;
  return <AccountBody me={me} email={s.email} here={here} moved={moved} onClaimed={setMoved} onSignOut={() => { outRef.current = true; close(); }} />;
}

/* a scout's part of the account (2026-12-07: scouts have no desk, so everything they need is here): where they scout,
   their votes and what one is worth, and from when; they vote on the city page */
function ScoutFacts({ me, here, titled }: { me: Me; here?: string; titled?: boolean }) {
  const keys = Object.keys(me.scouting || {});
  if (!keys.length) return me.scoutsIn?.length ? <ScoutWeight me={me} places={me.scoutsIn} here={here} titled={titled} /> : null;
  const whole = keys.indexOf('*') >= 0, places = keys.filter((k) => k !== '*');
  const j = me.scouting[here || ''] || me.scouting[me.pass?.city || ''] || me.scouting['*'] || me.scouting[places[0]];
  const name = (id: string) => CITIES.find((c) => c.id === id)?.name || id;
  const where = whole ? 'Every city' : places.map(name).join(', ');
  const go = here && (whole || places.indexOf(here) >= 0) ? null : whole ? null : places[0];
  return (
    <section className="ac-scout" aria-label="Scouting">
      {titled ? null : <h3 className="ac-scout-h">You’re a scout</h3>}
      <dl className="ac-facts">
        <div><dt>Where</dt><dd>{where}</dd></div>
        <div><dt>Your votes</dt><dd><span className="oa-tab">{Math.max(0, j.budget - j.used)}</span> of <span className="oa-tab">{j.budget}</span> left{whole ? ', across every city' : ''}</dd></div>
        <div><dt>Each counts</dt><dd>As <span className="oa-tab">{EVENT.scoutWeight}</span> votes</dd></div>
        <div><dt>From</dt><dd>Minute <span className="oa-tab">{EVENT.scoutAt ?? 0}</span> of building, to the close</dd></div>
      </dl>
      <p className={FM_NOTE}>Vote on the city page. From minute {EVENT.scoutAt ?? 0} its Vote keys become yours to step up and down, and you can put several on one project. Before that you vote like anyone.</p>
      {me.open && go ? <p className={FM_P}><a className="underline-link inline-flex min-h-11 items-center" href={at('/city/' + go)}>Go to {name(go)}’s page</a></p> : null}
    </section>
  );
}

/* a scout where votes and scouts decide together (Builder Day): the same Vote key and the same votes as anyone, each
   counting more. Only they see this; nothing on the public pages marks a scout */
function ScoutWeight({ me, places, here, titled }: { me: Me; places: string[]; here?: string; titled?: boolean }) {
  const whole = places.indexOf('*') >= 0, name = (id: string) => CITIES.find((c) => c.id === id)?.name || id;
  const go = here && (whole || places.indexOf(here) >= 0) ? null : whole ? null : places[0];
  return (
    <section className="ac-scout" aria-label="Scouting">
      {titled ? null : <h3 className="ac-scout-h">You’re a scout</h3>}
      <dl className="ac-facts">
        <div><dt>Where</dt><dd>{whole ? 'Every city' : places.map(name).join(', ')}</dd></div>
        <div><dt>Each vote counts</dt><dd>As <span className="oa-tab">{EVENT.scoutWeight}</span> votes</dd></div>
      </dl>
      <p className={FM_NOTE}>Vote on the city page with the Vote key, like everyone. Only you can see that you’re a scout.</p>
      {me.open && go ? <p className={FM_P}><a className="underline-link inline-flex min-h-11 items-center" href={at('/city/' + go)}>Go to {name(go)}’s page</a></p> : null}
    </section>
  );
}

/* a place just moved here by a claim: said once, under the heading of the place */
export type Moved = { cityName: string; replaced?: string | null };

/* the body, from a person: the lab draws it with a made-up one */
export function AccountBody({ me, email, here, onSignOut, onSignIn, claimLook, moved, onClaimed }: { me: Me | null; email?: string | null; here?: string; onSignOut: () => void; onSignIn?: () => void; claimLook?: 'closed' | 'email' | 'code' | 'done'; moved?: Moved | null; onClaimed?: (m: Moved) => void }) {
  const id = useId().replace(/[^a-z0-9]/gi, ''), sid = useSheetId(), hid = sid ? sid + '-h' : id + '-h';
  /* the claim swaps the body for the place's: focus goes to its heading, which the status line follows */
  const head = useRef<HTMLHeadingElement>(null), was = useRef(moved), city = me?.pass?.city;
  useEffect(() => { if (moved && moved !== was.current && city) head.current?.focus(); was.current = moved; }, [moved, city]);
  const who = me?.email || email || '';
  const p = me?.pass || null, desk = !!me?.roles?.length;
  const Out = <div className="ac-foot"><p className={FM_NOTE}>Signed in as <b className="font-medium text-ink">{who}</b></p>{desk ? <a className={FM_T} href={at('/desk')}>Open the desk</a> : null}<button className={FM_T} type="button" onClick={onSignOut}>Sign out</button></div>;
  if (!me && !who) return <><h2 id={hid} className={FM_H} tabIndex={-1}>Signed out</h2><p className={FM_P}>Sign in with your Supabase account.</p>{onSignIn ? <div className={FM_FORM}><button className="fm-b g w-full" type="button" onClick={onSignIn}>Sign in</button></div> : null}</>;

  /* no place: before the day, how to submit; on the day, two parts (submit, vote). The agent line waits for a place. */
  const lumaAt = <>We look for your Luma registration under <b className="font-medium text-ink">{who}</b>.</>;
  /* the place under this address sits on their other account: say which, and let it move here */
  const there = me?.elsewhere || null;
  if (!p && there) return (
    <>
      <h2 id={hid} className={FM_H} tabIndex={-1}>Your place is on another account</h2>
      <Elsewhere there={there} onClaimed={onClaimed} />
      {me ? <ScoutFacts me={me} here={here} /> : null}
      {Out}
    </>
  );
  const claim = (ask?: string) => (store.isLive() || claimLook ? <Claim look={claimLook} onClaimed={onClaimed} ask={ask} /> : <p className={FM_NOTE + ' mt-6'}>This site has no lists yet.</p>);
  if (!p && me?.open) return (
    <>
      <h2 id={hid} className={FM_H} tabIndex={-1}>It’s Builder Day</h2>
      <section className="ac-part" aria-labelledby={hid + '-s'}>
        <h3 id={hid + '-s'} className="ac-part-h">Want to submit a project?</h3>
        <p className={FM_P}>Only people at a Builder Day event can submit. {lumaAt}</p>
        {claim('Registered with another email?')}
        <p className="flex min-h-11 items-center font-sans text-sm/[1.2] text-ink">Not registered? Ask a host at the door.</p>
      </section>
      <section className="ac-part" aria-labelledby={hid + '-v'}>
        <h3 id={hid + '-v'} className="ac-part-h">Want to vote?</h3>
        <p className={FM_P}>You can vote, in the room or from anywhere. Open a city’s page and press Vote on the projects you like. You have {EVENT.voteBudget ?? 'unlimited'} votes in each city, one per project.</p>
      </section>
      {me ? <ScoutFacts me={me} here={here} /> : null}
      {Out}
    </>
  );
  if (!p) return (
    <>
      <h2 id={hid} className={FM_H} tabIndex={-1}>Want to submit a project?</h2>
      <p className={FM_P}>Only people at a Builder Day event can submit. {lumaAt}</p>
      {claim('Registered with another email?')}
      {/* the link may be the home's city list, under this sheet: data-close shuts the sheet first */}
      {LUMA_LIVE ? <p className="mt-2 flex flex-wrap items-center gap-x-1.5 font-sans text-sm/[1.2] text-ink"><span>Not registered yet?</span><a className={FM_T} href={lumaHref()} {...away(lumaHref())} data-close>Register on Luma</a></p> : null}
      {me ? <ScoutFacts me={me} here={here} /> : null}
      {Out}
    </>
  );

  const start = localStart(p), other = here && here !== p.city, cn = cityNow(p);
  return (
    <>
      <h2 ref={head} id={hid} className={FM_H} tabIndex={-1} aria-describedby={moved ? id + '-mv' : undefined}>You’re in {p.cityName}</h2>
      {moved ? <p id={id + '-mv'} className={FM_P + ' mt-2'} role="status">Your {moved.cityName} place is on this account now.{moved.replaced ? <> It replaces {moved.replaced}.</> : null}</p> : null}
      {/* the day in three rows to scan, not one sentence to read */}
      <dl className="ac-facts">
        {cn.state === 'before' ? <>
          <div><dt>Day</dt><dd>{DAY}</dd></div>
          {start ? <div><dt>Building starts</dt><dd><span className="oa-tab">{start}</span> local time</dd></div> : null}
        </> : cn.state === 'build'
          ? <div><dt>Building</dt><dd>Now{cn.at ? <>, closes at <span className="oa-tab">{cn.at}</span></> : null}</dd></div>
          : <div><dt>Building</dt><dd>Closed at <span className="oa-tab">{cn.at}</span></dd></div>}
        <div><dt>Check-in</dt><dd data-on={p.checkedIn ? '' : undefined}>{p.checkedIn ? 'Done' : cn.state === 'build' ? 'Not yet: check in at the door' : cn.state === 'closed' ? 'Not checked in' : 'At the door, on the day'}</dd></div>
        {p.listedAs ? <div><dt>Luma email</dt><dd>{p.listedAs}</dd></div> : null}
      </dl>
      {/* building now and no project yet: the way to submit, on the city's page with the form open */}
      {me?.open && cn.state === 'build' && !me.entry ? <p className={FM_P}><a className="underline-link inline-flex min-h-11 items-center" href={at('/city/' + p.city) + '#submit'} data-close>Submit your project</a></p>
        : me?.open && (other || !here) ? <p className={FM_P}><a className="underline-link inline-flex min-h-11 items-center" href={at('/city/' + p.city)}>Go to {p.cityName}’s page</a></p> : null}
      {MCP_ON ? <EditorFold city={p.cityName} label="Submit from your agent" url={me?.editor?.url || null} connected={!!(me?.editor && p.editorSeen)}>
        {me?.editor ? (p.editorSeen
          ? <p className="ac-st">Last heard from {clockOf(p.editorSeen)}</p>
          : <><p className="ac-st">Not connected yet. Add the line, then say this to test it:</p><Say say={checkIt()} /></>) : null}
      </EditorFold> : null}
      {me ? <ScoutFacts me={me} here={here} /> : null}
      {Out}
    </>
  );
}


/* the place listed under the address signed in, held by another account of theirs (they added this address there
   with a code): which account, and a key that moves it here unless that account has a project */
function Elsewhere({ there, onClaimed }: { there: NonNullable<Me['elsewhere']>; onClaimed?: (m: Moved) => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const move = () => {
    if (busy) return;
    setBusy(true); setErr('');
    store.claimBack().then((r) => {
      setBusy(false);
      if (!r.ok) { setErr(r.error); return; }
      if (onClaimed && r.data.cityName) onClaimed({ cityName: r.data.cityName });
    });
  };
  return (
    <>
      <p className={FM_P}>Your {there.cityName} place is on your other account, <b className="font-medium text-ink">{there.account}</b>, where you added this email.</p>
      {there.canMove
        ? <>
          <p className={FM_P}>Sign in with that account to submit, or move the place here.</p>
          <div className={FM_FORM}><button className="fm-b g w-full" type="button" onClick={move} disabled={busy}>{busy ? 'Moving…' : 'Move my place here'}</button></div>
        </>
        : <p className={FM_P}>Your project is on that account too. Sign in with it to change your project.</p>}
      {err ? <p className={FM_NOTE} role="alert">{err}</p> : null}
    </>
  );
}

/* "Registered with another email?": the other address (Luma's, or the one a desk added as host, admin or scout) gets six
   digits; typed here, that email's place and roles join this Supabase account. The same answer whether or not anything
   is under the address (rule 7). `onDone` is the desk's: it reads itself again. `ask` puts a question before the key. */
export function Claim({ look, onClaimed, onDone, startOpen, ask }: { look?: 'closed' | 'email' | 'code' | 'done'; onClaimed?: (m: Moved) => void; onDone?: () => void; startOpen?: boolean; ask?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const [open, setOpen] = useState(!!startOpen || (!!look && look !== 'closed')), [step, setStep] = useState<'email' | 'code' | 'done'>(look && look !== 'closed' ? look : 'email');
  const [email, setEmail] = useState(look ? 'ana@example.com' : ''), [code, setCode] = useState('');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState<ReactNode>('');
  const em = useRef<HTMLInputElement>(null), cd = useRef<HTMLInputElement>(null);
  /* the desk has no forms provider, so its claim goes straight to the server */
  const api = onDone ? claimLive : store;

  const send = (e: FormEvent) => {
    e.preventDefault(); if (busy) return;
    const t = email.trim();
    if (!emailOK(t)) { setErr(t ? 'Check the email. It needs an @ and a domain.' : 'Enter the email you registered or were added with.'); em.current?.focus(); return; }
    setBusy(true); setErr('');
    api.claim(t).then((r) => {
      setBusy(false);
      if (!r.ok) { setErr(r.error); em.current?.focus(); return; }
      setStep('code'); setCode(''); window.setTimeout(() => cd.current?.focus(), 0);
    });
  };
  const verify = (e: FormEvent) => {
    e.preventDefault(); if (busy) return;
    const c = code.replace(/\D/g, '');
    if (c.length !== 6) { setErr('Enter all 6 digits.'); cd.current?.focus(); return; }
    setBusy(true); setErr('');
    api.claimVerify(email.trim(), c).then((r) => {
      setBusy(false);
      if (!r.ok) { setErr(r.error); cd.current?.focus(); return; }
      if (onDone) { onDone(); return; }
      /* a place: the sheet has already swapped to it (the store reloaded the person); it says so there */
      if (onClaimed && r.data.cityName) { onClaimed({ cityName: r.data.cityName, replaced: r.data.replaced }); return; }
      setSaid(<>{r.data.cityName ? <>Your <b>{r.data.cityName}</b> place is on this account now.{r.data.replaced ? <> It replaces {r.data.replaced}.</> : null} </> : null}
        {r.data.roles ? <>You are {r.data.roles} on this account now.</> : null}</>);
      setStep('done');
    });
  };

  const shut = () => { setOpen(false); setStep('email'); setErr(''); };
  if (!open) return ask
    ? <p className="mt-2 flex flex-wrap items-center gap-x-1.5 font-sans text-sm/[1.2] text-ink"><span>{ask}</span><button className={FM_T} type="button" onClick={() => { setOpen(true); window.setTimeout(() => em.current?.focus(), 0); }}>Add your Luma email</button></p>
    : <p className="mt-6"><button className={FM_T} type="button" onClick={() => { setOpen(true); window.setTimeout(() => em.current?.focus(), 0); }}>Registered or added with another email? Add it</button></p>;
  if (step === 'done') return <p className={FM_P + ' mt-6'} role="status">{said || <>Your <b>Berlin</b> place is on this account now.</>}</p>;
  if (step === 'code') return (
    <form className={FM_FORM} onSubmit={verify} noValidate>
      <p id={id + '-s'} className={FM_P + ' mt-0'} role="status">If <b>{email.trim()}</b> has a place or a role, we sent it a 6-digit code. It lasts 15 minutes.</p>
      <div className={FM_F}>
        <label className={FM_L} htmlFor={id + '-c'}>Code</label>
        <input ref={cd} className="fm-i ac-code" id={id + '-c'} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} enterKeyHint="go" value={code} aria-invalid={!!err || undefined} aria-describedby={id + '-s ' + id + '-e'} onChange={(e) => { setCode(e.target.value); if (err) setErr(''); }} />
        <ErrBox id={id + '-e'} msg={err} live />
      </div>
      <div className={FM_ACT}>
        <button className="fm-b g" type="submit" disabled={busy} aria-busy={busy || undefined}><Swap on={busy} idle="Add this email" busy="Checking…" /></button>
        <button className={FM_T} type="button" onClick={() => { setStep('email'); setErr(''); window.setTimeout(() => em.current?.focus(), 0); }}>Change email</button>
      </div>
    </form>
  );
  return (
    <form className={FM_FORM} onSubmit={send} noValidate>
      <div className={FM_F}>
        <label className={FM_L} htmlFor={id + '-m'}>Your other email</label>
        <input ref={em} className="fm-i" id={id + '-m'} name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send" value={email} aria-invalid={!!err || undefined} aria-describedby={id + '-e'} onChange={(e) => { setEmail(e.target.value); if (err) setErr(''); }} />
        <ErrBox id={id + '-e'} msg={err} />
        <p className={FM_NOTE}>The one you used on Luma, or the one you were added with as host or scout. We send it a code; the code moves its place and roles here.</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><button className="fm-b g" type="submit" disabled={busy} aria-busy={busy || undefined}><Swap on={busy} idle="Send a code" busy="Sending code…" /></button>
        {onDone ? null : <button className={FM_T} type="button" disabled={busy} onClick={shut}>Cancel</button>}</div>
    </form>
  );
}
