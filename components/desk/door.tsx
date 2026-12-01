'use client';
/* Check-in: the host at the door, usually on a phone (owner, 2026-11-25: no room code; a host checks people in, and
   only checked-in accounts can submit, from the page or the editor; 2026-12-01: a full screen on a phone, the running
   count on top, big keys, and a walk-in added and checked in with one press). The count and the search stay pinned
   while the list scrolls. A press shows at once; the server catches up behind it. */
import { useMemo, useRef, useState, type FormEvent } from 'react';
import type { DeskAct, DeskCity, DeskGuest, DeskState } from '@/lib/event/desk';
import { emailOK } from '@/lib/forms';
import { ago, Status, usePress } from './parts';

const who = (g: { name: string; email: string }) => g.name || g.email;

export function CheckIn({ s, c, now, act }: { s: DeskState; c: DeskCity; now: number; act: DeskAct }) {
  const { busy, said, run, say } = usePress(act);
  const [q, setQ] = useState(''), [name, setName] = useState(''), find = useRef<HTMLInputElement>(null);
  const inRoom = useMemo(() => s.guests.filter((g) => g.inRoom).length, [s.guests]);
  const total = s.guests.length;
  const k = q.trim().toLowerCase();
  const list = useMemo(() => {
    const hit = k ? s.guests.filter((g) => g.email.indexOf(k) >= 0 || (g.listedAs || '').indexOf(k) >= 0 || g.name.toLowerCase().indexOf(k) >= 0) : s.guests;
    /* the people still to check in first, then by name */
    return hit.slice().sort((a, b) => (a.inRoom ? 1 : 0) - (b.inRoom ? 1 : 0) || who(a).localeCompare(who(b)));
  }, [s.guests, k]);
  const exact = emailOK(k) && s.guests.some((g) => g.email === k || g.listedAs === k);
  const walkIn = emailOK(k) && !exact;

  const done = (text: string) => { setQ(''); setName(''); find.current?.focus(); return text; };
  const checkIn = (g: DeskGuest) => run('door', 'guest.in', { city: c.id, person: g.person }, () => done(who(g) + ' is checked in.' + (g.signedIn ? ' They can submit now.' : ' Once they sign in with Supabase, they can submit.')));
  const undo = (g: DeskGuest) => run('door', 'guest.out', { city: c.id, person: g.person }, () => 'Check-in undone for ' + who(g) + '.');
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!emailOK(k)) return say('door', 'Type their email in the search, like name@example.com.', true);
    run('door', 'guest.add', { city: c.id, email: k, name, checkIn: true }, (r) => done((name.trim() || k) + (r.moved ? ' moved to ' + c.name + ' and' : ' is on the list and') + ' checked in.'));
  };
  const pct = total ? Math.round((inRoom / total) * 100) : 0;

  return (
    <section className="dk-door" aria-labelledby="dk-door-h">
      <div className="dk-door-top">
        <h2 className="dk-door-h" id="dk-door-h"><span className="sr-only">Check-in at {c.name}: </span><b className="dk-door-n">{inRoom}</b><span className="dk-door-of"> of {total} in</span></h2>
        <div className="dk-door-bar" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>
        <label className="sr-only" htmlFor="dk-door-q">Find a guest by name or email</label>
        <input id="dk-door-q" ref={find} className="fm-i dk-door-q" type="search" enterKeyHint="search" placeholder="Name or email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-1p-ignore value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const open = list.filter((g) => !g.inRoom); if (open.length === 1 && k) checkIn(open[0]); } }} />
        <Status said={said} k="door" />
        <p className="sr-only" aria-live="polite">{k ? list.length + (list.length === 1 ? ' guest matches' : ' guests match') : ''}</p>
      </div>

      {walkIn || (k && !list.length) ? (
        <form className="dk-walkin" onSubmit={add}>
          <p className="dk-note" style={{ margin: 0 }}>{walkIn ? <><b>{k}</b> is not on {c.name}’s list.</> : <>Nobody on the list matches “{q.trim()}”. Type their email to add them.</>}</p>
          {walkIn ? (
            <div className="dk-walkin-row">
              <label className="sr-only" htmlFor="dk-door-n">Their name (optional)</label>
              <input id="dk-door-n" className="fm-i" placeholder="Name (optional)" autoComplete="off" maxLength={60} data-1p-ignore value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="fm-b g dk-door-key" disabled={busy === 'door'} aria-busy={busy === 'door'}>{busy === 'door' ? 'Adding…' : 'Add and check in'}</button>
            </div>
          ) : null}
        </form>
      ) : null}

      {list.length ? (
        <ul className="dk-door-list">
          {list.slice(0, 200).map((g) => (
            <li key={g.person} className="dk-door-row" data-in={g.inRoom ? '' : undefined}>
              <div className="dk-door-who">
                <b>{who(g)}</b>
                <span>{g.name ? g.email : ''}{g.listedAs ? (g.name ? ' · ' : '') + 'On Luma as ' + g.listedAs : ''}</span>
                <span className="dk-door-st">{g.inRoom ? 'In ' + ago(g.inRoom, now) : g.signedIn ? 'Signed in with Supabase' : 'Not signed in yet'}{g.entry ? ' · Has an entry' : ''}</span>
              </div>
              {g.inRoom
                ? <button type="button" className="dk-t" disabled={busy === 'door'} aria-label={'Undo check-in for ' + who(g)} onClick={() => undo(g)}>Undo</button>
                : <button type="button" className="fm-b g dk-door-key" disabled={busy === 'door'} aria-label={'Check in ' + who(g)} onClick={() => checkIn(g)}>Check in</button>}
            </li>
          ))}
        </ul>
      ) : !k ? <p className="dk-note">Nobody is on the list yet. Sync from Luma on Guests, or type a walk-in’s email above.</p> : null}
      {list.length > 200 ? <p className="dk-note">Showing the first 200. Search to find someone.</p> : null}
    </section>
  );
}
