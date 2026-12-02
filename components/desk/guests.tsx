'use client';
/* Guests: the list first (find someone, filter by where they stand), with check-in on the row and the rare actions in
   its More menu. Syncing from Luma shows what changes before anything is saved; adding one person folds away above the
   list. Nothing is emailed (owner, 2026-11-25): people sign in with their Supabase account and find their place. Only a
   checked-in guest may submit (rule 7c); the Check-in tab is the door, and walk-ins are added here first. */
import { useId, useMemo, useState, type FormEvent } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { type DeskAct, type DeskCity, type DeskGuest, type DeskState, type ImportPreview } from '@/lib/event/desk';
import { ago, More, Seg, Status, toast, usePress, type Ask } from './parts';
import './lists.css';

const plural = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);
type Show = 'all' | 'in' | 'out' | 'none';
const MATCH: Record<Show, (g: DeskGuest) => boolean> = { all: () => true, in: (g) => !!g.inRoom, out: (g) => !g.inRoom, none: (g) => !g.signedIn };

export function Guests({ s, c, now, act, ask }: { s: DeskState; c: DeskCity; now: number; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run, say } = usePress(act);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const canLuma = s.luma && !!c.lumaEvent;
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [q, setQ] = useState(''), [show, setShow] = useState<Show>('all');
  const [bad, setBad] = useState(false);
  const fid = useId();
  const n = useMemo(() => ({ in: s.guests.filter(MATCH.in).length, none: s.guests.filter(MATCH.none).length }), [s.guests]);

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return s.guests.filter((g) => MATCH[show](g) && (!k || g.email.indexOf(k) >= 0 || g.name.toLowerCase().indexOf(k) >= 0));
  }, [s.guests, q, show]);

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
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setBad(true); return say('add', 'Type the person’s email, like name@example.com.', true); }
    setBad(false);
    run('add', 'guest.add', { city: c.id, email, name }, (r) => {
      const who = name.trim() || email.trim(); setEmail(''); setName('');
      return (r.moved ? who + ' moved to ' + c.name + '’s list.' : who + ' is on the list.') + ' Check them in on the row below.';
    });
  };
  const who = (g: DeskGuest) => g.name || g.email;
  const checkIn = (g: DeskGuest, k: string) => run(k, 'guest.in', { city: c.id, person: g.person }, () => {
    toast(who(g) + ' is checked in', { description: g.signedIn ? 'They can submit now.' : 'Once they sign in with Supabase, they can submit.', action: { label: 'Undo', onAction: () => { run(k, 'guest.out', { city: c.id, person: g.person }); } } });
  });
  const fresh = preview ? preview.fresh - preview.elsewhere : 0;
  const empty = !s.guests.length;

  return (
    <section className="dk-sec" aria-labelledby="dk-guests-h">
      <div className="dl-head">
        <h2 className="dk-h2" id="dk-guests-h">Guests<small>{empty ? 'The list is empty' : n.in + ' of ' + s.guests.length + ' in the room'}</small></h2>
        <div className="dl-head-acts">
          {canLuma ? <button type="button" className="fm-b is-quiet dl-quiet" onClick={fromLuma} disabled={busy === 'imp'} aria-busy={busy === 'imp' && !preview}>{busy === 'imp' && !preview ? 'Reading Luma…' : preview ? 'Read Luma again' : 'Sync from Luma'}</button> : null}
          <More label="More for the guest list" items={[
            s.can.super && s.luma ? { label: busy === 'all' ? 'Syncing every city…' : 'Sync every city from Luma', off: busy === 'all', run: () => run('all', 'import.all', {}, (r) => (r.per as { city: string; added: number; error?: string }[]).map((x) => x.city + ': ' + (x.error || plural(x.added, 'new place', 'new places'))).join('. ') + '.') } : null,
          ]} />
        </div>
      </div>
      <p className="dk-hint dl-sub">
        {canLuma ? 'Approved guests on ' + c.name + '’s Luma event. Sync shows what changes before anything is saved.' : s.luma ? c.name + ' has no Luma event yet. ' + (s.can.admin ? 'Set it under Place.' : 'An admin sets it under Place.') : 'Luma is not connected on this server. Add people one by one.'}
        {s.can.super && s.luma ? (s.hook ? ' Luma’s webhook is on: new registrations arrive by themselves.' : ' Luma’s webhook is not set up: places arrive only when someone syncs.') : ''}
      </p>
      <Status said={said} k="all" />
      {preview ? (
        <div className="dk-preview dl-preview">
          <div>
            <p className="dk-big">{[fresh + ' new', preview.already ? preview.already + ' already on the list' : ''].filter(Boolean).join(', ')}</p>
            {preview.elsewhere ? <p className="dk-hint">{plural(preview.elsewhere, 'person is', 'people are')} on another city’s list and stay there unless this registration is the later one.</p> : null}
          </div>
          <div className="dk-acts-row">
            {fresh > 0 ? <button type="button" className="fm-b is-go" onClick={commit} disabled={busy === 'imp'} aria-busy={busy === 'imp'}>{busy === 'imp' ? 'Adding…' : 'Add ' + plural(fresh, 'guest', 'guests')}</button> : null}
            <button type="button" className="dk-t" onClick={() => setPreview(null)}>Not now</button>
          </div>
        </div>
      ) : null}
      <Status said={said} k="imp" />

      <Collapsible className="dl-fold">
        <CollapsibleTrigger className="dl-fold-t"><span>Add a guest</span><small>For a walk-in, or someone not on Luma</small><i aria-hidden="true" /></CollapsibleTrigger>
        <CollapsiblePanel className="dl-fold-b" keepMounted>
          <form className="dk-form" onSubmit={add} noValidate>
            <div className="dk-two">
              <div className="dk-f">
                <label className="dk-l" htmlFor="dk-add-e">Email</label>
                <input id="dk-add-e" className="fm-i" type="email" required autoComplete="off" spellCheck={false} data-1p-ignore value={email} aria-invalid={bad || undefined} aria-describedby={bad ? fid + '-e' : undefined}
                  onChange={(e) => { setEmail(e.target.value); if (bad && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.target.value.trim())) setBad(false); }} />
                {bad ? <p className="dk-hint dl-err" id={fid + '-e'}>Type the person’s email, like name@example.com.</p> : null}
              </div>
              <div className="dk-f"><label className="dk-l" htmlFor="dk-add-n">Name{' '}<small>Optional</small></label><input id="dk-add-n" className="fm-i" type="text" autoComplete="off" maxLength={60} data-1p-ignore value={name} onChange={(e) => setName(e.target.value)} /></div>
            </div>
            <div className="dk-acts-row"><button type="submit" className="fm-b" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add to the list'}</button></div>
            {bad ? null : <Status said={said} k="add" />}
          </form>
        </CollapsiblePanel>
      </Collapsible>

      {empty ? (
        <div className="dk-empty dl-gap"><b>Nobody is on the list yet</b>{canLuma ? 'Sync from Luma to bring in everyone approved, or add a guest by hand.' : 'Add a guest by hand above.'}</div>
      ) : (
        <>
          <div className="dk-listhead dl-gap">
            <div className="dk-f">
              <label className="sr-only" htmlFor="dk-q">Find a guest</label>
              <input id="dk-q" className="fm-i" type="search" placeholder="Find by name or email" autoComplete="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="dl-seg">
              <Seg label="Show" value={show} onPick={(v) => setShow(v as Show)} items={[
                { value: 'all', label: 'All ' + s.guests.length },
                { value: 'in', label: 'In ' + n.in },
                { value: 'out', label: 'To check in ' + (s.guests.length - n.in) },
                { value: 'none', label: 'No account ' + n.none },
              ]} />
            </div>
          </div>
          {list.length ? (
            <ul className="dk-list dl-list" aria-label={(q || show !== 'all' ? list.length + ' of ' + s.guests.length : s.guests.length) + ' guests'}>
              {list.slice(0, 300).map((g) => {
                const k = 'g:' + g.person;
                return (
                  <li key={g.person} className="dl-g">
                    <div className="dl-g-who">
                      <b>{who(g)}</b>
                      {g.name ? <span className="dl-g-mail">{g.email}</span> : null}
                      {g.listedAs ? <span className="dl-g-mail">On Luma as {g.listedAs}</span> : null}
                      <p className="dl-words">
                        {g.inRoom ? <span className="is-on">In the room · {ago(g.inRoom, now)}</span> : <span>{g.signedIn ? 'Signed in, not in the room' : 'No account yet'}</span>}
                        {g.entry ? <span className="is-on">Has an entry</span> : null}
                        {g.editor ? <span>Editor {ago(g.editor, now)}</span> : null}
                      </p>
                      <Status said={said} k={k} />
                    </div>
                    <div className="dl-g-acts">
                      {g.inRoom ? null : <button type="button" className="fm-b is-go dl-in" disabled={busy === k} aria-busy={busy === k} aria-label={(busy === k ? 'Checking in ' : 'Check in ') + who(g)} onClick={() => checkIn(g, k)}>{busy === k ? 'Checking in…' : 'Check in'}</button>}
                      <More label={'More for ' + who(g)} items={[
                        g.inRoom ? { label: 'Undo check-in', off: busy === k, run: () => run(k, 'guest.out', { city: c.id, person: g.person }, () => 'Check-in undone. They cannot submit until checked in again.') } : null,
                        g.editor ? { label: 'End editor line…', off: busy === k, run: () => ask({ title: 'End ' + who(g) + '’s editor line?', text: 'Their editor stops working with the old line. They copy a new one from their account on the site.', yes: 'End the line', danger: true, run: () => run(k, 'guest.editor', { city: c.id, person: g.person }, () => 'Editor line ended. They need to copy the new one.') }) } : null,
                        { label: 'Remove from the list…', danger: true, off: busy === k, run: () => ask({ title: 'Remove ' + who(g) + '?', text: 'They come off ' + c.name + '’s list and their editor line stops working.' + (g.entry ? ' Their entry stays until you hide it.' : ''), yes: 'Remove', danger: true, run: () => run(k, 'guest.remove', { city: c.id, person: g.person }) }) },
                      ]} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <div className="dk-empty"><b>Nobody matches</b>{q ? 'No guest’s name or email has “' + q + '”' + (show !== 'all' ? ' in this filter.' : '.') : 'No guest is in this filter.'} <button type="button" className="dk-t" onClick={() => { setQ(''); setShow('all'); }}>Show everyone</button></div>}
          {list.length > 300 ? <p className="dk-note">Showing the first 300. Search to find someone.</p> : null}
        </>
      )}
    </section>
  );
}

export const TEMPLATE: Record<string, string> = { link: 'Their link (old)', again: 'Their link again (old)', code: 'A sign-in code', role: 'A desk role', reminder: 'A reminder (old)', claim: 'A code to add an email' };
export const STATUS: Record<string, string> = { queued: 'Waiting', sent: 'Sent', failed: 'Failed', not_sent: 'Not sent (email not connected)' };
