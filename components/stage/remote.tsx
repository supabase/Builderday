'use client';
import { useEffect, useRef, useState } from 'react';
import { REVEAL_ORDER, TOP3_STEPS, nextWords, stepsOf, visible } from '@/lib/stage/deck';
import { started } from '@/lib/stage/act';
import type { StageDriver } from '@/lib/stage/driver';
import { BOARD_VIEWS, LIVE_VIEWS, type StageAction } from '@/lib/stage/types';
import { PICK_HOLD } from './v3/live';
import { clampStage, isCover, type StageCfg } from '@/lib/stage/config';
import savedStage from '@/saved/stage.config.json';
import { placeTime } from '@/lib/stage/rows';
import { BD_WALL, hasVote, type WallEvent } from '@/lib/stage/event';
import { EVENT } from '@/lib/day-data';
import { mmss, talkLeft, talkText } from './parts';
import { at } from '@/lib/routes';
import { useAwake, useSecond, useSnap } from './use';
import './remote.css';

/* The remote: the host's phone, for a thumb, in the dark, held by someone who is talking. The lower part of the
   screen is Next, one key; Back sits above it, smaller. At the top: the scene, the step, what the next press does in words, the notes, the city's time and the time left. Under that the keys that
   belong to the scene, then Blank, QR and the list of scenes. Start building and Close voting ask once; nothing else
   asks. When the link is down every key is off and the remote says so, so a press is never lost without a word. Keys
   are never animated: each press is a cut on the wall. A pressed key darkens for as long as the thumb is on it. */

type Ctl = { label: string; a: StageAction; on?: boolean; pri?: boolean; off?: boolean; time?: string };

const SAVED_DIR = clampStage(savedStage as Partial<StageCfg>).dir;

/* an entry the host can put in the spotlight */
export type PickEntry = { id: string; name: string; by: string; at: number };
/* one of the top 3, for the host to prepare before calling them up: place 1 to 3 once the hosts set it, else null */
export type TopEntry = { id: string; name: string; by: string; url: string; picture: string | null; place: number | null };

