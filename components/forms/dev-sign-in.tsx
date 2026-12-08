'use client';
/* The stand-in for supabase.com's sign-in page (app/dev/sign-in), on a dev server and a preview.
   - With the stand-in project (lib/signin.ts STAND_IN): an email and password, signed in for real to that project's
     Auth (or an account made there), then straight back to the page that sent you.
   - With only the typed stand-in (FAKE_SUPABASE): an email, no password. It checks returnTo with the dashboard's own rule
     (RETURN_SAFE) and goes back the way the dashboard does: only to the site's root, with the query kept. Anything the
     dashboard would refuse is shown instead of followed, so the test sees what supabase.com would do. */
import { useState, type FormEvent } from 'react';
import { emailOK } from '@/lib/forms';
import { RETURN_SAFE } from '@/lib/signin';
import { BASE, at } from '@/lib/routes';
import { fakeSignIn, standInOn, standInSignIn } from './supabase';

export function DevSignIn({ returnTo, kind, standIn }: { returnTo: string; kind: 'in' | 'up'; standIn: boolean }) {
  return standIn ? <StandInSignIn returnTo={returnTo} first={kind} /> : <TypedSignIn returnTo={returnTo} kind={kind} />;
}

/* back to a page of this site only */
const backTo = (r: string) => (r.startsWith('/') && !r.startsWith('//') ? r : '/');

function StandInSignIn({ returnTo, first }: { returnTo: string; first: 'in' | 'up' }) {
  const [kind, setKind] = useState(first), [email, setEmail] = useState(''), [pw, setPw] = useState('');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = email.trim().toLowerCase();
    if (!emailOK(t)) { setErr('Check the email. It needs an @ and a domain.'); return; }
    if (pw.length < 6) { setErr('The password needs at least 6 characters.'); return; }
    if (!standInOn()) { setErr('The stand-in sign-in is not set up on this server.'); return; }
    setBusy(true); setErr('');
    const bad = await standInSignIn(kind, t, pw);
    if (bad) { setErr(bad); setBusy(false); return; }
    location.replace(at(backTo(returnTo)));
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-5 px-4 py-10">
      <p className="m-0 text-sm text-ink-2">Test servers only. This stands in for supabase.com&rsquo;s sign-in, with its own accounts.</p>
      <h1 className="m-0 text-2xl">{kind === 'up' ? 'Make a test account' : 'Sign in to Supabase'}</h1>
      <form className="flex flex-col gap-3" noValidate onSubmit={submit}>
        <label className="text-sm" htmlFor="si-email">Email</label>
        <input className="fm-i" id="si-email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com"
          value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} aria-invalid={err ? true : undefined} aria-describedby="si-err" />
        <label className="text-sm" htmlFor="si-pw">Password</label>
        <input className="fm-i" id="si-pw" type="password" autoComplete={kind === 'up' ? 'new-password' : 'current-password'}
          value={pw} onChange={(e) => { setPw(e.target.value); setErr(''); }} aria-invalid={err ? true : undefined} aria-describedby="si-err" />
        <p id="si-err" className="m-0 min-h-5 text-sm" role="alert">{err}</p>
        <button className="fm-b g w-full" type="submit" disabled={busy}>{kind === 'up' ? 'Make account' : 'Sign in'}</button>
      </form>
      <p className="m-0 text-sm text-ink-2">
        {kind === 'up' ? 'Have a test account? ' : 'No test account yet? '}
        <button type="button" className="underline" onClick={() => { setKind(kind === 'up' ? 'in' : 'up'); setErr(''); }}>{kind === 'up' ? 'Sign in' : 'Make one'}</button>
      </p>
    </main>
  );
}

function TypedSignIn({ returnTo, kind }: { returnTo: string; kind: 'in' | 'up' }) {
  const [email, setEmail] = useState(''), [err, setErr] = useState(''), [refused, setRefused] = useState('');
  const root = BASE || '/', path = returnTo.split('?')[0];
  const lands = RETURN_SAFE.test(returnTo) && path === root;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = email.trim().toLowerCase();
    if (!emailOK(t)) { setErr('Check the email. It needs an @ and a domain.'); return; }
    fakeSignIn(t);
    if (lands) { location.replace(returnTo); return; }
    setRefused(!RETURN_SAFE.test(returnTo)
      ? 'supabase.com would refuse this returnTo and open its dashboard instead.'
      : 'supabase.com has no page at /dashboard' + path + ', so this would end on a not-found page.');
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-5 px-4 py-10">
      <p className="m-0 text-sm text-ink-2">Dev server only. This stands in for supabase.com/dashboard/sign-{kind}.</p>
      <h1 className="m-0 text-2xl">{kind === 'up' ? 'Create a Supabase account' : 'Sign in to Supabase'}</h1>
      <form className="flex flex-col gap-3" noValidate onSubmit={submit}>
        <label className="text-sm" htmlFor="dev-email">Stand-in Supabase email</label>
        <input className="fm-i" id="dev-email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com"
          value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} aria-invalid={err ? true : undefined} aria-describedby="dev-err" />
        <p id="dev-err" className="m-0 min-h-5 text-sm" role="alert">{err}</p>
        <button className="fm-b g w-full" type="submit">{kind === 'up' ? 'Create account' : 'Sign in'}</button>
      </form>
      <p className="m-0 break-all text-sm text-ink-2">returnTo: <code>{returnTo || '(none)'}</code>{lands ? '' : ' (supabase.com would not send you back with this)'}</p>
      {refused ? <p className="m-0 text-sm" role="status">{refused}</p> : null}
    </main>
  );
}
