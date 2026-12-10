'use client';
/* Scouts: the people a host names in their place before the day (owner, 2026-12-07, from PR 18). A scout votes on the
   city page, from the minute scouts come in, and each of their votes counts more; they have no desk. About one for
   every ten on the guest list: a guide shown here, never a limit. Adding one emails them the city page. */
import { useId, useState, type FormEvent } from 'react';
import { type DeskAct, type DeskCity, type DeskHost, type DeskScout, type DeskState } from '@/lib/event/desk';
import { Status, toast, usePress, type Ask } from './parts';
import './lists.css';

export function Scouts({ s, c, act, ask }: { s: DeskState; c: DeskCity; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run, say } = usePress(act);
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [bad, setBad] = useState(false), fid = useId();
  const ev = s.events.find((e) => e.id === s.event);
  const weight = ev?.f.scoutWeight ?? 5, budget = ev?.f.scoutBudget ?? 10, from = ev?.f.scoutAt ?? 0;
  const listed = s.counts?.listed ?? 0, guide = Math.max(1, Math.round(listed / 10));
  const who = (j: DeskScout) => j.name || j.email;
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setBad(true); return say('add', 'Type the person’s email, like name@example.com.', true); }
    setBad(false);
    run('add', 'scout.add', { city: c.id, email, name }, () => {
      const t = (name.trim() || email.trim()) + ' is a scout in ' + c.name + '. They have an email with the city page.';
      setEmail(''); setName(''); return t;
    });
  };
  const remove = (j: DeskScout) => ask({
    title: 'Remove ' + who(j) + ' as a scout?', text: 'The votes they gave stay as they are. From now on they vote like anyone.', yes: 'Remove', danger: true,
    run: () => run('rm:' + j.id, 'scout.remove', { city: c.id, id: j.id }, () => { toast(who(j) + ' is no longer a scout'); return ''; }),
  });

  return (
    <section className="dk-sec" aria-labelledby="dk-scouts-h">
      <div className="dl-head">
        <h2 className="dk-h2" id="dk-scouts-h">Scouts<small>{s.scouts.length ? s.scouts.length + ' in ' + c.name : 'None yet'}</small></h2>
      </div>
      <p className="dk-hint dl-sub">
        Scouts vote on {c.name}’s city page from minute {from}, with {budget} votes each worth {weight}. They have no desk, and nobody in the room needs to know who they are.
        {listed ? ' About one for every 10 on the list: ' + guide + ' for the ' + listed + ' on it.' : ' About one for every 10 on the list.'}
      </p>

      <form className="dk-form" onSubmit={add} noValidate>
        <div className="dk-two">
          <div className="dk-f">
            <label className="dk-l" htmlFor="dk-sc-e">Email</label>
            <input id="dk-sc-e" className="fm-i" type="email" required autoComplete="off" spellCheck={false} data-1p-ignore value={email} aria-invalid={bad || undefined} aria-describedby={bad ? fid + '-e' : undefined}
              onChange={(e) => { setEmail(e.target.value); if (bad && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.target.value.trim())) setBad(false); }} />
            {bad ? <p className="dk-hint dl-err" id={fid + '-e'}>Type the person’s email, like name@example.com.</p> : null}
          </div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-sc-n">Name{' '}<small>Optional</small></label><input id="dk-sc-n" className="fm-i" type="text" autoComplete="off" maxLength={60} data-1p-ignore value={name} onChange={(e) => setName(e.target.value)} /></div>
        </div>
        <p className="dk-hint">They sign in with the Supabase account that uses this email.</p>
        <div className="dk-acts-row"><button type="submit" className="fm-b" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add a scout'}</button></div>
        {bad ? null : <Status said={said} k="add" />}
      </form>

      {s.scouts.length ? (
        <ul className="dk-list dl-list dl-gap" aria-label={s.scouts.length + ' scouts'}>
          {s.scouts.map((j) => (
            <li key={j.id} className="dl-g">
              <div className="dl-g-who">
                <b>{who(j)}</b>
                {j.name ? <span className="dl-g-mail">{j.email}</span> : null}
                <p className="dl-words">{j.signedIn ? <span className="is-on">Has signed in</span> : <span>Has not signed in yet</span>}</p>
                <Status said={said} k={'rm:' + j.id} />
              </div>
              <div className="dl-g-acts">
                <button type="button" className="dk-t" disabled={busy === 'rm:' + j.id} aria-busy={busy === 'rm:' + j.id} onClick={() => remove(j)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <div className="dk-empty dl-gap"><b>No scouts in {c.name} yet</b>Add one above. Supabase team members are scouts everywhere already.</div>}
    </section>
  );
}

/* Hosts: the people who run this place's desk, stage and check-in. A host adds and removes the others of their own place
   (owner, 2026-12-09); hosts of the whole event and the host's own row are an admin's to change. Adding one emails
   them the desk. */
export function Hosts({ s, c, act, ask }: { s: DeskState; c: DeskCity; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run, say } = usePress(act);
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [bad, setBad] = useState(false), fid = useId();
  const who = (h: DeskHost) => h.name || h.email;
  const ok = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!ok(email)) { setBad(true); return say('add', 'Type the person’s email, like name@example.com.', true); }
    setBad(false);
    run('add', 'host.add', { city: c.id, email, name }, () => {
      const t = (name.trim() || email.trim()) + ' hosts ' + c.name + ' now. They have an email with the desk.';
      setEmail(''); setName(''); return t;
    });
  };
  const remove = (h: DeskHost) => ask({
    title: 'Remove ' + who(h) + ' as a host?', text: 'They lose the desk, the stage remote and check-in for ' + c.name + '. Their own entry and votes stay.', yes: 'Remove', danger: true,
    run: () => run('rm:' + h.id, 'host.remove', { city: c.id, id: h.id }, () => { toast(who(h) + ' no longer hosts ' + c.name); return ''; }),
  });
  return (
    <section className="dk-sec" aria-labelledby="dk-hosts-h">
      <div className="dl-head">
        <h2 className="dk-h2" id="dk-hosts-h">Hosts<small>{s.hosts.length} in {c.name}</small></h2>
      </div>
      <p className="dk-hint dl-sub">Hosts run {c.name}’s desk, stage remote and check-in. Add the people running the room with you.</p>
      <form className="dk-form" onSubmit={add} noValidate>
        <div className="dk-two">
          <div className="dk-f">
            <label className="dk-l" htmlFor="dk-ho-e">Email</label>
            <input id="dk-ho-e" className="fm-i" type="email" required autoComplete="off" spellCheck={false} data-1p-ignore value={email} aria-invalid={bad || undefined} aria-describedby={bad ? fid + '-e' : undefined}
              onChange={(e) => { setEmail(e.target.value); if (bad && ok(e.target.value)) setBad(false); }} />
            {bad ? <p className="dk-hint dl-err" id={fid + '-e'}>Type the person’s email, like name@example.com.</p> : null}
          </div>
          <div className="dk-f"><label className="dk-l" htmlFor="dk-ho-n">Name{' '}<small>Optional</small></label><input id="dk-ho-n" className="fm-i" type="text" autoComplete="off" maxLength={60} data-1p-ignore value={name} onChange={(e) => setName(e.target.value)} /></div>
        </div>
        <p className="dk-hint">They sign in with the Supabase account that uses this email.</p>
        <div className="dk-acts-row"><button type="submit" className="fm-b" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add a host'}</button></div>
        {bad ? null : <Status said={said} k="add" />}
      </form>
      {s.hosts.length ? (
        <ul className="dk-list dl-list dl-gap" aria-label={s.hosts.length + ' hosts'}>
          {s.hosts.map((h) => (
            <li key={h.id} className="dl-g">
              <div className="dl-g-who">
                <b>{who(h)}{h.me ? ' (you)' : ''}</b>
                {h.name ? <span className="dl-g-mail">{h.email}</span> : null}
                <p className="dl-words">{h.wide ? <span>Hosts every place</span> : h.signedIn ? <span className="is-on">Has signed in</span> : <span>Has not signed in yet</span>}</p>
                <Status said={said} k={'rm:' + h.id} />
              </div>
              <div className="dl-g-acts">
                {h.wide || h.me ? null : <button type="button" className="dk-t" disabled={busy === 'rm:' + h.id} aria-busy={busy === 'rm:' + h.id} onClick={() => remove(h)}>Remove</button>}
              </div>
            </li>
          ))}
        </ul>
      ) : <div className="dk-empty dl-gap"><b>No hosts listed for {c.name}</b>Add one above.</div>}
    </section>
  );
}
