'use client';
/* Guests: sync the list from Luma with a preview before anything is saved, add one person, find
   someone, and per person: whether they have signed in, check them in (or take it back), end their editor line, remove.
   Nothing is emailed (owner, 2026-11-25): people sign in with their Supabase account and find their place. Only a
   checked-in guest may submit (rule 7c); the Check-in tab is the door, and walk-ins are added here first. */
import { useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { lumaLine, type DeskAct, type DeskCity, type DeskState, type ImportPreview } from '@/lib/event/desk';
import { ago, copyText, Sec, Status, usePress, type Ask } from './parts';
import { BASE } from '@/lib/routes';

const noop = () => () => {};
const plural = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);

export function Guests({ s, c, now, act, ask }: { s: DeskState; c: DeskCity; now: number; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run, say } = usePress(act);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const canLuma = s.luma && !!c.lumaEvent;
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [q, setQ] = useState('');
  const inRoom = useMemo(() => s.guests.filter((g) => g.inRoom).length, [s.guests]);

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? s.guests.filter((g) => g.email.indexOf(k) >= 0 || g.name.toLowerCase().indexOf(k) >= 0) : s.guests;
  }, [s.guests, q]);

  const fromLuma = async () => {
    const r = await run('imp', 'import.preview', { city: c.id, from: 'luma' });
    if (r.ok) setPreview(r.preview as ImportPreview);
  };
  const commit = () => run('imp', 'import.commit', { city: c.id, from: 'luma' }, (r) => {
    setPreview(null);
    return plural(r.added as number, 'guest', 'guests') + ' added to ' + c.name + '. They sign in with Supabase to find their place.';
  });
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return say('add', 'Type the person’s email, like name@example.com.', true);
    run('add', 'guest.add', { city: c.id, email, name }, (r) => {
      const who = name.trim() || email.trim(); setEmail(''); setName('');
      return (r.moved ? who + ' moved to ' + c.name + '’s list.' : who + ' is on the list.') + ' Check them in on Check-in.';
    });
  };
  return (
    <>
      <Sec title="From Luma" id="dk-imp" aside={s.guests.length ? plural(s.guests.length, 'person', 'people') + ' on the list' : 'The list is empty'}>
        {preview ? (
          <div className="dk-preview">
            <p className="dk-big">{[(preview.fresh - preview.elsewhere) + ' new', preview.already ? preview.already + ' already on the list' : ''].filter(Boolean).join(', ')}</p>
            {preview.elsewhere ? <p className="dk-note">{plural(preview.elsewhere, 'person is', 'people are')} on another city’s list and stay there unless this registration is the later one.</p> : null}
          </div>
        ) : <p className="dk-note">{canLuma ? 'Approved guests on ' + c.name + '’s Luma event. Sync shows what changes before anything is saved.' : s.luma ? c.name + ' has no Luma event yet. ' + (s.can.admin ? 'Set it under Place.' : 'An admin sets it under Place.') : 'Luma is not connected on this server. Add people one by one below.'}</p>}
        <div className="dk-acts-row">
          {preview && preview.fresh - preview.elsewhere > 0 ? (
            <button type="button" className="fm-b g" onClick={commit} disabled={busy === 'imp'} aria-busy={busy === 'imp'}>{busy === 'imp' ? 'Adding…' : 'Add ' + plural(preview.fresh - preview.elsewhere, 'guest', 'guests')}</button>
          ) : null}
          {canLuma ? <button type="button" className="fm-b" onClick={fromLuma} disabled={busy === 'imp'} aria-busy={busy === 'imp' && !preview}>{busy === 'imp' && !preview ? 'Reading Luma…' : preview ? 'Read again' : 'Sync from Luma'}</button> : null}
        </div>
        <Status said={said} k="imp" />
      </Sec>

      {s.can.super && s.luma ? (
        <Sec title="Every city from Luma" id="dk-all-luma" aside={s.hook ? 'Luma’s webhook is on' : 'Luma’s webhook is not set up'}>
          <p className="dk-note">{s.hook ? 'New registrations arrive by themselves. Sync catches up anything the webhook missed.' : 'Without the webhook, places arrive only when someone syncs.'} A person registered for two cities keeps the later one.</p>
          <div className="dk-acts-row"><button type="button" className="fm-b" disabled={busy === 'all'} aria-busy={busy === 'all'} onClick={() => run('all', 'import.all', {}, (r) => (r.per as { city: string; added: number; error?: string }[]).map((x) => x.city + ': ' + (x.error || plural(x.added, 'new place', 'new places'))).join('. ') + '.')}>{busy === 'all' ? 'Syncing…' : 'Sync every city'}</button></div>
          <Status said={said} k="all" />
        </Sec>
      ) : null}

      <Sec title="Luma’s confirmation message" id="dk-luma-line">
        <p className="dk-note">Paste this line into the confirmation message on {c.name}’s Luma event. It is the same for every city.</p>
        <LumaLine said={said} say={say} />
      </Sec>

      <Sec title="Add a person" id="dk-add">
        <form className="dk-form" onSubmit={add} noValidate>
          <div className="dk-two">
            <div className="dk-f"><label className="dk-l" htmlFor="dk-add-e">Email</label><input id="dk-add-e" className="fm-i" type="email" required autoComplete="off" spellCheck={false} data-1p-ignore value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="dk-f"><label className="dk-l" htmlFor="dk-add-n">Name{' '}<small>Optional</small></label><input id="dk-add-n" className="fm-i" type="text" autoComplete="off" maxLength={60} data-1p-ignore value={name} onChange={(e) => setName(e.target.value)} /></div>
          </div>
          <div className="dk-acts-row"><button type="submit" className="fm-b" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add to the list'}</button></div>
          <Status said={said} k="add" />
        </form>
      </Sec>

      <Sec title="The list" id="dk-list" aside={q ? list.length + ' of ' + s.guests.length : inRoom + ' of ' + s.guests.length + ' in the room'}>
        <div className="dk-f">
          <label className="sr-only" htmlFor="dk-q">Find a person</label>
          <input id="dk-q" className="fm-i" type="search" placeholder="Find by name or email" autoComplete="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {list.length ? (
          <ul className="dk-list dk-guests" style={{ marginTop: 'var(--s-2)' }}>
            {list.slice(0, 300).map((g) => {
              const k = 'g:' + g.person;
              return (
                <li key={g.person} className="dk-row">
                  <div className="dk-who">
                    <b>{g.name || g.email}</b>
                    {g.name ? <span>{g.email}</span> : null}
                    {g.listedAs ? <span>On Luma as {g.listedAs}, signed in as {g.email}</span> : null}
                    <div className="dk-marks">
                      <span className={g.signedIn ? 'is-on' : ''}>{g.signedIn ? 'Signed in with Supabase' : 'Not signed in yet'}</span>
                      {g.inRoom ? <span className="is-on">{'Checked in ' + ago(g.inRoom, now)}</span> : null}
                      {g.entry ? <span className="is-on">Has an entry</span> : null}
                      {g.editor ? <span className="is-on">Editor connected {ago(g.editor, now)}</span> : null}
                    </div>
                    <Status said={said} k={k} />
                  </div>
                  <div className="dk-acts">
                    {g.inRoom
                      ? <button type="button" className="dk-t" disabled={busy === k} aria-label={'Undo check-in for ' + (g.name || g.email)} onClick={() => run(k, 'guest.out', { city: c.id, person: g.person }, () => 'Check-in undone. They cannot submit until checked in again.')}>Undo check-in</button>
                      : <button type="button" className="dk-t" disabled={busy === k} aria-label={'Check in ' + (g.name || g.email)} onClick={() => run(k, 'guest.in', { city: c.id, person: g.person }, () => 'Checked in. They can submit now.')}>Check in</button>}
                    {g.editor ? <button type="button" className="dk-t" disabled={busy === k} aria-label={'End editor line: ' + (g.name || g.email)} onClick={() => ask({ title: 'End ' + (g.name || g.email) + '’s editor line?', text: 'Their editor stops working with the old line. They copy a new one from their account on the site.', yes: 'End the line', danger: true, run: () => run(k, 'guest.editor', { city: c.id, person: g.person }, () => 'Editor line ended. They need to copy the new one.') })}>End editor line</button> : null}
                    <button type="button" className="dk-t" disabled={busy === k} aria-label={'Remove ' + (g.name || g.email)} onClick={() => ask({ title: 'Remove ' + (g.name || g.email) + '?', text: 'They come off ' + c.name + '’s list and their editor line stops working.' + (g.entry ? ' Their entry stays until you hide it.' : ''), yes: 'Remove', danger: true, run: () => run(k, 'guest.remove', { city: c.id, person: g.person }) })}>Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="dk-note">{q ? 'Nobody on the list matches “' + q + '”.' : 'Nobody is on the list yet. Sync from Luma, or add a person.'}</p>}
        {list.length > 300 ? <p className="dk-note">Showing the first 300. Search to find someone.</p> : null}
      </Sec>

    </>
  );
}

export const TEMPLATE: Record<string, string> = { link: 'Their link (old)', again: 'Their link again (old)', code: 'A sign-in code', role: 'A desk role', reminder: 'A reminder (old)', claim: 'A code to add an email' };
export const STATUS: Record<string, string> = { queued: 'Waiting', sent: 'Sent', failed: 'Failed', not_sent: 'Not sent (email not connected)' };

/* the line for Luma's confirmation message, with a copy key; the site's address is read after load */
function LumaLine({ said, say }: { said: { key: string; text: string; error: boolean } | null; say: (k: string, t: string, bad?: boolean) => void }) {
  const site = useSyncExternalStore(noop, () => window.location.origin + BASE, () => '');
  const line = site ? lumaLine(site) : '';
  return (
    <>
      <div className="dk-f"><label className="sr-only" htmlFor="dk-luma-l">The line for Luma</label><input id="dk-luma-l" className="fm-i" readOnly value={line} onFocus={(e) => e.target.select()} /></div>
      <div className="dk-acts-row"><button type="button" className="fm-b" disabled={!line} onClick={async () => say('lumaline', (await copyText(line)) ? 'Copied.' : 'Select the line above and copy it.')}>Copy the line</button></div>
      <Status said={said} k="lumaline" />
    </>
  );
}
