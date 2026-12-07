'use client';
/* Scouts: the people a host names in their place before the event (owner, 2026-12-07). A scout votes on the city page
   like anyone, and each of their votes counts as the event's scout weight; nobody in the room may know who they are.
   About one for every ten on the guest list: a guide shown here, never a limit. Adding one emails them the city page. */
import { useState, type FormEvent } from 'react';
import { type DeskAct, type DeskCity, type DeskState } from '@/lib/event/desk';
import { Status, usePress, type Ask } from './parts';
import './lists.css';

export function Scouts({ s, c, act, ask }: { s: DeskState; c: DeskCity; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run } = usePress(act);
  const [f, setF] = useState({ email: '', name: '' });
  const ev = s.events.find((e) => e.id === s.event);
  const weight = ev?.f.scoutWeight ?? 5, listed = s.counts?.listed ?? 0, guide = Math.max(1, Math.floor(listed / 10));
  const add = (e: FormEvent) => {
    e.preventDefault();
    run('add', 'scout.add', { city: c.id, email: f.email, name: f.name }, () => {
      const t = (f.name || f.email) + ' is a scout in ' + c.name + '. They have an email with the city page.';
      setF({ email: '', name: '' }); return t;
    });
  };
  return (
    <section className="dk-sec" aria-labelledby="dk-sc-h">
      <h2 className="dk-h2" id="dk-sc-h">Scouts<small>{s.scouts.length} in {c.name}</small></h2>
      <p className="dk-note">Scouts vote on the city page like everyone, and each of their votes counts as {weight}. Name mentors, invited guests or Supabase staff. Nobody in the room should know who they are, so do not say it.</p>
      <p className="dk-note">About one for every 10 people on the list{listed ? <>: up to {guide} for the {listed} on it</> : null}. You can name fewer.</p>

      <form className="dk-form" onSubmit={add}>
        <div className="dk-two">
          <div className="dk-f"><label className="dk-l" htmlFor="dk-sc-e">Email</label><input id="dk-sc-e" className="fm-i" type="email" required autoComplete="off" value={f.email} onChange={(e) => setF((o) => ({ ...o, email: e.target.value }))} /></div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-sc-n">Name <small>Optional</small></label><input id="dk-sc-n" className="fm-i" maxLength={60} autoComplete="off" value={f.name} onChange={(e) => setF((o) => ({ ...o, name: e.target.value }))} /></div>
        </div>
        <p className="dk-hint">They sign in with the Supabase account that uses this email.</p>
        <div className="dk-acts-row"><button type="submit" className="fm-b" disabled={busy === 'add'}>Add a scout</button></div>
        <Status said={said} k="add" />
      </form>

      {s.scouts.length ? (
        <ul className="dk-list">
          {s.scouts.map((x) => (
            <li key={x.id} className="dk-row">
              <div className="dk-who"><b>{x.name || x.email}</b><span>{(x.name ? x.email + ' · ' : '') + (x.signedIn ? 'Has signed in' : 'Has not signed in yet')}</span><Status said={said} k={'rm:' + x.id} /></div>
              <button type="button" className="fm-b is-quiet" disabled={busy === 'rm:' + x.id}
                onClick={() => ask({ title: 'Remove ' + (x.name || x.email) + ' as a scout?', text: 'The votes they gave stay as they are. From now on their votes count 1, like anyone’s.', yes: 'Remove', danger: true, run: () => run('rm:' + x.id, 'scout.remove', { city: c.id, id: x.id }, () => (x.name || x.email) + ' is no longer a scout.') })}>Remove</button>
            </li>
          ))}
        </ul>
      ) : <p className="dk-note">No scouts in {c.name} yet.</p>}
    </section>
  );
}
