'use client';
/* /final: the vote on the finalists (2026-12-10). The same printout as a city's ranking (the row, the picture with its
   clip on hover, the count over the Vote key) with every closed place's top 3 in one list, ranked by the votes here.
   Anyone who may vote on the city pages has FINAL_VOTES votes, one a project; signed out, a press opens the sign-in
   first. A press is drawn at once and put back if the server refuses it. The list reads again every few seconds while
   the page is in view. The global 1st to 3rd stay the super admins' to enter on the desk (Final tab). */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import { Toggle } from '@ui-sdk/react/toggle';
import { clampWheel } from '@/components/wheel/config';
import wheelSaved from '@/saved/wheel.config.json';
import { AirShell } from '@/components/air/shell';
import { useForms } from '@/components/forms/forms-provider';
import { useMe } from '@/components/forms/store';
import { isStaff, STAFF_DOMAINS } from '@/lib/signin';
import { Bar, Count } from '@/components/air/parts';
import { Clip, Fav, Thumb } from '@/components/air/city';
import { Sheet, FM_H, FM_P, useSheetId } from '@/components/forms/sheet';
import { withScheme } from '@/lib/forms';
import { Cells, Chip, FAMILY, Key } from '@/components/kit/kit';
import { productNames } from '@/lib/reactions';
import { ord } from '@/lib/format';
import { at, routes } from '@/lib/routes';
import { EVENT } from '@/lib/day-data';
import type { Project } from '@/lib/data';
import type { FinalBoard, FinalRow } from '@/lib/server/final-vote';
import { useWindow } from './window';
import { m } from 'motion/react';
import { Moves, rootTimes } from '@/components/shared/moves';
import '@/components/day/rank-view.css';
import './final-page.css';

const WHEEL = clampWheel(wheelSaved);
const EVERY = 5000;
const tagLine = (keys: readonly string[]) => productNames(keys).map((n) => n.replace(/ /g, ' ')).join(' · ');
const keyOf = (r: { city: string; no: number }) => r.city + ':' + r.no;

