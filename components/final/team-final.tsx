'use client';
/* /final: the Supabase team's vote on the finalists (2026-12-10). The same printout as a city's ranking (the row, the
   picture with its clip on hover, the count over the Vote key) with every closed place's top 3 in one list, ranked by
   the team's votes. Everyone signed in with a team email has TEAM_VOTES votes, one a project; a press is drawn at once
   and put back if the server refuses it. The list reads again every few seconds while the page is in view, so the
   counts follow the rest of the team. The global 1st to 3rd stay the super admins' to enter on the desk (Final tab). */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import { Toggle } from '@ui-sdk/react/toggle';
import { clampWheel } from '@/components/wheel/config';
import wheelSaved from '@/saved/wheel.config.json';
import { AirShell } from '@/components/air/shell';
import { Bar, Count } from '@/components/air/parts';
import { Fav, Thumb } from '@/components/air/city';
import { FAMILY } from '@/components/kit/kit';
import { productNames } from '@/lib/reactions';
import { ord } from '@/lib/format';
import { at, routes } from '@/lib/routes';
import { EVENT } from '@/lib/day-data';
import type { Project } from '@/lib/data';
import type { TeamBoard, TeamRow } from '@/lib/server/team-vote';
import { m } from 'motion/react';
import { Moves, rootTimes } from '@/components/shared/moves';
import '@/components/day/rank-view.css';
import './team-final.css';

const WHEEL = clampWheel(wheelSaved);
const EVERY = 5000;
const tagLine = (keys: readonly string[]) => productNames(keys).map((n) => n.replace(/ /g, ' ')).join(' · ');
const keyOf = (r: { city: string; no: number }) => r.city + ':' + r.no;

