'use client';
/* The team sign-in of a run-through (app/team). On supabase.com it uses the supabase.com login, as the sign-in sheet
   does: signed in there with a team email, one press; signed out, supabase.com's sign-in opens in a new tab and this
   page carries on by itself once the login appears. Off supabase.com: the email and six-digit code (a team email only),
   or the stand-in on a dev server. Signed in, the page reloads and the proxy lets the page through. */
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { emailOK } from '@/lib/forms';
import { EMAIL_FALLBACK, STAFF_DOMAINS, STAFF_ONLY, isStaff } from '@/lib/signin';
import { EVENT } from '@/lib/day-data';
import { at } from '@/lib/routes';
import * as supa from './supabase';
import { InCard } from './in-card';
import { ErrBox, FM_F, FM_L, FM_NOTE, FM_T } from './sheet';

const never = () => () => {};
const TEAM = '@' + (STAFF_DOMAINS[0] || 'supabase.io');

async function post(path: string, body: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch(at(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    const j = await r.json().catch(() => null) as { error?: string } | null;
    return r.ok ? { ok: true } : { ok: false, error: j?.error || 'That did not go through. Try again in a moment.' };
  } catch { return { ok: false, error: 'No connection. Try again in a moment.' }; }
}

/* word, title, text: another page's own wall (app/final); a run's team sign-in by default */
export function TeamWall({ word = 'Team', title = 'Supabase team only', text }: { word?: string; title?: string; text?: string } = {}) {
  /* null until the page knows where it is (after hydration) */
  const m = useSyncExternalStore(never, supa.mode, () => null);
  const [acct, setAcct] = useState<supa.Account | null | undefined>(undefined);
  const [busy, setBusy] = useState(false), [waiting, setWaiting] = useState(false), [err, setErr] = useState('');
  const [email, setEmail] = useState(''), [code, setCode] = useState(''), [sent, setSent] = useState(false);

  /* back from supabase.com's tab with a team login: carry on without another press */
  const waitRef = useRef(false), finishRef = useRef<(a: supa.Account) => void>(() => {});
  useEffect(() => {
    if (m !== 'shared' && m !== 'fake') return;
    let on = true;
    const look = () => { supa.current().then((a) => { if (!on) return; setAcct(a); if (waitRef.current && a && isStaff(a.email)) finishRef.current(a); }); };
    look();
    const off = supa.watch(look);
    return () => { on = false; off(); };
  }, [m]);

  const done = () => { location.reload(); };
  const finish = async (a: supa.Account) => {
    if (busy) return;
    if (!isStaff(a.email)) { setErr(STAFF_ONLY); return; }
    setBusy(true); setErr('');
    const r = await post('/api/auth/supabase', { token: a.token });
    if (r.ok) return done();
    setBusy(false); setWaiting(false); waitRef.current = false; setErr(r.error || '');
  };
  useEffect(() => { finishRef.current = finish; waitRef.current = waiting; });

  const sendCode = async (e: FormEvent) => {
    e.preventDefault();
    const t = email.trim().toLowerCase();
    if (!emailOK(t)) { setErr('Check the email. It needs an @ and a domain.'); return; }
    if (!isStaff(t)) { setErr(STAFF_ONLY); return; }
    setBusy(true); setErr('');
    const r = await post('/api/auth/code', { email: t });
    setBusy(false);
    if (r.ok) setSent(true); else setErr(r.error || '');
  };
  const checkCode = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const r = await post('/api/auth/verify', { email: email.trim().toLowerCase(), code: code.replace(/\D/g, '') });
    if (r.ok) return done();
    setBusy(false); setErr(r.error || '');
  };
  const stand = (e: FormEvent) => {
    e.preventDefault();
    const t = email.trim().toLowerCase();
    if (!emailOK(t)) { setErr('Check the email. It needs an @ and a domain.'); return; }
    supa.fakeSignIn(t); finish({ email: t, token: 'fake.' + t });
  };

  let body: React.ReactNode = null;
  if (m === 'shared' || (m === 'fake' && acct)) {
    body = acct && isStaff(acct.email) ? (
      <button className="fm-b g w-full" type="button" disabled={busy} aria-busy={busy || undefined} onClick={() => finish(acct)}>{busy ? 'Signing in…' : 'Continue as ' + acct.email}</button>
    ) : (
      <>
        {acct ? <p className={FM_NOTE}>You are signed in on supabase.com as <b>{acct.email}</b>, which is not a Supabase team account. Sign out there, then sign in with your {TEAM} account.</p> : null}
        <button className="fm-b g w-full" type="button" disabled={acct === undefined || busy} onClick={() => { setErr(''); supa.openSupabase('in'); setWaiting(true); waitRef.current = true; }}>{busy ? 'Signing in…' : 'Sign in with Supabase'}</button>
        <p className={FM_NOTE + (waiting && !acct ? '' : ' sr-only')} role="status">{waiting && !acct ? 'Finish on supabase.com in the new tab. This page carries on by itself.' : ''}</p>
      </>
    );
  } else if (m === 'fake') {
    body = (
      <form className="grid gap-y-4" noValidate onSubmit={stand}>
        <div className={FM_F}><label className={FM_L} htmlFor="team-fe">Stand-in Supabase email <small>Dev server</small></label>
        <input className="fm-i" id="team-fe" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={'you' + TEAM} value={email} aria-invalid={err ? true : undefined} aria-describedby="team-err" onChange={(e) => { setEmail(e.target.value); setErr(''); }} /></div>
        <button className="fm-b g w-full" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in with Supabase'}</button>
      </form>
    );
  } else if (m === 'away' && EMAIL_FALLBACK) {
    body = !sent ? (
      <form className="grid gap-y-4" noValidate onSubmit={sendCode}>
        <div className={FM_F}><label className={FM_L} htmlFor="team-em">Your {TEAM} email</label>
        <input className="fm-i" id="team-em" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={'you' + TEAM} value={email} aria-invalid={err ? true : undefined} aria-describedby="team-err" onChange={(e) => { setEmail(e.target.value); setErr(''); }} /></div>
        <button className="fm-b g w-full" type="submit" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Sending…' : 'Email me a code'}</button>
      </form>
    ) : (
      <form className="grid gap-y-4" noValidate onSubmit={checkCode}>
        <div className={FM_F}><label className={FM_L} htmlFor="team-code">The six digits we sent to {email.trim().toLowerCase()}</label>
        <input className="fm-i tracking-[0.3em] tabular-nums" id="team-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} aria-invalid={err ? true : undefined} aria-describedby="team-err" onChange={(e) => { setCode(e.target.value); setErr(''); }} /></div>
        <button className="fm-b g w-full" type="submit" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Checking…' : 'Sign in'}</button>
        <button className={FM_T + ' justify-self-start'} type="button" onClick={() => { setSent(false); setCode(''); setErr(''); }}>Use another email</button>
      </form>
    );
  } else if (m === 'away') {
    body = <p className={FM_NOTE}>Open this page on supabase.com to sign in with your Supabase account.</p>;
  }

  /* the same ticket as the sign-in pages (/in): the mark, the card, the foot */
  return (
    <InCard word={word} title={title} text={text ?? 'This run-through of ' + EVENT.short + ' is for Supabase staff. Sign in with your Supabase account on your ' + TEAM + ' email to go in.'}>
      {body}
      {/* the paragraph above already says a non-team login cannot go in: the error line does not say it again */}
      <ErrBox id="team-err" msg={acct && !isStaff(acct.email) && err === STAFF_ONLY ? '' : err} live />
    </InCard>
  );
}
