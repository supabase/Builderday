'use client';
/* The sign-in page an editor opens (app/oauth/authorize): "Connect <editor> to Builder Day". Signed in on the site, one
   press (Allow); signed out, the site's own sign-in sheet first (Supabase, or an email and a code). Allow is always a
   press, never skipped: without it, another app could take a token for whoever is signed in. */
import { useState } from 'react';
import { at } from '@/lib/routes';
import { EVENT } from '@/lib/day-data';
import { InCard } from './in-card';
import { useForms } from './forms-provider';
import { emit, meLoaded, store, useFormsState } from './store';
import { ErrBox, FM_NOTE, FM_T } from './sheet';

async function answer(ask: string, allow: boolean): Promise<{ to?: string; error?: string }> {
  try {
    const r = await fetch(at('/api/oauth/approve'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ ask, allow }) });
    const j = await r.json().catch(() => ({})) as { to?: string; error?: string };
    return r.ok ? j : { error: j.error || 'That did not go through. Try again.' };
  } catch { return { error: 'No connection. Try again in a moment.' }; }
}

export function Connect({ editor, to, web = false, ask }: { editor: string; to: string; web?: boolean; ask: string }) {
  const forms = useForms(), fs = useFormsState();
  const [busy, setBusy] = useState<'' | 'allow' | 'cancel'>(''), [err, setErr] = useState(''), [gone, setGone] = useState('');
  const go = async (allow: boolean) => {
    if (busy) return;
    setBusy(allow ? 'allow' : 'cancel'); setErr('');
    const r = await answer(ask, allow);
    if (r.to) { setGone(allow ? 'Signed in. You can go back to ' + editor + '.' : 'Cancelled. You can close this tab.'); window.location.assign(r.to); return; }
    setBusy(''); setErr(r.error || '');
  };
  const out = async () => { await store.signOut(); emit(); };
  const text = 'Signing in lets ' + editor + ' submit your project and read your place, as you. It can’t vote.';
  if (gone) return <InCard word="Editor" title={gone.split('.')[0]} text={gone.split('. ').slice(1).join('. ')} />;
  return (
    <InCard word="Editor" title={'Connect ' + editor + ' to ' + EVENT.short} text={text}>
      {!meLoaded() ? <p className="fm-wait" role="status">Checking who is signed in…</p> : fs.signedIn ? (
        <>
          <p className={FM_NOTE}>Signed in as <b>{fs.email}</b>. <button type="button" className={FM_T} onClick={out}>Not you?</button></p>
          <button className="fm-b g w-full" type="button" disabled={!!busy} aria-busy={busy === 'allow' || undefined} onClick={() => go(true)}>{busy === 'allow' ? 'Connecting…' : 'Allow'}</button>
        </>
      ) : (
        <button className="fm-b g w-full" type="button" disabled={!!busy} aria-haspopup="dialog" onClick={() => { forms?.signIn({ label: 'Editor', title: 'Sign in to connect ' + editor }); }}>Sign in</button>
      )}
      <button className="fm-b w-full" type="button" disabled={!!busy} onClick={() => go(false)}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel'}</button>
      {web ? <p className={FM_NOTE}>This sends your sign-in to the website <b>{to}</b>, not to an app on this computer. Allow only if you started this from your editor just now.</p> : to ? <p className={FM_NOTE}>Sends you back to {to}.</p> : null}
      <ErrBox id="connect-err" msg={err} live />
    </InCard>
  );
}