async function call(init?: RequestInit): Promise<{ board?: FinalBoard; error?: string }> {
  try {
    const r = await fetch(at('/api/final'), { cache: 'no-store', credentials: 'same-origin', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
    const j = await r.json().catch(() => null) as (FinalBoard & { error?: string }) | null;
    return r.ok && j ? { board: j } : { error: j?.error || 'That did not go through. Try again.' };
  } catch { return { error: 'No connection. Try again in a moment.' }; }
}

export function FinalPage({ initial }: { initial: FinalBoard }) {
  const [board, setBoard] = useState(initial);
  const [order, setOrder] = useState<'ranked' | 'city' | 'mine'>('ranked'), [q, setQ] = useState('');
  const [said, setSaid] = useState(''), [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const pending = useRef(0), forms = useForms();
  /* the project open in its sheet, by its key, so the sheet follows the board's fresh counts */
  const [openKey, setOpenKey] = useState<string | null>(null);

  /* read again while in view; a read that lands during a press is dropped (the press's own answer wins) */
  useEffect(() => {
    let on = true;
    const read = async () => { if (document.hidden || pending.current) return; const r = await call(); if (on && r.board && !pending.current) setBoard(r.board); };
    const t = window.setInterval(read, EVERY);
    const vis = () => { if (!document.hidden) void read(); };
    document.addEventListener('visibilitychange', vis);
    return () => { on = false; window.clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);

  const left = Math.max(0, board.budget - board.used), win = useWindow(board.window);
  const vote = useCallback(async (r: FinalRow) => {
    const k = keyOf(r), on = !r.mine;
    if (!win.open) { setSaid('The vote has closed: the winners are published.'); return; }
    /* signed out: the sign-in first (the same sheet as a city's Vote key), then the press goes on with the new board */
    if (board.me === 'out') {
      if (!forms) return;
      const who = await forms.signIn();
      if (!who) return;
      const fresh = await call();
      if (!fresh.board) { setSaid(fresh.error || 'Try again.'); return; }
      setBoard(fresh.board);
      const again = fresh.board.rows.find((x) => keyOf(x) === k);
      /* each way the press can stop here says why */
      if (fresh.board.me !== 'ok') { setSaid(fresh.board.why || 'You can’t vote here.'); return; }
      if (!again) { setSaid(r.name + ' is no longer in the list.'); return; }
      if (again.own) { setSaid('You can’t vote for your own project.'); return; }
      if (again.mine) { setSaid('You already voted for ' + r.name + '.'); return; }
      if (fresh.board.used >= fresh.board.budget) { setSaid('You have used all ' + fresh.board.budget + ' of your votes. Take one back to vote for ' + r.name + '.'); return; }
    } else if (board.me === 'no') { setSaid(board.why || 'You can’t vote here.'); return; }
    if (r.own) { setSaid('You can’t vote for your own project.'); return; }
    if (busy.has(k)) return;
    if (on && left === 0) { setSaid('You have used all ' + board.budget + ' of your votes. Take one back to vote for ' + r.name + '.'); return; }
    /* drawn at once; a refusal puts back this row only, so presses on other rows in flight keep theirs */
    const flip = (b: FinalBoard, sign: 1 | -1): FinalBoard => ({ ...b, used: b.used + (on ? sign : -sign), rows: b.rows.map((x) => keyOf(x) === k ? { ...x, mine: sign > 0 ? on : !on, team: x.team + (on ? sign : -sign) } : x) });
    setSaid(''); setBusy((s) => new Set(s).add(k)); pending.current++;
    setBoard((b) => flip(b, 1));
    const res = await call({ method: 'POST', body: JSON.stringify({ city: r.city, entry: r.no, on }) });
    pending.current--; setBusy((s) => { const n = new Set(s); n.delete(k); return n; });
    if (res.board) { if (!pending.current) setBoard(res.board); }
    else { setBoard((b) => flip(b, -1)); setSaid(res.error || 'Your vote was not saved. Try again.'); }
  }, [board, left, forms, win.open, busy]);
  /* a line about an earlier press clears once the vote opens or closes */
  const [seenState, setSeenState] = useState(win.state);
  if (seenState !== win.state) { setSeenState(win.state); setSaid(''); }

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
  const project = (r: FinalRow): Project => ({ id: ids.get(keyOf(r)) || 0, name: r.name, pitch: r.pitch, handle: r.by, repo: r.repo, demo: r.url, image: r.picture ?? undefined, favicon: r.favicon ?? undefined, clip: r.clip ?? undefined, slug: r.slug, products: r.products });
  const waiting = board.waiting.length;

  return (
    <AirShell plain home={at('/')} wheel={WHEEL} parts={[{ id: 'finalists', label: 'Finalists' }]} action={{ words: 'Every place', short: 'Home', href: at('/') }} near={{ lat: 51.5, lon: -0.1 }} label={'The finalists, ' + EVENT.name}>
      <Moves>
      <section id="finalists" className="pf-part oa-part tf" aria-labelledby="tf-h">
        <div className="oa-rank-main">
          <h2 id="tf-h" className="pf-h">The finalists</h2>
          <p className="pf-lede">Every city’s top 3 in one list. Vote for your three favourites until the winners are published.</p>
          <Cells className="tf-cells" label="Vote status" cells={[
            { k: 'Final vote', v: <Chip s={win.open ? 'open' : 'done'} word={win.open ? 'Open' : 'Closed'} /> },
            { k: 'Votes left', v: win.open ? String(left) : '–' },
            { k: 'Finalists', v: board.rows.length + (waiting ? ' so far' : '') },
          ]} />
          <div className="oa-tools">
            <div className="oa-ctrl">
              <SegmentedControl className="oa-seg" aria-label="Order" value={order} onValueChange={(v) => { if (v) setOrder(v as typeof order); }}>
                <SegmentedControlIndicator className="oa-seg-i" />
                <SegmentedControlItem value="ranked">Ranked</SegmentedControlItem>
                <SegmentedControlItem value="city">By place</SegmentedControlItem>
                <SegmentedControlItem value="mine" aria-label={`Your votes, ${board.used} of ${board.budget} used`}>Your<span className="oa-yv-l"> votes</span><span className="oa-yv-s">s</span> <span className="oa-tab tf-of">{board.used}/{board.budget}</span></SegmentedControlItem>
              </SegmentedControl>
              <InputGroup className="oa-search">
                <Input type="search" placeholder="Search finalists" aria-label="Search finalists" value={q} onValueChange={(v) => setQ(v)} />
                <InputClear className="oa-search-x" aria-label="Clear search"><span aria-hidden="true">{'×'}</span></InputClear>
              </InputGroup>
            </div>
          </div>
          <p className="oa-empty tf-said" role="status">{said}</p>
          {!board.rows.length ? <p className="oa-empty">No place has closed its voting yet. Its top 3 show up here when it does.</p>
            : !rows.length ? <p className="oa-empty">{order === 'mine' && !q.trim() ? (board.me === 'ok' ? 'You have not voted yet.' : 'Sign in to vote.') : <>No finalists match “{q.trim()}”.</>}</p> : (
            <ol className="oa-rank" aria-label="Finalists, ranked by the team's votes" style={{ ['--oa-step' as string]: '0ms' } as CSSProperties}>
              {rows.map((r) => {
                const k = keyOf(r), p = project(r), place = placed.at.get(k) || 0, full = (!r.mine && left === 0 && board.me === 'ok') || !win.open, wait = busy.has(k);
                const count = <Count v={r.team} />;
                const label = (r.mine ? 'Take back your vote for ' : 'Vote for ') + r.name;
                return (
                  <m.li key={k} layout={glide ? 'position' : false} layoutDependency={glide} transition={rootTimes().move} className="oa-row" data-box={FAMILY.voteBox === 'joined' ? '' : undefined}>
                    <span className="oa-trail" aria-hidden="true">{' '}</span>
                    <span className="oa-place">{place ? ord(place).padStart(4, ' ') : '   –'}{r.mine ? <><i aria-hidden="true">[+]</i><span className="sr-only">, your vote</span></> : null}</span>
                    <Thumb p={p} cls="oa-pic" />
                    <span className="oa-row-n">
                      <button type="button" onClick={() => setOpenKey(k)} aria-haspopup="dialog" title={r.name}><Fav p={p} />{r.name}</button>
                      {r.pitch ? <span className="oa-row-p">{r.pitch}</span> : null}
                      <span className="oa-row-m">{ord(r.place)} in {r.cityName} · {r.votes} {r.votes === 1 ? 'vote' : 'votes'}{r.by ? ' · ' + r.by : ''}{r.products.length ? <span className="oa-row-s"><span aria-hidden="true">{' · '}</span><span className="sr-only">, uses </span>{tagLine(r.products)}</span> : null}</span>
                    </span>
                    <Bar v={r.team} scale={top} cells={12} mode="hatch" />
                    {FAMILY.voteBox === 'joined' ? null : count}
                    <span className="oa-d" />
                    {r.own ? (FAMILY.voteBox === 'joined'
                      ? <button type="button" className="oa-vb" disabled title="Your own project: you cannot vote for it" aria-label={'Vote for ' + r.name + ', your own project'}>{count}<span className="oa-vb-k" aria-hidden="true">Vote</span></button>
                      : <button type="button" className="oa-vote" disabled title="Your own project: you cannot vote for it" aria-label={'Vote for ' + r.name + ', your own project'}>Vote</button>)
                    : FAMILY.voteBox === 'joined'
                      ? <Toggle className="oa-vb" pressed={r.mine} disabled={wait} aria-disabled={full || undefined} data-off={full ? '' : undefined} onPressedChange={() => vote(r)} aria-label={label}>{count}<span className="oa-vb-k oa-kw" aria-hidden="true"><span data-on={r.mine ? undefined : ''}>Vote</span><span data-on={r.mine ? '' : undefined}>Voted</span></span></Toggle>
                      : <Toggle className="oa-vote" pressed={r.mine} disabled={wait} aria-disabled={full || undefined} data-off={full ? '' : undefined} onPressedChange={() => vote(r)} aria-label={label}>{r.mine ? 'Voted' : 'Vote'}</Toggle>}
                  </m.li>
                );
              })}
            </ol>
          )}
        </div>
      </section>
      </Moves>
      {(() => { const r = openKey ? board.rows.find((x) => keyOf(x) === openKey) : null; return r ? <FinalPass r={r} p={project(r)} open={win.open} full={!r.mine && left === 0 && board.me === 'ok'} busy={busy.has(openKey!)} said={said} vote={() => vote(r)} close={() => setOpenKey(null)} /> : null; })()}
    </AirShell>
  );
}

/* a finalist's sheet, over this page: the site's project sheet (the poster look: the clip as the cover), with the vote
   here in place of the city's, its place and votes in its city, the demo and the code */
function FinalPass({ r, p, open, full, busy, said, vote, close }: { r: FinalRow; p: Project; open: boolean; full: boolean; busy: boolean; said: string; vote: () => void; close: () => void }) {
  return (
    <Sheet wide label={r.cityName} cover={<Clip o={{ p }} fill />} onDone={close}>
      <FinalPassBody r={r} p={p} open={open} full={full} busy={busy} said={said} vote={vote} />
    </Sheet>
  );
}
function FinalPassBody({ r, p, open, full, busy, said, vote }: { r: FinalRow; p: Project; open: boolean; full: boolean; busy: boolean; said: string; vote: () => void }) {
  const id = useSheetId(), off = full || !open;
  return (
    <div className="oa-pass" data-look="poster">
      <h2 id={id ? id + '-h' : undefined} className={FM_H + ' oa-pass-h'} tabIndex={-1}><Fav p={p} />{r.name}</h2>
      <p className="oa-by">{ord(r.place)} in {r.cityName} · {r.votes} {r.votes === 1 ? 'vote' : 'votes'}{r.by ? ' · by ' + r.by : ''}</p>
      {r.pitch ? <p className={FM_P + ' oa-pass-p'}>{r.pitch}</p> : null}
      <div className="oa-pv-row">
        {r.own ? <button type="button" className="oa-pv" disabled aria-label={'Vote for ' + r.name + ', your own project'}><span aria-hidden="true">Vote</span><span className="oa-pv-n oa-tab" aria-hidden="true">{r.team}</span></button>
          : <Toggle className="oa-pv" pressed={r.mine} disabled={busy} aria-disabled={off || undefined} data-off={off ? '' : undefined} onPressedChange={vote} aria-label={(r.mine ? 'Take back your vote for ' : 'Vote for ') + r.name + ', ' + r.team + (r.team === 1 ? ' vote' : ' votes')}>
              <span className="oa-kw" aria-hidden="true"><span data-on={r.mine ? undefined : ''}>Vote</span><span data-on={r.mine ? '' : undefined}>Voted</span></span><span className="oa-pv-n oa-tab" aria-hidden="true">{r.team}</span>
            </Toggle>}
        <span className="oa-pv-side">{r.own ? 'Your project' : !open ? 'The vote has closed' : r.team === 1 ? '1 vote in the final' : r.team + ' votes in the final'}</span>
      </div>
      {said ? <p className="oa-pv-side tf-pass-said" role="status">{said}</p> : null}
      <div className="oa-pass-links">
        {r.url ? <a className="oa-link" href={withScheme(r.url)} target="_blank" rel="noopener">Open the demo<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a> : null}
        {r.repo ? <a className="oa-link" href={withScheme(r.repo)} target="_blank" rel="noopener">See the code<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a> : null}
        <a className="oa-link" href={routes.project(r.city, r.slug)}>See it in {r.cityName}</a>
      </div>
      {r.products.length ? <p className="oa-built">Built with {productNames(r.products).join(', ')}</p> : null}
    </div>
  );
}

/* /final for anyone not signed in with a Supabase account: the same page, its header and heading, with the site's own
   Supabase sign-in in place of the list. Signed in with another account, it says so and offers another one. The list
   never reaches this page (the server keeps it for Supabase accounts). */
export function FinalLocked() {
  const forms = useForms(), me = useMe(), [busy, setBusy] = useState(false);
  const other = !!me && !isStaff(me.email), team = '@' + (STAFF_DOMAINS[0] || 'supabase.io');
  const go = async (again: boolean) => {
    if (!forms || busy) return;
    setBusy(true);
    try {
      if (again) await forms.signOut();
      const who = await forms.signIn();
      if (who) { location.reload(); return; }
    } finally { setBusy(false); }
  };
  return (
    <AirShell plain home={at('/')} wheel={WHEEL} parts={[{ id: 'finalists', label: 'Finalists' }]} action={{ words: 'Every place', short: 'Home', href: at('/') }} near={{ lat: 51.5, lon: -0.1 }} label={'The finalists, ' + EVENT.name}>
      <section id="finalists" className="pf-part oa-part tf" aria-labelledby="tf-h">
        <div className="oa-rank-main">
          <h2 id="tf-h" className="pf-h">The finalists</h2>
          <p className="pf-lede">{other ? <>You’re signed in as {me!.email}. The Supabase team’s vote is for {team} accounts.</> : <>The Supabase team’s vote on every city’s top 3. Sign in with your {team} account to see it.</>}</p>
          <div className="tf-lock">
            <Key onClick={() => go(other)} disabled={busy}>{busy ? 'Signing in…' : other ? 'Use your Supabase account' : 'Sign in with Supabase'}</Key>
          </div>
        </div>
      </section>
    </AirShell>
  );
}
