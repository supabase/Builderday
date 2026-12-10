'use client';
/* The desk: one screen for every role, drawn from a DeskState and acting through one act(). /desk feeds it /api/desk/state and POST /api/desk.

   Three levels, named in the header as a path (Events / the event / the place), each part a switcher:
   - Events: every event this person sees; a super admin makes new ones here.
   - An event: Overview (its places at a glance), Places, People, Format, Final, Switches, Log, for its
     admins; someone who sees all its places but runs none (a scout of the whole event) gets the Overview.
   - A place: Today, Guests, Entries, Stage, Check-in for its hosts (Today and Entries for a scout), and Place (its
     settings and clock) for the event's admins. An event with one place opens straight on it, with the event's own
     tabs after a rule. */
import { EVENT } from '@/lib/day-data';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { at } from '@/lib/routes';
import type { DeskAct, DeskState } from '@/lib/event/desk';
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu';
import { Announcer, Pick, Toasts, unsavedNow, useAsk } from './parts';
import { Today, useSecond, left } from './today';
import type { DeskCity } from '@/lib/event/desk';
import { Guests } from './guests';
import { Hosts, Scouts } from './scouts';
import { Entries } from './entries';
import { Deck } from './deck';
import { CheckIn } from './door';
import './desk.css';
import '@/components/forms/forms.css';

/* the screens only admins (and a scout of the whole event, for the Overview) open come in their own files, so a host's
   phone does not load them; the desk asks for them as soon as it shows someone who can open one (see below) */
const Place = dynamic(() => import('./admin').then((m) => m.Place));
const Log = dynamic(() => import('./admin').then((m) => m.Log));
const People = dynamic(() => import('./admin').then((m) => m.People));
const Switches = dynamic(() => import('./admin').then((m) => m.Switches));
const EventList = dynamic(() => import('./events').then((m) => m.EventList));
const Overview = dynamic(() => import('./event').then((m) => m.Overview));
const Places = dynamic(() => import('./event').then((m) => m.Places));
const FormatTab = dynamic(() => import('./event').then((m) => m.FormatTab));
const Final = dynamic(() => import('./event').then((m) => m.Final));
/* the tabs drawn by the screens above */
const LAZY = new Set(['place', 'log', 'people', 'switches', 'overview', 'places', 'format', 'final', 'events']);

type Tab = { id: string; label: string };
const HOST: Tab[] = [{ id: 'today', label: 'Today' }, { id: 'door', label: 'Check-in' }, { id: 'guests', label: 'Guests' }, { id: 'entries', label: 'Entries' }, { id: 'stage', label: 'Stage' }, { id: 'scouts', label: 'Hosts and scouts' }];
/* an admin who hosts nowhere sees a place's day and entries; scouts have no desk (2026-12-07) */
const ADMIN: Tab[] = [{ id: 'today', label: 'Today' }, { id: 'entries', label: 'Entries' }];

function tabsFor(s: DeskState): { place: Tab[]; event: Tab[] } {
  if (!s.event) return { place: [], event: [] };
  const ev = s.events.find((e) => e.id === s.event), many = (ev?.places ?? s.cities.length) > 1;
  const admin: Tab[] = s.can.admin ? [
    /* what the day needs most comes first, so it stays in view on a phone's tab row; setup after */
    ...(s.city && !many ? [] : [{ id: 'overview', label: 'Overview' }]),
    { id: 'switches', label: 'Switches' },
    /* the site's own event keeps its final with one place too: the internal run is a copy of the day */
    /* the final is run by its own people only (Final tab: the vote's ranking, the winners, who runs it) */
    ...(ev?.f.finalOn && (many || ev.id === EVENT.id) && s.can.pick ? [{ id: 'final', label: 'Final' }] : []),
    { id: 'places', label: 'Places' }, { id: 'people', label: 'People' }, { id: 'format', label: 'Format' }, { id: 'log', label: 'Log' },
  ] : s.overview.length ? [{ id: 'overview', label: 'Overview' }] : [];
  if (!s.city) return { place: [], event: admin };
  const place = (s.can.host ? HOST : s.can.admin ? ADMIN : []).concat(s.can.admin ? [{ id: 'place', label: 'Place' }] : []);
  /* inside a place of a bigger event, the event's tabs live one level up */
  return { place, event: many ? [] : admin };
}

