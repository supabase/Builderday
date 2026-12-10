'use client';
/* Today: the clock first (where the city is in its day and what comes next), then the one next thing, the open tasks,
   and the counts in the order that matters for the moment. */
import { useEffect, useState } from 'react';
import { clockText, nextThing, phaseLine, type DayWords, type DeskAct, type DeskCity, type DeskState } from '@/lib/event/desk';
import { BUILDER_DAY, hasVotes } from '@/lib/event/format';
import { EVENT } from '@/lib/day-data';
import { IconGo, IconOut, Status, usePress, type Ask } from './parts';
import { at } from '@/lib/routes';
import { waiting } from '@/lib/event/checks';
import './day.css';

/* a second hand for the countdown, held while the tab is hidden; the desk's own clock ticks slower */
export function useSecond(now: number) {
  const [t, setT] = useState(now);
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') setT(Date.now()); };
    tick();
    const iv = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return Math.max(t, now);
}
/* 41:05 or 1:20:05 */
export function left(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? h + ':' + p(m) + ':' + p(x) : p(m) + ':' + p(x);
}
/* a span for the big countdown, with its units so it never reads as a clock: 1 h 05 min, 12 min 07 s */
function span(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? h + ' h ' + p(m) + ' min' : m + ' min ' + p(x) + ' s';
}
function inWords(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'under a minute';
  if (m < 60) return m + ' minute' + (m === 1 ? '' : 's');
  const h = Math.floor(m / 60), r = m % 60;
  return h + ' h' + (r ? ' ' + r + ' min' : '');
}

