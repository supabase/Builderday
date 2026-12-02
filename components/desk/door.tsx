'use client';
/* Check-in: the host at the door, usually on a phone (owner, 2026-11-25: no room code; a host checks people in, and
   only checked-in accounts can submit, from the page or the editor; 2026-12-01: a full screen on a phone, the running
   count on top, big keys, and a walk-in added and checked in with one press).
   Two lists, so a press never moves the row under the next thumb: To check in, then In the room. Someone checked in
   from the first list keeps their row there (marked in) until the search or the filter changes. Every person has
   their own busy state, so the host can keep pressing while the server catches up. */
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import type { DeskAct, DeskCity, DeskGuest, DeskState } from '@/lib/event/desk';
import { emailOK } from '@/lib/forms';
import { ago, More, Seg, Status, toast, usePress } from './parts';
import './day.css';

const who = (g: { name: string; email: string }) => g.name || g.email;
const byName = (a: DeskGuest, b: DeskGuest) => who(a).localeCompare(who(b));
type Show = 'todo' | 'in' | 'all';

const Tick = () => <svg className="dd-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>;

export function CheckIn({ s, c, now, act }: { s: DeskState; c: DeskCity; now: number; act: DeskAct }) {
  const { busy: adding, said, run, say } = usePress(act);
  const [q, setQ] = useState(''), [name, setName] = useState(''), [show, setShow] = useState<Show>('todo');
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  /* people checked in from the To check in list: their rows stay put until the list is asked for again */
  const [stay, setStay] = useState<Set<string>>(() => new Set());
  const find = useRef<HTMLInputElement>(null), nameIn = useRef<HTMLInputElement>(null);
  const total = s.guests.length;
  const inRoom = useMemo(() => s.guests.filter((g) => g.inRoom).length, [s.guests]);
  const k = q.trim().toLowerCase();
  const hit = useMemo(() => (k ? s.guests.filter((g) => g.email.indexOf(k) >= 0 || (g.listedAs || '').indexOf(k) >= 0 || g.name.toLowerCase().indexOf(k) >= 0) : s.guests), [s.guests, k]);
  const todo = useMemo(() => hit.filter((g) => !g.inRoom || stay.has(g.person)).sort(byName), [hit, stay]);
  const done = useMemo(() => hit.filter((g) => g.inRoom && !stay.has(g.person)).sort((a, b) => (b.inRoom ?? 0) - (a.inRoom ?? 0)), [hit, stay]);
  const exact = emailOK(k) && s.guests.some((g) => g.email === k || g.listedAs === k);
  const walkIn = emailOK(k) && !exact;
  const reset = () => setStay((x) => (x.size ? new Set() : x));
  const search = (v: string) => { setQ(v); reset(); };
  const pick = (v: string) => { setShow(v as Show); reset(); };

  const busyOf = (p: string) => pending.has(p);
  const hold = (p: string, on: boolean) => setPending((x) => { const n = new Set(x); if (on) n.add(p); else n.delete(p); return n; });
  /* clear the search; the keyboard comes back only if the host had been typing */
  const after = (typed: boolean) => { setQ(''); setName(''); if (typed) find.current?.focus(); };

  const undo = async (g: DeskGuest) => {
    hold(g.person, true);
    const r = await run('door:' + g.person, 'guest.out', { city: c.id, person: g.person });
    hold(g.person, false);
    if (r.ok) toast('Check-in undone for ' + who(g));
  };
  const checkIn = async (g: DeskGuest) => {
    const typed = k.length > 0;
    hold(g.person, true);
    const r = await run('door:' + g.person, 'guest.in', { city: c.id, person: g.person });
    hold(g.person, false);
    if (!r.ok) return;
    if (!typed) setStay((x) => new Set(x).add(g.person));
    after(typed);
    toast(who(g) + ' is checked in', {
      description: g.signedIn ? 'They can submit now.' : 'They can submit once they sign in with Supabase.',
      action: { label: 'Undo', onAction: () => { void undo(g); } },
    });
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOK(k)) return say('door', 'Type their email in the search, like name@example.com.', true);
    const n = name.trim() || k;
    const r = await run('door', 'guest.add', { city: c.id, email: k, name, checkIn: true });
    if (!r.ok) return;
    after(true);
    toast(n + (r.moved ? ' moved to ' + c.name + ' and checked in' : ' is on the list and checked in'));
  };
  const pct = total ? Math.round((inRoom / total) * 100) : 0;
  const err = (key: string) => (said && said.error && said.key === key ? <Status said={said} k={key} /> : null);

  const row = (g: DeskGuest) => {
    const busy = busyOf(g.person), isIn = !!g.inRoom;
    return (
      <li key={g.person} className="dk-door-row dd-row" data-in={isIn ? '' : undefined}>
        <div className="dk-door-who">
          <b>{isIn ? <Tick /> : null}{who(g)}</b>
          <span>{g.name ? g.email : ''}{g.listedAs ? (g.name ? ' · ' : '') + 'On Luma as ' + g.listedAs : ''}</span>
          <span className="dd-st">{isIn ? 'Checked in ' + ago(g.inRoom, now) : g.signedIn ? 'Signed in' : 'Not signed in yet'}</span>
          {err('door:' + g.person)}
        </div>
        {isIn
          ? <More label={'More for ' + who(g)} items={[{ label: 'Undo check-in', run: () => { void undo(g); }, off: busy }]} />
          : <button type="button" className="fm-b is-go dd-key" disabled={busy} aria-busy={busy} aria-label={(busy ? 'Checking in ' : 'Check in ') + who(g)} onClick={() => checkIn(g)}>{busy ? 'Checking in…' : 'Check in'}</button>}
      </li>
    );
  };
  const list = (gs: DeskGuest[]) => <ul className="dk-door-list">{gs.slice(0, 200).map(row)}</ul>;
  const more = (n: number) => (n > 200 ? <p className="dk-note">Showing the first 200. Search to find someone.</p> : null);
  const todoOpen = todo.filter((g) => !g.inRoom).length;

  const empty = (title: string, text: string) => <div className="dk-empty dd-empty"><b>{title}</b>{text}</div>;
  const todoPart = todo.length ? <>{list(todo)}{more(todo.length)}</>
    : !k && total ? empty('Everyone is in', 'All ' + total + ' people on ' + c.name + '’s list are checked in.') : null;
  const inPart = done.length ? <>{list(done)}{more(done.length)}</>
    : !k ? empty('Nobody is in yet', 'People you check in show here, newest first.') : null;

  return (
    <section className="dk-door dd-door" aria-labelledby="dk-door-h">
      <div className="dd-count">
        <h2 className="dk-door-h" id="dk-door-h"><span className="sr-only">Check-in at {c.name}: </span><b className="dk-door-n">{inRoom}</b><span className="dk-door-of"> of {total} in</span></h2>
        <div className="dk-door-bar" aria-hidden="true"><i style={{ transform: 'scaleX(' + pct / 100 + ')' }} /></div>
      </div>

      <div className="dk-listhead dd-head">
        <div className="dd-find">
          <label className="sr-only" htmlFor="dk-door-q">Find a guest by name or email</label>
          <input id="dk-door-q" ref={find} className="fm-i dk-door-q" type="search" enterKeyHint="search" placeholder="Name or email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-1p-ignore value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const open = todo.filter((g) => !g.inRoom);
              if (open.length === 1 && k) void checkIn(open[0]);
              else if (walkIn) nameIn.current?.focus();
            }} />
        </div>
        <div className="dd-seg">
          <Seg label="Show" value={show} onPick={pick} items={[
            { value: 'todo', label: 'To check in ' + (total - inRoom) },
            { value: 'in', label: 'In ' + inRoom },
            { value: 'all', label: 'All ' + total },
          ]} />
        </div>
        <p className="sr-only" aria-live="polite">{k ? hit.length + (hit.length === 1 ? ' guest matches' : ' guests match') : ''}</p>
      </div>
      {err('door')}

      {walkIn || (k && !hit.length) ? (
        <form className="dk-walkin" onSubmit={add}>
          <p className="dk-note" style={{ margin: 0 }}>{walkIn ? <><b>{k}</b> is not on {c.name}’s list. Add them as a walk-in.</> : <>Nobody on the list matches “{q.trim()}”. Type their email to add them.</>}</p>
          {walkIn ? (
            <div className="dk-walkin-row">
              <label className="sr-only" htmlFor="dk-door-n">Their name (optional)</label>
              <input id="dk-door-n" ref={nameIn} className="fm-i dd-field" placeholder="Name (optional)" autoComplete="off" maxLength={60} data-1p-ignore value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="fm-b is-go dd-key" disabled={adding === 'door'} aria-busy={adding === 'door'}>{adding === 'door' ? 'Adding…' : 'Add and check in'}</button>
            </div>
          ) : null}
        </form>
      ) : null}

      {!total && !k ? empty('Nobody is on the list yet', 'Sync from Luma on Guests, or type a walk-in’s email in the search to add them.') : null}

      {total ? (
        show === 'todo' ? todoPart
          : show === 'in' ? inPart
            : (
              <>
                <h3 className="dd-h3">To check in <span>{todoOpen}</span></h3>
                {todoPart || (k ? <p className="dk-note">Nobody still to check in matches.</p> : null)}
                <Collapsible className="dd-coll">
                  <CollapsibleTrigger className="dd-coll-t">
                    <span>In the room <span className="dd-n">{done.length}</span></span>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
                  </CollapsibleTrigger>
                  <CollapsiblePanel className="dd-coll-p">{inPart || <p className="dk-note">Nobody in the room matches.</p>}</CollapsiblePanel>
                </Collapsible>
              </>
            )
      ) : null}
    </section>
  );
}