async function call(init?: RequestInit): Promise<{ board?: TeamBoard; error?: string }> {
  try {
    const r = await fetch(at('/api/final'), { cache: 'no-store', credentials: 'same-origin', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
    const j = await r.json().catch(() => null) as (TeamBoard & { error?: string }) | null;
    return r.ok && j ? { board: j } : { error: j?.error || 'That did not go through. Try again.' };
  } catch { return { error: 'No connection. Try again in a moment.' }; }
}

export function TeamFinal({ initial }: { initial: TeamBoard }) {
  const [board, setBoard] = useState(initial);
  const [order, setOrder] = useState<'ranked' | 'city' | 'mine'>('ranked'), [q, setQ] = useState('');
  const [said, setSaid] = useState(''), [busy, setBusy] = useState<string | null>(null);
  const pending = useRef(0);

  /* read again while in view; a read that lands during a press is dropped (the press's own answer wins) */
  useEffect(() => {
    let on = true;
    const read = async () => { if (document.hidden || pending.current) return; const r = await call(); if (on && r.board && !pending.current) setBoard(r.board); };
    const t = window.setInterval(read, EVERY);
    const vis = () => { if (!document.hidden) void read(); };
    document.addEventListener('visibilitychange', vis);
    return () => { on = false; window.clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);

  const left = Math.max(0, board.budget - board.used);
  const vote = useCallback(async (r: TeamRow) => {
    const k = keyOf(r), on = !r.mine;
    if (on && left === 0) { setSaid('You have given all ' + board.budget + ' of your votes. Take one back to vote for ' + r.name + '.'); return; }
    setSaid(''); setBusy(k); pending.current++;
    const was = board;
    setBoard((b) => ({ ...b, used: b.used + (on ? 1 : -1), rows: b.rows.map((x) => keyOf(x) === k ? { ...x, mine: on, team: x.team + (on ? 1 : -1) } : x) }));
    const res = await call({ method: 'POST', body: JSON.stringify({ city: r.city, entry: r.no, on }) });
    pending.current--; setBusy(null);
    if (res.board) setBoard(res.board);
    else { setBoard(was); setSaid(res.error || 'Your vote was not saved. Try again.'); }
  }, [board, left]);

  /* places shared on a tie (1st, 2nd, 2nd, 4th), by the team's votes; nobody placed before a vote */
  const placed = useMemo(() => {
    const byTeam = board.rows.slice().sort((a, b) => b.team - a.team || a.place - b.place || b.votes - a.votes || a.name.localeCompare(b.name));
    const at = new Map<string, number>();
    byTeam.forEach((r) => { at.set(keyOf(r), r.team ? byTeam.findIndex((x) => x.team === r.team) + 1 : 0); });
    return { byTeam, at };
  }, [board.rows]);
  const rows = useMemo(() => {
    let r = placed.byTeam;
    if (order === 'city') r = board.rows;
    if (order === 'mine') r = r.filter((x) => x.mine);
    if (q.trim()) { const s = q.trim().toLowerCase(); r = r.filter((x) => x.name.toLowerCase().includes(s) || x.cityName.toLowerCase().includes(s) || x.by.toLowerCase().includes(s)); }
    return r;
  }, [placed, board.rows, order, q]);
  const top = Math.max(1, ...board.rows.map((r) => r.team));
  /* rows glide to their new places when votes move them; not when the reader searches or picks an order */
  const glide = q.trim() || order !== 'ranked' ? false : rows.map(keyOf).join(',');
  const ids = useMemo(() => new Map(board.rows.map((r, i) => [keyOf(r), i + 1])), [board.rows]);
  const project = (r: TeamRow): Project => ({ id: ids.get(keyOf(r)) || 0, name: r.name, pitch: r.pitch, handle: r.by, repo: r.repo, demo: r.url, image: r.picture ?? undefined, favicon: r.favicon ?? undefined, clip: r.clip ?? undefined, slug: r.slug, products: r.products });
  const waiting = board.waiting.length;

  return (
    <AirShell plain home={at('/')} wheel={WHEEL} parts={[{ id: 'finalists', label: 'Finalists' }]} action={{ words: 'Open the desk', short: 'Desk', href: at('/desk') }} near={{ lat: 51.5, lon: -0.1 }} label={'The finalists, ' + EVENT.name}>
      <Moves>
      <section id="finalists" className="pf-part oa-part tf" aria-labelledby="tf-h">
        <div className="oa-rank-main">
          <h2 id="tf-h" className="pf-h">The finalists</h2>
          <p className="pf-lede">Only the Supabase team sees this page. Vote for up to {board.budget} finalists, one vote a project. The ranking helps {EVENT.pickers} pick the global 1st, 2nd and 3rd.{waiting ? ' A place’s top 3 show here once its voting closes: ' + board.closed + ' of ' + board.places + ' places so far.' : ''}</p>
          <div className="oa-tools">
            <div className="oa-ctrl">
              <SegmentedControl className="oa-seg" aria-label="Order" value={order} onValueChange={(v) => { if (v) setOrder(v as typeof order); }}>
                <SegmentedControlIndicator className="oa-seg-i" />
                <SegmentedControlItem value="ranked">Ranked</SegmentedControlItem>
                <SegmentedControlItem value="city">By place</SegmentedControlItem>
                <SegmentedControlItem value="mine" aria-label={`Your votes, ${board.used} of ${board.budget} used`}>Your<span className="oa-yv-l"> votes</span><span className="oa-yv-s">s</span> <span className="oa-tab inline-block text-left" style={{ minWidth: '3ch' }}>{board.used}/{board.budget}</span></SegmentedControlItem>
              </SegmentedControl>
              <InputGroup className="oa-search">
                <Input type="search" placeholder="Search finalists" aria-label="Search finalists" value={q} onValueChange={(v) => setQ(v)} />
                <InputClear className="oa-search-x" aria-label="Clear search"><span aria-hidden="true">{'×'}</span></InputClear>
              </InputGroup>
            </div>
            <p className="oa-vleft" aria-live="polite">{left === 1 ? '1 vote left' : left + ' votes left'}</p>
          </div>
          <p className="oa-empty tf-said" role="status">{said}</p>
          {!board.rows.length ? <p className="oa-empty">No place has closed its voting yet. Its top 3 show up here when it does.</p>
            : !rows.length ? <p className="oa-empty">{order === 'mine' && !q.trim() ? 'You have not voted yet.' : <>No finalists match “{q.trim()}”.</>}</p> : (
            <ol className="oa-rank" aria-label="Finalists, ranked by the team's votes" style={{ ['--oa-step' as string]: '0ms' } as CSSProperties}>
              {rows.map((r) => {
                const k = keyOf(r), p = project(r), place = placed.at.get(k) || 0, full = !r.mine && left === 0;
                const count = <Count v={r.team} />;
                const label = (r.mine ? 'Take back your vote for ' : 'Vote for ') + r.name;
                return (
                  <m.li key={k} layout={glide ? 'position' : false} layoutDependency={glide} transition={rootTimes().move} className="oa-row" data-box={FAMILY.voteBox === 'joined' ? '' : undefined}>
                    <span className="oa-trail" aria-hidden="true">{' '}</span>
                    <span className="oa-place">{place ? ord(place).padStart(4, ' ') : '   –'}{r.mine ? <><i aria-hidden="true">[+]</i><span className="sr-only">, your vote</span></> : null}</span>
                    <Thumb p={p} cls="oa-pic" />
                    <span className="oa-row-n">
                      <a href={routes.project(r.city, r.slug)} target="_blank" rel="noopener noreferrer" title={r.name}><Fav p={p} />{r.name}<span className="sr-only"> (opens in a new tab)</span></a>
                      {r.pitch ? <span className="oa-row-p">{r.pitch}</span> : null}
                      <span className="oa-row-m">{ord(r.place)} in {r.cityName} · {r.votes} {r.votes === 1 ? 'vote' : 'votes'}{r.by ? ' · ' + r.by : ''}{r.products.length ? <span className="oa-row-s"><span aria-hidden="true">{' · '}</span><span className="sr-only">, uses </span>{tagLine(r.products)}</span> : null}</span>
                    </span>
                    <Bar v={r.team} scale={top} cells={12} mode="hatch" />
                    {FAMILY.voteBox === 'joined' ? null : count}
                    <span className="oa-d" />
                    {FAMILY.voteBox === 'joined'
                      ? <Toggle className="oa-vb" pressed={r.mine} disabled={busy === k || full} title={full ? 'Take back one of your votes first' : undefined} onPressedChange={() => vote(r)} aria-label={label}>{count}<span className="oa-vb-k oa-kw" aria-hidden="true"><span data-on={r.mine ? undefined : ''}>Vote</span><span data-on={r.mine ? '' : undefined}>Voted</span></span></Toggle>
                      : <Toggle className="oa-vote" pressed={r.mine} disabled={busy === k || full} title={full ? 'Take back one of your votes first' : undefined} onPressedChange={() => vote(r)} aria-label={label}>{r.mine ? 'Voted' : 'Vote'}</Toggle>}
                  </m.li>
                );
              })}
            </ol>
          )}
        </div>
      </section>
      </Moves>
    </AirShell>
  );
}