export function StageRemote({ driver, name, first, event = BD_WALL, boards = isCover(SAVED_DIR), entries = null, top = null }: { driver: StageDriver; name: string; first: number; event?: WallEvent;
  /* the top 3 by the ranking, first to third (null: not read yet) */
  top?: TopEntry[] | null;
  /* the wall shows the frame's boards (Cover, Orbit, Print): the view keys and the showcase's own keys */
  boards?: boolean;
  /* the city's entries, newest first (null: not read yet) */
  entries?: PickEntry[] | null }) {
  const snap = useSnap(driver), now = useSecond(driver, first);
  const deck = visible(snap.deck), i = Math.max(0, deck.findIndex((s) => s.id === snap.row.scene)), s = deck[i];
  const steps = s ? stepsOf(s) : 1, step = snap.row.step, c = snap.city, go = snap.link === 'local' || snap.link === 'live';
  /* the question, and when it appeared: its go-ahead takes no press in the first moment, so a second tap on Next
     (which the question replaced) never answers it */
  const [ask, setAsk] = useState<{ q: string; a: StageAction; at: number } | null>(null);
  const [list, setList] = useState(false);
  const [picker, setPicker] = useState(false);
  const [q, setQ] = useState('');
  const [why, setWhy] = useState('');
  /* the note a refused press leaves goes after a few seconds, or with the next press */
  useEffect(() => { if (!why) return; const id = window.setTimeout(() => setWhy(''), 4000); return () => window.clearTimeout(id); }, [why]);
  /* a dropped link cancels a question that was waiting: the answer could not be sent */
  const shown = go ? ask : null;
  useAwake();
  /* closing the question or the list puts focus back on the key that opened it */
  const nextRef = useRef<HTMLButtonElement>(null), listRef = useRef<HTMLButtonElement>(null), spotRef = useRef<HTMLButtonElement>(null), was = useRef({ ask: false, list: false, picker: false });
  useEffect(() => {
    if (was.current.ask && !shown) nextRef.current?.focus();
    if (was.current.list && !list) listRef.current?.focus();
    if (was.current.picker && !picker) spotRef.current?.focus();
    was.current = { ask: !!shown, list, picker };
  }, [shown, list, picker]);

  const send = (a: StageAction) => {
    if (!go) return;
    try { navigator.vibrate?.(8); } catch { /* no vibration here */ }
    driver.send(a).then((r) => setWhy(r.ok ? '' : r.why), () => setWhy('Not sent. Try again.'));
  };
  const press = (a: StageAction, t = 0) => {
    if (!go) return;
    const q = driver.ask(a, name, (ms) => placeTime(c, ms));
    if (q) setAsk({ q, a, at: t }); else send(a);
  };

  /* the time line: before the clock, the planned start; then what is left of building or voting */
  const time = placeTime(c, now);
  const [lw, lt] = !started(c) ? ['Doors', placeTime(c, c.planned_start)]
    : c.build_end && now < c.build_end ? ['Building ends in', mmss((c.build_end - now) / 1000)]
    : c.vote_end && now < c.vote_end ? ['Voting closes in', mmss((c.vote_end - now) / 1000)] : ['Voting has closed', ''];
  const talk = talkLeft(snap.row.timer.ends_at, now);

  /* the scene's own keys. They keep their places while the scene is on: a key that cannot be pressed now is off,
     never taken away, so a thumb that comes back to the same spot never finds another key there. */
  const ctl: Ctl[] = [];
  const voting = !!c.vote_end && now < c.vote_end;
  /* Live: building and voting are one block, so the keys of both sit here */
  if (s?.kind === 'building') {
    if (!started(c)) ctl.push({ label: 'Start building', a: { t: 'start' }, pri: true });
    else {
      ctl.push({ label: '+1 min', a: { t: 'add', min: 1 }, off: !voting }, { label: '+5 min', a: { t: 'add', min: 5 }, off: !voting });
      ctl.push({ label: snap.can.super ? 'Close voting' : 'Close voting (super admin)', a: { t: 'close' }, off: !voting || !snap.can.super });
    }
  }
  /* the frame's boards: one key steps to the next view and holds it, one hands the board back to taking turns */
  const view = snap.row.timer.view ?? null, viewKeys = (): Ctl[] => {
    const i = BOARD_VIEWS.findIndex(([v]) => v === view), [nv, nl] = BOARD_VIEWS[(i + 1) % BOARD_VIEWS.length];
    return [{ label: 'Show ' + nl, a: { t: 'view', v: nv } }, { label: view ? 'Held: ' + BOARD_VIEWS[i][1] + '. Take turns' : 'Taking turns', a: { t: 'view', v: null }, on: !view }];
  };
  if (boards && s?.kind === 'building' && started(c)) ctl.push(...viewKeys());
  /* Broadcast's Live: what the wall shows (Auto lets the wall choose), and one project in the spotlight for a minute.
     The chart is votes over time: no Chart key where the scouts decide alone. */
  const t = snap.row.timer, liveOn = !boards && s?.kind === 'building';
  const pickLeft = t.pick && t.pick_at ? Math.min(PICK_HOLD, Math.max(0, PICK_HOLD - (now - t.pick_at))) : 0, picked = pickLeft > 0 ? entries?.find((e) => e.id === t.pick) ?? null : null;
  const views = LIVE_VIEWS.filter(([v]) => v !== 'spot' && (v !== 'chart' || hasVote(event)));
  /* Chart and Ranking wait for the vote numbers (owner, 2026-12-09: "useless ... without votes to show"): off until the
     counts show, and on by themselves at that second. Projects stays on (Auto plays it before the votes too). The keys
     keep their places. */
  const countsAt = c.build_start === null ? Infinity : c.build_start + (EVENT.showAt ?? 60) * 60000;
  const counted = now >= countsAt || (!!c.vote_end && now >= c.vote_end);
  const waits = (v: string) => !counted && (v === 'chart' || v === 'ranking');
  const found = (entries ?? []).filter((e) => !q.trim() || (e.name + ' ' + e.by).toLowerCase().includes(q.trim().toLowerCase()));
  if (s?.kind === 'top3') {
    ctl.push({ label: step + 1 < TOP3_STEPS.length ? TOP3_STEPS[step + 1] : 'All three revealed', a: { t: 'next' }, off: step + 1 >= TOP3_STEPS.length });
    ctl.push({ label: talk === null ? 'Start talk timer' : talk < 0 ? 'Over time · stop' : 'Stop talk timer', a: { t: 'talk' }, on: talk !== null, time: talk === null ? undefined : talkText(talk) });
  }
  if (s?.kind === 'showcase') {
    const held = snap.row.timer.show !== null && snap.row.timer.show !== undefined;
    ctl.push({ label: 'Previous project', a: { t: 'show', d: -1 } }, { label: 'Next project', a: { t: 'show', d: 1 }, pri: !held }, { label: held ? 'Walk them again' : 'Walking on its own', a: { t: 'show', d: 0 }, on: !held });
  }

  /* a laptop or a clicker drives it too: Right, Page Down or Space for Next; Left or Page Up for Back; B for Blank.
     Space on a focused key presses that key, as it should; a question or the list keeps its own keys. */
  const keys = useRef({ press, open: false, s: !!s });
  useEffect(() => { keys.current = { press, open: !!shown || list || picker, s: !!s }; });
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const k = keys.current;
      if (k.open || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && t.closest('input, textarea, select, [contenteditable]')) return;
      const onKey = !!t && !!t.closest('button, a');
      let a: StageAction | null = null;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !onKey)) a = k.s ? { t: 'next' } : null;
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') a = { t: 'back' };
      else if (e.key === 'b' || e.key === 'B') a = { t: 'blank' };
      if (!a) return;
      e.preventDefault();
      k.press(a, e.timeStamp);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const status = !go ? (snap.link === 'off' ? 'Not connected. Keys are off.' : 'Reconnecting… Keys are off.')
    : snap.screens > 0 ? (snap.screens === 1 ? 'Screen connected' : snap.screens + ' screens connected') : 'Remote connected';
  const nextLabel = s ? nextWords(snap.deck, s.id, step, started(c)) : '';

  return (
    <div className="rm" data-link={snap.link} data-screens={snap.screens > 0 ? '' : undefined} data-alone={go && snap.screens === 0 ? '' : undefined}>
      {/* under the question or the list nothing can be reached, by touch or by keyboard */}
      <div className="rm-main" inert={!!shown || list || picker}>
      <div className="rm-bar"><p className="rm-status" role="status" aria-live="polite"><span className="rm-dot" aria-hidden="true" />{status}</p><a className="rm-desk" href={at('/desk?city=' + encodeURIComponent(c.id))} target="_blank" rel="noreferrer">Desk</a></div>
      {go && snap.screens === 0 ? (
        <div className="rm-alone" role="status">
          <b>No screen connected</b>
          <span>Presses change the scene, but no wall shows it. Open the stage page for {name} on the room’s screen.</span>
        </div>
      ) : null}
      <header className="rm-top">
        <p className="rm-city"><span>{name}</span><span className="rm-num">{time}</span></p>
        <h1 className="rm-scene">{s ? s.title : 'The deck is empty'}</h1>
        <p className="rm-meta">
          {steps > 1 ? <span>Step {step + 1} of {steps}</span> : null}
          <span>{lw} <span className="rm-num">{lt}</span></span>
          {snap.row.blank ? <span className="rm-flag">The wall is blank</span> : null}
          {snap.row.timer.qr ? <span className="rm-flag">QR is on the wall</span> : null}
        </p>
        <p className="rm-next">Next: <b>{nextLabel}</b></p>
      </header>
      {s?.notes ? <p className="rm-notes">{s.notes}</p> : <div className="rm-notes" />}
      {s?.kind === 'top3' ? <ComingUp top={top} city={c.id} /> : null}
      {ctl.length ? (
        <div className="rm-ctl">
          {ctl.map((k, j) => <button key={k.a.t + j} type="button" className="rm-k" data-pri={k.pri ? '' : undefined} aria-pressed={k.on === undefined ? undefined : k.on} disabled={!go || k.off} onClick={(e) => press(k.a, e.timeStamp)}>{k.label}{k.time ? <> · <span className="rm-num">{k.time}</span></> : null}</button>)}
        </div>
      ) : null}
      {liveOn ? (
        <div className="rm-live">
          <div className="rm-views" role="group" aria-label="What the wall shows">
            {views.map(([v, l]) => <button key={v} type="button" className="rm-k" aria-pressed={!pickLeft && (t.live ?? 'auto') === v} disabled={!go || waits(v)} title={waits(v) ? 'From minute ' + (EVENT.showAt ?? 60) + ', when the votes show' : undefined} onClick={() => press({ t: 'live', v })}>{l}</button>)}
          </div>
          {/* one slot for both states, so no key below it ever moves */}
          <div className="rm-spot" data-on={pickLeft ? '' : undefined}>
            {pickLeft ? (
              <>
                <span className="rm-spot-l">{picked?.name ?? 'Spotlight'} · <span className="rm-num">{mmss(pickLeft / 1000)}</span></span>
                <button type="button" className="rm-k" disabled={!go} onClick={() => press({ t: 'live', v: 'auto' })}>Back to Auto</button>
              </>
            ) : (
              <button ref={spotRef} type="button" className="rm-k" aria-expanded={picker} disabled={!go} onClick={() => { setQ(''); setPicker(true); }}>Spotlight a project</button>
            )}
          </div>
        </div>
      ) : null}
      <div className="rm-util">
        <button type="button" className="rm-k" aria-pressed={snap.row.blank} disabled={!go} onClick={() => press({ t: 'blank' })}>Blank</button>
        <button type="button" className="rm-k" aria-pressed={!!snap.row.timer.qr} disabled={!go} onClick={() => press({ t: 'qr' })}>QR</button>
        <button ref={listRef} type="button" className="rm-k" aria-expanded={list} onClick={() => setList(true)}>Scenes</button>
      </div>
      <p className="rm-why" role="alert">{why}</p>
      <button type="button" className="rm-back" disabled={!go} onClick={() => press({ t: 'back' })}>Back</button>
      <button ref={nextRef} type="button" className="rm-nextk" disabled={!go || !s} onClick={(e) => press({ t: 'next' }, e.timeStamp)}>
        <span className="rm-nextk-l">Next</span>
        <span className="rm-nextk-w">{nextLabel}</span>
      </button>
      </div>

      {shown ? (
        <div className="rm-ask" role="alertdialog" aria-modal="true" aria-labelledby="rm-ask-q" onKeyDown={(e) => { if (e.key === 'Escape') setAsk(null); }}>
          <p id="rm-ask-q" className="rm-ask-q">{shown.q}</p>
          {/* the go-ahead sits up here; Cancel takes Next's place, so a second tap on Next cancels */}
          <button type="button" className="rm-k rm-ask-go" onClick={(e) => { if (e.timeStamp - shown.at < 600) return; send(shown.a); setAsk(null); }}>
            {shown.a.t === 'close' ? 'Close voting' : 'Start the clock'}
          </button>
          <button type="button" className="rm-nextk rm-ask-no" autoFocus onClick={() => setAsk(null)}>
            <span className="rm-nextk-l">Cancel</span>
          </button>
        </div>
      ) : null}

      {picker ? (
        <div className="rm-list rm-picker" role="dialog" aria-modal="true" aria-label="Spotlight a project" onKeyDown={(e) => { if (e.key === 'Escape') setPicker(false); }}>
          <label className="rm-search"><span className="rm-sr">Search projects</span>
            <input type="search" value={q} placeholder="Search by name or handle" autoComplete="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} /></label>
          <ol>
            {found.map((e) => (
              <li key={e.id}>
                <button type="button" aria-current={t.pick === e.id && pickLeft ? 'true' : undefined} disabled={!go} onClick={() => { press({ t: 'pick', id: e.id }); setPicker(false); }}>
                  <span className="rm-num">{placeTime(c, e.at)}</span><span className="rm-pick-n">{e.name}<small>{e.by ? '@' + e.by : ''}</small></span>
                </button>
              </li>
            ))}
            {entries === null ? <li className="rm-pick-0">Reading the entries…</li> : !found.length ? <li className="rm-pick-0">{entries.length ? 'No project matches.' : 'No entries yet.'}</li> : null}
          </ol>
          <button type="button" className="rm-back" autoFocus onClick={() => setPicker(false)}>Close</button>
        </div>
      ) : null}

      {list ? (
        <div className="rm-list" role="dialog" aria-modal="true" aria-label="Scenes" onKeyDown={(e) => { if (e.key === 'Escape') setList(false); }}>
          <ol>
            {deck.map((x, j) => (
              <li key={x.id}>
                <button type="button" aria-current={j === i ? 'step' : undefined} disabled={!go} onClick={() => { press({ t: 'jump', i: j }); setList(false); }}>
                  <span className="rm-num">{j + 1}</span>{x.title}
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="rm-back" autoFocus onClick={() => setList(false)}>Close the list</button>
        </div>
      ) : null}
    </div>
  );
}

/* Top 3 on the remote: the three the host is about to call up, in the order they come (third, first, second), with what each
   built and its demo to open, so the host can find them in the room and check the demo works before they go on */
/* the desk opens in a new tab, so the stage (and the projector's window it feeds) stays where it is */
function ComingUp({ top, city }: { top: TopEntry[] | null; city: string }) {
  const set = !!top?.length && top.every((e) => e.place !== null);
  return (
    <section className="rm-up" aria-label="Coming up">
      <p className="rm-up-h">{!top ? 'Reading the top 3…' : !top.length ? 'No entries yet.' : set ? 'Coming up: third, then first, then second' : 'Top 3 by votes. Set 1st to 3rd on the desk before the reveal.'}</p>
      {top?.length ? (
        <ol>
          {(set ? top.slice().sort((a, b) => REVEAL_ORDER.indexOf(a.place!) - REVEAL_ORDER.indexOf(b.place!)) : top.slice().reverse()).map((e, i) => (
            <li key={e.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- an entry's picture, any address */}
              {e.picture ? <img src={e.picture} alt="" /> : <span className="rm-up-pic" aria-hidden="true" />}
              <span className="rm-up-n"><b>{e.place ? ['1st', '2nd', '3rd'][e.place - 1] : ['Third', 'Second', 'First'][i + 3 - top.length] + ' by votes'}</b>{e.name}<small>{!e.by ? '' : e.by.includes(' ') ? e.by : '@' + e.by}</small></span>
              {e.url ? <a className="rm-up-go" href={e.url} target="_blank" rel="noreferrer">Demo</a> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {top?.length ? <a className="rm-k rm-up-desk" href={at('/desk?city=' + encodeURIComponent(city) + '&tab=entries')} target="_blank" rel="noreferrer">{set ? 'Change 1st to 3rd on the desk' : 'Set 1st to 3rd on the desk'}</a> : null}
    </section>
  );
}