export function Desk({ s, act, now, onGo, onTab, onSignOut, tab: tab0, live }: {
  s: DeskState; act: DeskAct; now: number; live?: { on: boolean; blip: number }; onGo: (event: string | null, city: string | null) => void | Promise<boolean>; onTab?: (tab: string) => void; onSignOut?: () => void; tab?: string;
}) {
  const { place, event } = useMemo(() => tabsFor(s), [s]);
  /* someone who can open those screens has them fetched now, so their first press shows the screen at once */
  const all = useMemo(() => place.concat(event), [place, event]);
  /* (scouts included: their Overview is one of these, and an unloaded screen showed the bare ground for a moment) */
  const seesMore = s.can.admin || s.overview.length > 0 || s.events.length > 1 || all.some((t) => LAZY.has(t.id));
  useEffect(() => { if (seesMore) { void import('./admin'); void import('./event'); void import('./events'); } }, [seesMore]);
  const [want, setTab] = useState(tab0 || ''), [was, setWas] = useState(tab0);
  if (was !== tab0) { setWas(tab0); if (tab0) setTab(tab0); }
  const tab = all.some((t) => t.id === want) ? want : all[0]?.id || '';
  const rowRef = useRef<HTMLDivElement>(null);
  /* the fades at the row's ends show only while there is more to scroll that way */
  const ends = () => { const el = rowRef.current; if (!el) return; el.dataset.l = el.scrollLeft > 2 ? '1' : ''; el.dataset.r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? '1' : ''; };
  /* another tab starts at its top, the way another page would; the first one keeps where a reload left it */
  const shownTab = useRef(tab);
  useEffect(() => { if (tab) onTab?.(tab); }, [tab, onTab]);
  useEffect(() => {
    if (!tab) return;
    if (shownTab.current && shownTab.current !== tab && window.scrollY > 0) window.scrollTo({ top: 0 });
    shownTab.current = tab;
    document.getElementById('dk-tab-' + tab)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); ends();
    /* the tab stays in the address, so a reload or coming back from the remote opens it again */
    const u = new URL(location.href); if (u.searchParams.get('tab') !== tab) { u.searchParams.set('tab', tab); history.replaceState(history.state, '', u); }
  }, [tab]);
  useEffect(() => { window.addEventListener('resize', ends); return () => window.removeEventListener('resize', ends); }, []);
  /* the head's height, for what pins itself under it (Check-in's count and search) */
  const headRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headRef.current; if (!el) return;
    const ro = new ResizeObserver(() => el.parentElement?.style.setProperty('--dk-head-h', el.offsetHeight + 'px'));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  /* where is being opened shows in the path while it loads */
  const [pend, setPend] = useState<{ event: string | null; city: string | null } | null>(null);
  const [seen, setSeen] = useState(s);
  if (seen !== s) { setSeen(s); setPend(null); }
  const { ask, node } = useAsk();
  /* after a move to another event or place, focus lands on the new screen, not on the page as a whole */
  const moved = useRef<{ event: string | null } | null>(null), mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (moved.current && moved.current.event === s.event) { moved.current = null; mainRef.current?.focus({ preventScroll: true }); }
  }, [s]);
  const [lost, setLost] = useState(false);
  /* a form with unsaved edits asks first; nothing is thrown away without a yes */
  const guard = (then: () => void) => {
    const n = unsavedNow();
    if (!n) return then();
    ask({ title: 'Leave without saving?', text: 'Your changes to ' + n + ' are not saved yet. They are lost if you leave.', yes: 'Leave without saving', danger: true, run: then });
  };
  const toTab = (id: string) => { if (id !== tab) guard(() => setTab(id)); };
  const go = (ev: string | null, city: string | null, t?: string) => guard(() => goNow(ev, city, t));
  const goNow = (ev: string | null, city: string | null, t?: string) => {
    moved.current = { event: ev };
    setPend({ event: ev, city }); setLost(false);
    Promise.resolve(onGo(ev, city)).then((okay) => { if (okay === false) { moved.current = null; setPend(null); setLost(true); } });
    if (t) setTab(t);
  };
  const ev = s.events.find((e) => e.id === s.event) || null;
  const c = s.cities.find((x) => x.id === s.city) || null;
  const role = ev ? ev.mine : s.me.super ? 'Super admin' : '';
  const shownEvent = pend ? pend.event : s.event, shownCity = pend ? pend.city : s.city;
  const seesAll = s.can.admin || s.overview.length > 0;
  const wide = s.can.admin || !s.event;
  const label = (all.find((t) => t.id === tab)?.label || '') + (c ? ' · ' + c.name : ev ? ' · ' + ev.short : '');

  const screen = (
    !s.event ? <EventList s={s} now={now} act={act} open={(id, t) => go(id, null, t)} />
          : (
            <>
              <h1 className="sr-only">{label}</h1>
              {tab === 'overview' ? <Overview s={s} now={now} act={act} ask={ask} open={(id) => go(s.event, id, 'today')} />
                : tab === 'places' ? <Places s={s} now={now} act={act} ask={ask} open={(id) => go(s.event, id, 'place')} />
                  : tab === 'people' ? <People s={s} act={act} ask={ask} />
                    : tab === 'format' ? <FormatTab s={s} act={act} ask={ask} />
                      : tab === 'final' ? <Final s={s} now={now} act={act} ask={ask} />
                        : tab === 'switches' ? <Switches s={s} c={c} act={act} ask={ask} />
                            : tab === 'log' ? <Log s={s} now={now} act={act} />
                              : !c ? <p className="dk-p">{s.cities.length ? 'Choose a place above.' : 'This event has no places yet.'}</p>
                                : tab === 'today' ? <Today s={s} c={c} now={now} act={act} ask={ask} go={toTab} />
                                  : tab === 'guests' ? <Guests s={s} c={c} now={now} act={act} ask={ask} />
                                  : tab === 'scouts' ? <><Hosts s={s} c={c} act={act} ask={ask} /><Scouts s={s} c={c} act={act} ask={ask} /></>
                                    : tab === 'entries' ? <Entries s={s} c={c} now={now} act={act} />
                                      : tab === 'stage' ? <Deck s={s} c={c} act={act} ask={ask} />
                                        : tab === 'door' ? <CheckIn s={s} c={c} now={now} act={act} />
                                          : tab === 'place' ? <Place s={s} c={c} now={now} act={act} ask={ask} /> : null}
            </>
          )
  );
  const inner = (
    <>
      <header className="dk-head" ref={headRef}>
        <nav className="dk-bar dk-nav" aria-label="Where you are on the desk">
          {/* the path scrolls on its own; the clock, the votes, the live mark and the account stay in view at the right */}
          <div className="dk-path">
          {s.events.length > 1 ? (
            <button type="button" className="dk-crumb" aria-current={!s.event ? 'page' : undefined} onClick={() => go(null, null)}>Events</button>
          ) : <span className="dk-crumb is-still">Desk</span>}
          {ev ? (
            <>
              <span className="dk-sep" aria-hidden="true">/</span>
              {s.events.length > 1 ? (
                <span className="dk-pick">
                  <Pick id="dk-ev" label="Event" value={shownEvent || ''} onPick={(v) => go(v, null)}
                    items={s.events.filter((x) => !x.archived || x.id === s.event).map((x) => ({ value: x.id, label: x.short }))} />
                </span>
              ) : <span className="dk-crumb is-still">{ev.short}</span>}
            </>
          ) : null}
          {ev && (s.cities.length > 1 || (c && seesAll && ev.places > 1)) ? (
            <>
              <span className="dk-sep" aria-hidden="true">/</span>
              <span className="dk-pick">
                <Pick id="dk-city" label="Place" value={shownCity || ''} onPick={(v) => go(s.event, v || null)}
                  items={(seesAll ? [{ value: '', label: 'Every place' }] : []).concat(s.cities.map((x) => ({ value: x.id, label: x.name })))} />
              </span>
            </>
          ) : c && ev && ev.places > 1 ? <><span className="dk-sep" aria-hidden="true">/</span><span className="dk-crumb is-still">{c.name}</span></> : null}
          </div>
          {c ? <HeadClock c={c} now={now} /> : null}
          {c && s.scouting && 'budget' in s.scouting ? (
            <span className="dk-hvotes" data-out={s.scouting.budget - s.scouting.used <= 0 ? '' : undefined} aria-label={(s.scouting.budget - s.scouting.used) + ' of your ' + s.scouting.budget + ' scout votes left in ' + c.name}>
              <b>{Math.max(0, s.scouting.budget - s.scouting.used)}</b><span>/{s.scouting.budget} votes left</span>
            </span>
          ) : null}
          {live ? <LiveMark on={live.on} blip={live.blip} /> : null}
          {s.can.test ? <TestRunKey /> : null}
          <Account name={s.me.name || ''} email={s.me.email} role={role} onSignOut={onSignOut} />
        </nav>
        {lost ? <p className="dk-status is-error dk-lost" role="alert">That could not be opened. Check the connection and try again.</p> : null}
        {all.length ? (
          <TabsList className="dk-tabs" aria-label={c ? c.name : ev ? ev.short : 'Desk'} ref={rowRef} onScroll={ends}>
            {place.map((t) => <TabsTab key={t.id} value={t.id} id={'dk-tab-' + t.id} className="dk-tab">{t.label}</TabsTab>)}
            {place.length && event.length ? <span className="dk-tabgap" aria-hidden="true" /> : null}
            {event.map((t) => <TabsTab key={t.id} value={t.id} id={'dk-tab-' + t.id} className="dk-tab">{t.label}</TabsTab>)}
            <TabsIndicator className="dk-tab-ind" />
          </TabsList>
        ) : null}
      </header>
      <main ref={mainRef} key={(s.event || 'events') + ':' + (c?.id || '')} className="dk-main" tabIndex={-1} aria-busy={pend ? true : undefined}>
        {all.length ? all.map((t) => <TabsPanel key={t.id} value={t.id} className="dk-panel">{t.id === tab ? screen : null}</TabsPanel>) : screen}
      </main>
    </>
  );

  return (
    <div className={'dk' + (wide ? ' is-wide' : '')}>
      {all.length ? <Tabs value={tab} activation="manual" onValueChange={(v) => { if (typeof v === 'string') toTab(v); }} className="dk-tabroot">{inner}</Tabs> : inner}
      <Toasts />
      {node}
      <Announcer />
    </div>
  );
}

