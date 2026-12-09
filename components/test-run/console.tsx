'use client';
/* The test run's console (app/try): be someone, move the clock, fill the place, reset it, open its pages. Every press
   goes to /api/try and answers with the place as it now is. Being someone else signs this browser in as them, so the
   page reloads after it. */
import { useState } from 'react';
import { at } from '@/lib/routes';
import { AS_LABEL, JUMPS, TEST_EVENT, tellTabs, type AsWho } from '@/lib/test-run';
import type { PlaceState } from '@/lib/server/test-run';

const WHO: { as: AsWho; line: string }[] = [
  { as: 'me', line: 'The desk, the stage and the remote: check people in, start the clock, run the deck, set the places.' },
  { as: 'builder', line: 'On the list. Once checked in, submits a project from the city page or the editor.' },
  { as: 'voter', line: 'Anyone with a Supabase account: votes and reacts on the city page.' },
  { as: 'scout', line: 'A scout for this place: votes like everyone, and each vote counts 5.' },
  { as: 'none', line: 'Signed out, like a visitor from a link: sees the pages, and is asked to sign in to vote.' },
];

export function Console({ me, places, city, as, asCity, state: first }: {
  me: { name: string; email: string }; places: { id: string; name: string }[]; city: string; as: AsWho; asCity: string; state: PlaceState;
}) {
  const [s, setS] = useState(first);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [sure, setSure] = useState(false);

  async function send(key: string, payload: Record<string, unknown>, done?: string) {
    setBusy(key); setMsg(null);
    try {
      const r = await fetch(at('/api/try'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city, ...payload }) });
      const j = await r.json().catch(() => ({})) as { state?: PlaceState; error?: string };
      if (!r.ok || !j.state) { setMsg({ text: j.error || 'That did not work. Try again.', bad: true }); return false; }
      setS(j.state);
      tellTabs({ kind: payload.do === 'be' ? 'who' : 'data', city });
      if (done) setMsg({ text: done });
      return true;
    } catch { setMsg({ text: 'No connection. Try again.', bad: true }); return false; }
    finally { setBusy(null); }
  }
  const beAs = async (who: AsWho) => {
    /* no account: end this browser's sign-in first, as Sign out does */
    if (who === 'none') { setBusy('be:none'); await fetch(at('/api/auth/out'), { method: 'POST' }).catch(() => null); }
    if (await send('be:' + who, { do: 'be', as: who })) location.reload();
  };

  const open = (path: string) => at(path);
  const place = places.find((p) => p.id === city)?.name || city;
  const clockLine = s.minute == null ? 'Doors: building has not started.' : s.closed ? 'Closed: building and voting are over.' : 'Minute ' + s.minute + ' of 90' + (s.minute < 60 ? ': counts hidden until 60.' : ': counts showing, scouts voting.');
  const links: { label: string; href: string; say: string }[] = [
    { label: 'City page', href: open('/city/' + city), say: 'What builders and voters see' },
    { label: 'Stage', href: open('/city/' + city + '/stage?remote'), say: 'The wall with its remote beside it' },
    { label: 'Remote', href: open('/desk/' + city + '/remote'), say: 'The phone that drives the stage' },
    { label: 'Desk', href: open('/desk?event=' + TEST_EVENT + '&city=' + city), say: 'Check-in, entries, the clock, the deck' },
    { label: 'Home', href: open('/'), say: 'The day home, every test place' },
  ];

  return (
    <main className="tr">
      <header className="tr-head">
        <div>
          <p className="tr-kicker">Test run</p>
          <h1 className="tr-h1">{place}</h1>
          <p className="tr-p">Nothing here is real: no emails go out, and nothing shows on Builder Day. Signed in from the desk as {me.name}.</p>
        </div>
        {places.length > 1 ? (
          <label className="tr-pick">
            <span>Test place</span>
            <select value={city} onChange={(e) => { location.href = at('/try?city=' + encodeURIComponent(e.target.value)); }}>
              {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        ) : null}
      </header>

      <p className={'tr-msg' + (msg?.bad ? ' is-bad' : '')} role="status" aria-live="polite">{msg?.text || ''}</p>

      <section className="tr-sec" aria-labelledby="tr-who">
        <h2 id="tr-who" className="tr-h2">Be someone</h2>
        <p className="tr-p">This browser signs in as them. Open the pages below after switching.</p>
        <div className="tr-who">
          {WHO.map((w) => {
            const on = as === w.as && (w.as === 'me' || asCity === city);
            return (
              <button key={w.as} type="button" className="tr-card" aria-pressed={on} disabled={!!busy} onClick={() => beAs(w.as)}>
                <b>{AS_LABEL[w.as]}{on ? <span className="tr-now">Now</span> : null}</b>
                <span>{busy === 'be:' + w.as ? 'Signing in…' : w.line}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="tr-sec" aria-labelledby="tr-clock">
        <h2 id="tr-clock" className="tr-h2">Clock</h2>
        <p className="tr-p">{clockLine} Jump to a moment; every page follows within a few seconds.</p>
        <div className="tr-keys">
          <button type="button" className="tr-key" disabled={!!busy} onClick={() => send('clock', { do: 'clock', at: null }, 'Back to the doors.')}>Doors</button>
          {JUMPS.map((j) => (
            <button key={j.m} type="button" className="tr-key" disabled={!!busy} onClick={() => send('clock', { do: 'clock', at: j.m }, j.m === 90 ? 'Closed.' : 'Now at minute ' + j.m + '.')}>{j.say}</button>
          ))}
        </div>
      </section>

      <section className="tr-sec" aria-labelledby="tr-fill">
        <h2 id="tr-fill" className="tr-h2">Projects and votes</h2>
        <p className="tr-p">{s.entries} {s.entries === 1 ? 'project' : 'projects'}, {s.votes} {s.votes === 1 ? 'vote' : 'votes'}. {s.listed} on the list, {s.checkedIn} checked in.</p>
        <div className="tr-keys">
          <button type="button" className="tr-key is-main" disabled={!!busy} onClick={() => send('fill', { do: 'fill', n: 8 }, 'Added sample projects and votes.')}>{busy === 'fill' ? 'Adding…' : 'Add 8 sample projects with votes'}</button>
          {sure ? (
            <>
              <button type="button" className="tr-key is-bad" disabled={!!busy} onClick={async () => { setSure(false); await send('reset', { do: 'reset' }, 'The place is empty again, the clock at the doors.'); }}>Yes, empty {place}</button>
              <button type="button" className="tr-key" onClick={() => setSure(false)}>Keep it</button>
            </>
          ) : <button type="button" className="tr-key" disabled={!!busy} onClick={() => setSure(true)}>Reset this place</button>}
        </div>
        <p className="tr-note">Sample projects start the clock at minute 40 if it has not started. Reset removes every project, vote and person on the list here, and puts the clock and the stage back to the doors.</p>
      </section>

      <section className="tr-sec" aria-labelledby="tr-builder">
        <h2 id="tr-builder" className="tr-h2">Your test builder</h2>
        <p className="tr-p">
          {s.builderIn == null ? 'Not on this place’s list yet: be the builder once to put them on it.' : s.builderIn ? 'On the list and checked in: they can submit.' : 'On the list, not checked in: Submit stays shut until a host checks them in.'}
          {s.builderEntry ? (s.builderHeld ? ' Their project is waiting for a host: Show it from the desk’s Entries.' : ' Their project is in.') : ''}
        </p>
        <div className="tr-keys">
          {s.builderIn === false ? <button type="button" className="tr-key" disabled={!!busy} onClick={() => send('in', { do: 'checkin', on: true }, 'Checked in.')}>Check them in</button> : null}
          {s.builderIn ? <button type="button" className="tr-key" disabled={!!busy} onClick={() => send('in', { do: 'checkin', on: false }, 'Checked out.')}>Check them out</button> : null}
          <button type="button" className="tr-key" disabled={!!busy} onClick={() => send('pf', { do: 'project', fault: true }, 'Their project is in, held: a host has to look at it.')}>{busy === 'pf' ? 'Adding…' : 'Give them a project with a fault'}</button>
          <button type="button" className="tr-key" disabled={!!busy} onClick={() => send('pc', { do: 'project', fault: false }, 'Their project is in and on the list.')}>{busy === 'pc' ? 'Adding…' : 'Give them a project with no fault'}</button>
          {s.builderEntry && !s.builderHeld ? <a className="tr-key" href={open('/city/' + city + '/p/' + encodeURIComponent(s.builderEntry))} target="_blank" rel="noopener noreferrer">Their project</a> : null}
        </div>
        <p className="tr-note">Both projects are Launch Week’s page, with its real screenshot and scroll video, as if the builder had submitted it. With a fault, the checks found commits from before the start: it waits off the list until a host clears it on the desk, and the builder’s sheet says why. Each press replaces their project. To try the real check-in, be yourself and use the desk’s Check-in tab.</p>
      </section>

      <section className="tr-sec" aria-labelledby="tr-open">
        <h2 id="tr-open" className="tr-h2">Open</h2>
        <ul className="tr-links">
          {links.map((l) => (
            <li key={l.label}><a href={l.href} target="_blank" rel="noopener noreferrer"><b>{l.label}</b><span>{l.say}</span><i aria-hidden="true">↗</i></a></li>
          ))}
        </ul>
      </section>

      <section className="tr-sec" aria-labelledby="tr-path">
        <h2 id="tr-path" className="tr-h2">A full run in ten minutes</h2>
        <ol className="tr-steps">
          <li>As yourself, open the Stage on a screen and the Remote on your phone.</li>
          <li>Be the builder, then as yourself check them in on the desk’s Check-in tab.</li>
          <li>Press Start (here or on the desk) and step the deck from the remote.</li>
          <li>Be the builder and submit a real project from the city page.</li>
          <li>Add sample projects, then be the voter and vote.</li>
          <li>Be the scout and vote: each of your votes counts 5. Jump to 60 and the counts show.</li>
          <li>Close, then as yourself set 1st, 2nd and 3rd on the desk’s Entries and call them up on the stage.</li>
        </ol>
      </section>
    </main>
  );
}
