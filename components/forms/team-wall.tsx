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

const never = () => () => {};
const TEAM = '@' + (STAFF_DOMAINS[0] || 'supabase.io');

async function post(path: string, body: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch(at(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    const j = await r.json().catch(() => null) as { error?: string } | null;
    return r.ok ? { ok: true } : { ok: false, error: j?.error || 'That did not go through. Try again in a moment.' };
  } catch { return { ok: false, error: 'No connection. Try again in a moment.' }; }
}

export function TeamWall() {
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
        {acct ? <p className="m-0 text-sm text-ink-2">You are signed in on supabase.com as <b>{acct.email}</b>, which is not a Supabase team account. Sign out there, then sign in with your {TEAM} account.</p> : null}
        <button className="fm-b g w-full" type="button" disabled={acct === undefined || busy} onClick={() => { setErr(''); supa.openSupabase('in'); setWaiting(true); waitRef.current = true; }}>{busy ? 'Signing in…' : 'Sign in with Supabase'}</button>
        <p className="m-0 min-h-5 text-sm text-ink-2" role="status">{waiting && !acct ? 'Finish on supabase.com in the new tab. This page carries on by itself.' : ''}</p>
      </>
    );
  } else if (m === 'fake') {
    body = (
      <form className="flex flex-col gap-3" noValidate onSubmit={stand}>
        <label className="text-sm" htmlFor="team-fe">Stand-in Supabase email (dev server)</label>
        <input className="fm-i" id="team-fe" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={'you' + TEAM} value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} />
        <button className="fm-b g w-full" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in with Supabase'}</button>
      </form>
    );
  } else if (m === 'away' && EMAIL_FALLBACK) {
    body = !sent ? (
      <form className="flex flex-col gap-3" noValidate onSubmit={sendCode}>
        <label className="text-sm" htmlFor="team-em">Your {TEAM} email</label>
        <input className="fm-i" id="team-em" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={'you' + TEAM} value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} />
        <button className="fm-b g w-full" type="submit" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Sending…' : 'Email me a code'}</button>
      </form>
    ) : (
      <form className="flex flex-col gap-3" noValidate onSubmit={checkCode}>
        <label className="text-sm" htmlFor="team-code">The six digits we sent to {email.trim().toLowerCase()}</label>
        <input className="fm-i" id="team-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => { setCode(e.target.value); setErr(''); }} />
        <button className="fm-b g w-full" type="submit" disabled={busy} aria-busy={busy || undefined}>{busy ? 'Checking…' : 'Sign in'}</button>
        <button className="text-sm underline" type="button" onClick={() => { setSent(false); setCode(''); setErr(''); }}>Use another email</button>
      </form>
    );
  } else if (m === 'away') {
    body = <p className="m-0 text-sm">Open this page on supabase.com to sign in with your Supabase account.</p>;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-5 px-4 py-10">
      <p className="m-0 text-sm text-ink-2">{EVENT.name}</p>
      <h1 className="m-0 text-2xl">Supabase team only</h1>
      <p className="m-0">This run-through is for Supabase staff. Sign in with your Supabase account on your {TEAM} email to go in.</p>
      {body}
      <p className="m-0 min-h-5 text-sm" role="alert">{err}</p>
    </main>
  );
}