/* the live mark in the head: green "Live" while the desk hears changes as they happen (a ring each time one lands),
   amber "Every 10 s" while it falls back to reading on a timer */
function LiveMark({ on, blip }: { on: boolean; blip: number }) {
  return (
    <span className="dk-live" data-on={on ? '' : undefined} key={blip} data-blip={blip ? '' : undefined} title={on ? 'Changes show here as they happen' : 'Not connected live: reading again every 10 seconds'}>
      <i aria-hidden="true" /><span className="dk-live-t">{on ? 'Live' : 'Every 10 s'}</span>
    </span>
  );
}

/* the way into the test run (lib/test-run.ts): a copy of the day where a host or admin can be a builder, a voter or a
   scout, move the clock and run the stage. Opens in a new tab, signed in as them. The tab is opened at the press (a tab
   opened after the answer would be blocked as a pop-up) and sent on once the ticket arrives. */
function TestRunKey() {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const go = async () => {
    const tab = window.open('', '_blank');
    setState('busy');
    try {
      const r = await fetch(at('/api/test/ticket'), { method: 'POST' });
      const j = await r.json().catch(() => ({})) as { url?: string };
      if (!r.ok || !j.url) throw new Error();
      if (tab) { tab.opener = null; tab.location.href = j.url; } else location.href = j.url;
      setState('idle');
    } catch { tab?.close(); setState('error'); }
  };
  return (
    <button type="button" className="dk-testrun" onClick={go} disabled={state === 'busy'} title="A copy of the day to try every part of it: nothing there is real">
      <span aria-live="polite">{state === 'busy' ? 'Opening…' : state === 'error' ? 'Did not open: try again' : 'Test run'}</span>
    </button>
  );
}

