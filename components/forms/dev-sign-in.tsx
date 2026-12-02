'use client';
/* The dev server's stand-in for supabase.com's sign-in page (app/dev/sign-in). It checks returnTo with the dashboard's
   own rule (RETURN_SAFE) and goes back the way the dashboard does: only to the site's root, with the query kept.
   Anything the dashboard would refuse is shown instead of followed, so the test sees what supabase.com would do. */
import { useState, type FormEvent } from 'react';
import { emailOK } from '@/lib/forms';
import { RETURN_SAFE } from '@/lib/signin';
import { BASE } from '@/lib/routes';
import { fakeSignIn } from './supabase';

export function DevSignIn({ returnTo, kind }: { returnTo: string; kind: 'in' | 'up' }) {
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