export function Today({ s, c, now: now0, act, ask, go }: { s: DeskState; c: DeskCity; now: number; act: DeskAct; ask: (a: Ask) => void; go: (tab: string) => void }) {
  const { busy, said, run } = usePress(act);
  const now = useSecond(now0);
  const ev = s.events.find((x) => x.id === s.event), f = ev?.f || BUILDER_DAY, ours = s.event === EVENT.id;
  const many = (ev?.places ?? 1) > 1, final = f.finalOn && many;
  const words: DayWords = { vote: f.decide === 'scouts' ? 'Scouting' : 'Voting', top: final ? 'the top ' + f.finalists : f.decide === 'votes' ? 'the winner' : 'the result', final, show: f.showAt, scout: f.scoutAt ?? f.publicAt };
  const ph = phaseLine(c, now, words), next = nextThing(c, now, words);
  const host = s.can.host;
  const listed = s.counts?.listed ?? s.guests.length, inRoom = s.counts?.inRoom ?? s.guests.filter((g) => g.inRoom).length;
  const toCheck = s.entries.filter((e) => !e.hidden && e.check && waiting(e.check.standing)).length;

  const start = () => ask({
      title: 'Start the clock for ' + c.name + '?',
      text: 'Building runs ' + c.buildMin + ' minutes from now and Submit appears on every phone in the room at once. This cannot be undone.',
      yes: 'Start building', danger: true, run: () => run('next', 'clock.start', { city: c.id }, () => 'The clock is running. Building ends in ' + c.buildMin + ' minutes.'),
  });
  const press = () => {
    if (next.key === 'door') return go('door');
    if (next.key === 'start') return start();
  };
  const add5 = () => ask({
    title: 'Add 5 minutes to building in ' + c.name + '?',
    text: 'Building then ends at ' + clockText((c.buildEnd ?? now) + 5 * 60000, c.offset) + ', and ' + words.vote.toLowerCase() + ' moves with it. Minutes cannot be taken back off. Hosts can add 15 minutes in all.',
    yes: 'Add 5 minutes', run: () => run('add5', 'clock.add', { city: c.id, what: 'build', mins: 5 }, () => 'Five minutes added. Building ends at ' + clockText((c.buildEnd ?? now) + 5 * 60000, c.offset) + '.'),
  });
  const remote = at('/desk/' + c.id + '/remote');
  const said0 = (k: string) => (said && said.key === k ? <Status said={said} k={k} /> : null);

  /* the clock: what it counts down to, and the 90 minutes as a bar with the minute the counts show */
  const started = c.buildStart != null, building = started && now < (c.buildEnd ?? 0);
  const voting = started && !building && now < (c.voteEnd ?? 0);
  const showAt = started && words.show ? c.buildStart! + words.show * 60000 : null;
  const scoutAt = started && words.scout ? c.buildStart! + words.scout * 60000 : null;
  /* the big figure is never a time of day (the place's clock is beside it): a span with its units, or a word */
  const clock = !started
    ? now < c.planned
      ? { big: span(c.planned - now), what: 'until building starts at ' + clockText(c.planned, c.offset) }
      : { big: 'Not started', what: 'Planned for ' + clockText(c.planned, c.offset) + '. Start when the room is ready.' }
    : building ? { big: span(c.buildEnd! - now), what: 'left to build. Closes at ' + clockText(c.buildEnd!, c.offset) }
      : voting ? { big: span(c.voteEnd! - now), what: 'left to vote. Closes at ' + clockText(c.voteEnd!, c.offset) }
        : { big: 'Closed', what: words.vote + ' closed at ' + clockText(c.voteEnd ?? c.buildEnd ?? now, c.offset) + '.' };
  const total = started ? Math.max(c.voteEnd ?? 0, c.buildEnd ?? 0) - c.buildStart! : 0;
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - c.buildStart!) / total) * 100));
  const mark = showAt ?? scoutAt;
  const markWord = mark == null ? '' : showAt && scoutAt === showAt ? 'counts show, scouts vote' : showAt ? 'counts show' : 'scouts vote';

  const counts = s.counts;
  const cell = (key: string) => {
    if (!counts) return null;
    if (key === 'listed') return <div className="dk-cell" key={key}><dt>On the list</dt><dd>{counts.listed}</dd></div>;
    if (key === 'signed') return <div className="dk-cell" key={key}><dt>Signed in</dt><dd>{counts.signedIn}</dd></div>;
    if (key === 'editors') return counts.editors != null ? <div className="dk-cell" key={key}><dt>Editors connected</dt><dd>{counts.editors}</dd></div> : null;
    if (key === 'in') return <div className="dk-cell" key={key}><dt>In the room</dt><dd>{counts.inRoom}<small className="dd-of"> of {counts.listed}</small></dd></div>;
    if (key === 'entries') return <div className="dk-cell" key={key}><dt>Entries</dt><dd>{counts.entries}</dd></div>;
    if (key === 'votes') return hasVotes(f) ? <div className="dk-cell" key={key}><dt>Votes</dt><dd>{counts.votes}{counts.scout ? <small className="dd-sub">{counts.scout} from scouts</small> : null}</dd></div> : null;
    return null;
  };
  const order = started ? ['in', 'entries', 'votes', 'listed', 'signed', 'editors'] : ['listed', 'signed', 'editors', 'in', 'entries', 'votes'];

  return (
    <>
      <section className="dk-sec dd-today" aria-labelledby="dk-today">
        <h2 className="sr-only" id="dk-today">Today in {c.name}</h2>
        <div className="dd-hero" data-phase={building ? 'build' : voting ? 'vote' : started ? 'closed' : 'before'}>
          <p className="dd-phase"><span className="dd-dot" aria-hidden="true" />{clock.big === ph.word ? null : ph.word}<span className="dd-now">{c.name} {clockText(now, c.offset)}</span></p>
          <p className="dd-clock"><span className="dd-big" role="timer" aria-live="off" suppressHydrationWarning>{clock.big}</span><span className="dd-what">{clock.what}</span></p>
          {started && total > 0 ? (
            <div className="dd-track">
              <div className="dd-bar" aria-hidden="true">
                <i style={{ transform: 'scaleX(' + pct(now) / 100 + ')' }} suppressHydrationWarning />
                {mark != null ? <b style={{ left: pct(mark) + '%' }} data-past={now >= mark ? '' : undefined} /> : null}
              </div>
              <div className="dd-ticks">
                <span>{clockText(c.buildStart!, c.offset)} start</span>
                {mark != null ? <span className="dd-mark" style={{ left: pct(mark) + '%' }} data-past={now >= mark ? '' : undefined}>{clockText(mark, c.offset)}<span className="dd-mark-w"> {markWord}</span></span> : null}
                <span>{clockText(c.buildStart! + total, c.offset)} close</span>
              </div>
            </div>
          ) : null}
          {started && mark != null && building ? (
            <p className="dd-moment">{now < mark ? <>In {inWords(mark - now)}, at minute {Math.round((mark - c.buildStart!) / 60000)}: the {markWord}.</> : <>Since {clockText(mark, c.offset)}: the {markWord}.</>}</p>
          ) : (!started && now < c.planned) || voting ? <p className="dk-p dd-line">{ph.line}</p> : null}
        </div>

        {host ? (
          <div className="dd-next">
            {next.key === 'rank' || next.key === 'top3' ? (
              <a className="dk-key" href={remote}>{next.label}<IconGo /></a>
            ) : next.key === 'door' ? (
              <>
                <button type="button" className="dk-key" onClick={press}>
                  <span className="dd-keyw">Go to Check-in<small>{inRoom} of {listed} in the room</small></span><IconGo />
                </button>
                {/* earlier than planned (a rehearsal, a room that is ready): the same confirm as at the time */}
                <button type="button" className="dk-t dd-early" onClick={start} disabled={busy === 'next'}>Start building now</button>
              </>
            ) : next.key === 'start' ? (
              <button type="button" className="dk-key" onClick={press} disabled={busy === 'next'} aria-busy={busy === 'next'}>
                {busy === 'next' ? 'One moment…' : next.label}<IconGo />
              </button>
            ) : null}
            {next.key === 'add5' ? (
              <div className="dd-add">
                <button type="button" className="fm-b" onClick={add5} disabled={busy === 'add5'} aria-busy={busy === 'add5'} aria-describedby="dd-add-h">{busy === 'add5' ? 'Adding…' : 'Add 5 minutes'}</button>
                <p className="dk-hint" id="dd-add-h">{next.hint}</p>
              </div>
            ) : <p className="dk-note">{next.hint}</p>}
            {said0('next')}{said0('add5')}
          </div>
        ) : s.can.scout ? (
          <div className="dd-next">
            <button type="button" className="dk-key is-plain" onClick={() => go('entries')}>Scout the entries<IconGo /></button>
            <p className="dk-note">{f.scouting === 'scores' ? 'Score every project 1 to 5 on each criterion, under Entries.' : f.decide === 'both' ? `Vote on the city page with the Vote key, like everyone. Each of your votes counts ${f.scoutWeight}.` : 'Your votes are under Entries: several on one project if it earns them.'} Flags on entries are there too.</p>
          </div>
        ) : null}

        {toCheck && host ? (
          <div className="dd-tasks" role="group" aria-labelledby="dd-tasks-h">
            <h3 className="dd-tasks-h" id="dd-tasks-h">To do</h3>
            <ul>
              <li>
                <span><b>{toCheck}</b> {toCheck === 1 ? 'entry' : 'entries'} to check in the room</span>
                <button type="button" className="dk-t dd-go" onClick={() => go('entries')}>Open Entries<IconGo /></button>
              </li>
            </ul>
          </div>
        ) : null}

        {host ? (
          <>
            {/* the two ways to run the stage, each with when to pick it */}
            <div className="dd-tasks dd-ways" role="group" aria-labelledby="dd-ways-h">
              <h3 className="dd-tasks-h" id="dd-ways-h">Run the stage</h3>
              <ul>
                <li>
                  <span><b>From your laptop</b> plugged into the projector. You press and drag on the stage itself; a window on the projector shows it, in step. Best for the tour.</span>
                  <a className="dk-t dd-go" href={at('/city/' + c.id + '/stage?remote')} target="_blank" rel="noreferrer">Open it here<IconOut /></a>
                </li>
                <li>
                  <span><b>From your phone</b>, when another computer feeds the projector or you want to walk around. Open the stage on that computer, the remote on your phone.</span>
                  <span className="dd-ways-two">
                    <a className="dk-t dd-go" href={at('/city/' + c.id + '/stage')} target="_blank" rel="noreferrer">The stage<IconOut /></a>
                    <a className="dk-t dd-go" href={remote}>The remote<IconGo /></a>
                  </span>
                </li>
              </ul>
            </div>
            <nav className="dk-links dd-links" aria-label="More for the day">
              {ours ? <a className="dk-t" href={at('/city/' + c.id)} target="_blank" rel="noreferrer">Open the city page<IconOut /></a> : null}
              <a className="dk-t" href={at('/desk/poster?city=' + c.id)}>Print the door poster</a>
            </nav>
          </>
        ) : null}
      </section>
      {counts ? (
        <section className="dk-sec" aria-labelledby="dk-counts">
          <h2 className="dk-h2" id="dk-counts">{c.name} so far</h2>
          <dl className="dk-cells" data-n={(counts.editors != null ? 6 : 5) - (hasVotes(f) ? 0 : 1)}>
            {order.map(cell)}
          </dl>
        </section>
      ) : null}
    </>
  );
}