/* who is signed in, and the way out, in the head instead of at the foot of a long page */
function Account({ name, email, role, onSignOut }: { name: string; email: string; role: string; onSignOut?: () => void }) {
  const first = (name || email).trim().charAt(0).toUpperCase() || '?';
  return (
    <Menu>
      <MenuTrigger className="dk-acct-t" aria-label={'Account: ' + (name || email)}><span aria-hidden="true">{first}</span></MenuTrigger>
      <MenuContent className="dk-menu dk-acct">
        <div className="dk-acct-who"><b>{name || email}</b>{name ? <span>{email}</span> : null}{role ? <span>{role}</span> : null}</div>
        {onSignOut ? <><MenuSeparator className="dk-msep" /><MenuItem className="dk-mi" onSelect={onSignOut}>Sign out of the desk</MenuItem></> : null}
      </MenuContent>
    </Menu>
  );
}

/* the place's clock in the head, on every tab: what is running and how long it has left, to the second */
function HeadClock({ c, now: now0 }: { c: DeskCity; now: number }) {
  const now = useSecond(now0);
  const t = c.buildStart == null
    ? (c.planned > now ? { word: 'Starts in', time: left(c.planned - now), state: 'wait' } : { word: 'Not started', time: '', state: 'wait' })
    : now < (c.buildEnd ?? 0) ? { word: 'Building', time: left(c.buildEnd! - now) + ' left', state: 'on' }
      : now < (c.voteEnd ?? 0) ? { word: 'Voting', time: left(c.voteEnd! - now) + ' left', state: 'on' }
        : { word: 'Closed', time: '', state: 'off' };
  return (
    <span className="dk-hclock" data-state={t.state} role="timer" aria-label={t.word + (t.time ? ', ' + t.time : '')}>
      <span className="dk-hclock-w">{t.word}</span>{t.time ? <b>{t.time}</b> : null}
    </span>
  );
}
