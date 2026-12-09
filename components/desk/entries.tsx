'use client';
/* Entries: the place's entries as they arrive, newest first, flagged ones first. A host can hide or show one, refresh
   its picture and open it; a scout sees the same list and its flags, and scouts here: with a budget, a press puts
   votes on a project or takes them back; with scores, 1 to 5 on each criterion. The numbers shown follow the event's
   format: votes, scouts' votes, or the scouts' average score. Once voting has closed, a tie for a place at the top is
   shown first, and a host puts it in order (Ties). */
import { useMemo, useState } from 'react';
import { FLAG_WORDS, type DeskAct, type DeskCity, type DeskEntry, type DeskState } from '@/lib/event/desk';
import { BUILDER_DAY, maxScore, meanScore, publicVotes, rankValue, ranked, topTies, type Format } from '@/lib/event/format';
import { ago, IconOut, More, Seg, Status, usePress } from './parts';
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import './lists.css';
import { CheckPanel } from './check';
import { waiting } from '@/lib/event/checks';
import { EVENT } from '@/lib/day-data';
import { at } from '@/lib/routes';
import { productNames } from '@/lib/reactions';
const BUILDER_EVENT = EVENT.id;

/* the entry's numbers, in the event's terms */
function numbers(e: DeskEntry, f: Format): { big: string; small: string } {
  const pub = publicVotes(e), plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's');
  if (f.decide === 'votes') return { big: String(pub), small: pub === 1 ? 'vote' : 'votes' };
  if (f.decide === 'both') return { big: String(e.votes), small: (e.votes === 1 ? 'vote' : 'votes') + (e.scout ? ' · ' + e.scout + ' from scouts' : '') };
  const scouted = f.scouting === 'scores'
    ? { big: e.scoreN ? meanScore(e).toFixed(1) : '–', small: 'of ' + maxScore(f) + ' · ' + plural(e.scoreN, 'scout') }
    : { big: String(e.scout), small: 'scouts’ votes' };
  return f.decide === 'apart' ? { big: scouted.big, small: scouted.small + ' · ' + plural(pub, 'public vote') } : scouted;
}

/* Ties at the top once voting has closed: each group in its current order (the host's, or who reached the count first);
   a host moves one up and keeps the order. Nothing shows while there is none. */
function Ties({ s, c, f, now, act }: { s: DeskState; c: DeskCity; f: Format; now: number; act: DeskAct }) {
  const { busy, said, run } = usePress(act);
  const [moved, setMoved] = useState<Record<string, number[]>>({});
  const closed = c.voteEnd != null && now >= c.voteEnd;
  const groups = useMemo(() => {
    if (!closed || f.decide === 'scouts' && f.scouting === 'scores') return [];
    const list = ranked(s.entries.filter((e) => !e.hidden && e.city === c.id), f);
    const t = topTies(list, f.finalists, (e) => rankValue(e, f), (e) => e.tie, (e) => e.no);
    const out: { at: number; n: number; nos: number[]; settled: boolean }[] = [];
    list.forEach((e, i) => { const st = t.get(e.no); if (!st) return; const g = out[out.length - 1]; if (g && g.n === rankValue(e, f)) g.nos.push(e.no); else out.push({ at: i + 1, n: rankValue(e, f), nos: [e.no], settled: st === 'settled' }); });
    /* a tie inside the top only orders places the hosts set anyway (Set the places): only a tie across the cut, which decides who is in the top, is shown */
    return out.filter((g) => g.at + g.nos.length - 1 > f.finalists);
  }, [closed, s.entries, c.id, f]);
  if (!groups.length) return null;
  const name = (no: number) => s.entries.find((e) => e.no === no)?.name || '#' + no;
  return (
    <div className="dk-ties">
      {groups.map((g) => {
        const k = 'tie:' + g.at, order = moved[k] || g.nos;
        const up = (i: number) => { const o = order.slice(); [o[i - 1], o[i]] = [o[i], o[i - 1]]; setMoved((m) => ({ ...m, [k]: o })); };
        return (
          <div key={k} className="dk-tie">
            <p className="dk-scout-line"><b>{g.settled && !moved[k] ? 'Tie settled' : 'Tie'}</b> for {g.at === 1 ? 'first place' : 'place ' + g.at}: {g.nos.length} projects on {g.n}.{s.can.host ? (g.settled && !moved[k] ? ' The order below is yours.' : ' Put them in order and keep it. The top 3 are called up and placed once it is settled.') : ' A host settles it.'}</p>
            <ol className="dk-tie-list">
              {order.map((no, i) => (
                <li key={no}>
                  <span>{name(no)}</span>
                  {s.can.host && i > 0 ? <button type="button" className="dk-t" disabled={busy === k} aria-label={'Move ' + name(no) + ' up'} onClick={() => up(i)}>Up</button> : null}
                </li>
              ))}
            </ol>
            {s.can.host ? (
              <div className="dk-acts">
                <button type="button" className="dk-t" disabled={busy === k || (g.settled && !moved[k])} onClick={() => run(k, 'tie.settle', { city: c.id, order }, () => { setMoved((m) => { const n = { ...m }; delete n[k]; return n; }); return 'Settled. The city page shows this order.'; })}>Keep this order</button>
                {g.settled ? <button type="button" className="dk-t" disabled={busy === k} onClick={() => run(k, 'tie.clear', { city: c.id }, () => 'Cleared. Who reached the count first goes first again.')}>Clear</button> : null}
              </div>
            ) : null}
            <Status said={said} k={k} />
          </div>
        );
      })}
    </div>
  );
}

/* 1st, 2nd and 3rd once voting has closed: votes pick the three (scouts at their weight, the host's order in a tie),
   the hosts set their order after the demos. Until it is saved the wall will not reveal them; once saved, the city page,
   the home and the stage show this order. */
function FinalOrder({ s, c, f, now, act }: { s: DeskState; c: DeskCity; f: Format; now: number; act: DeskAct }) {
  const { busy, said, run } = usePress(act);
  const [moved, setMoved] = useState<number[] | null>(null);
  const closed = c.voteEnd != null && now >= c.voteEnd;
  const top = useMemo(() => ranked(s.entries.filter((e) => !e.hidden && e.city === c.id).map((e) => ({ ...e, fin: null })), f, (e) => e.votes).slice(0, f.finalists), [s.entries, c.id, f]);
  if (!closed || !top.length || (f.decide === 'scouts' && f.scouting === 'scores')) return null;
  const finOf = new Map(s.entries.filter((e) => e.city === c.id).map((e) => [e.no, e.fin]));
  const saved = top.every((e) => finOf.get(e.no) != null);
  const base = saved ? top.slice().sort((a, b) => (finOf.get(a.no) || 9) - (finOf.get(b.no) || 9)).map((e) => e.no) : top.map((e) => e.no);
  const order = moved || base;
  const wait = top.filter((e) => e.check && waiting(e.check.standing));
  const byNo = (no: number) => top.find((e) => e.no === no)!;
  const up = (i: number) => { const o = order.slice(); [o[i - 1], o[i]] = [o[i], o[i - 1]]; setMoved(o); };
  const k = 'final:' + c.id, place = ['1st', '2nd', '3rd'];
  return (
    <div className="dk-ties dk-final-order">
      <p className="dk-scout-line">
        <b>{saved && !moved ? 'Places set' : 'Set the places'}</b>
        {saved && !moved ? '. The pages and the wall show this order.' : '. Votes picked these ' + top.length + '. After the demos, the judges pick the winner: put them in the order they tell you. The wall reveals 3rd, then 2nd, then 1st.'}
      </p>
      {wait.length ? <p className="dk-note">Check {wait.map((e) => '#' + e.no + ' ' + e.name).join(', ')} first.</p> : null}
      <ol className="dk-tie-list">
        {order.map((no, i) => (
          <li key={no}>
            <span><b>{place[i]}</b> {byNo(no).name} <small>{byNo(no).votes} votes</small></span>
            {s.can.host && i > 0 ? <button type="button" className="dk-t" disabled={busy === k} aria-label={'Move ' + byNo(no).name + ' up'} onClick={() => up(i)}>Up</button> : null}
          </li>
        ))}
      </ol>
      {s.can.host ? (
        <div className="dk-acts">
          <button type="button" className="dk-t" disabled={busy === k || !!wait.length || (saved && !moved)} onClick={() => run(k, 'final.order', { city: c.id, order }, () => { setMoved(null); return 'Saved. ' + byNo(order[0]).name + ' is 1st in ' + c.name + '.'; })}>Save the places</button>
          {saved ? <button type="button" className="dk-t" disabled={busy === k} onClick={() => run(k, 'final.clear', { city: c.id }, () => { setMoved(null); return 'Cleared. The three stand in vote order until you set them again.'; })}>Clear</button> : null}
        </div>
      ) : null}
      <Status said={said} k={k} />
    </div>
  );
}

type Show = 'all' | 'look' | 'cleared' | 'voted';

export function Entries({ s, c, now, act }: { s: DeskState; c: DeskCity; now: number; act: DeskAct }) {
  const { busy, said, run, say } = usePress(act);
  /* a score shows the moment it is pressed and saves behind it, so a scout can go down the criteria without waiting;
     the pressed values give way to the desk's own once every save is back and a fresh state has come in */
  const [pend, setPend] = useState<Record<string, number | null>>({});
  const [flying, setFlying] = useState(0);
  const [seen, setSeen] = useState(s);
  const [q, setQ] = useState(''), [show, setShow] = useState<Show>('all');
  if (seen !== s) { setSeen(s); if (!flying && Object.keys(pend).length) setPend({}); }
  const score = async (e: DeskEntry, crit: string, val: number | null) => {
    const key = e.no + ':' + crit;
    setPend((o) => ({ ...o, [key]: val }));
    setFlying((n) => n + 1);
    let r;
    try { r = await act('scout.score', { city: c.id, no: e.no, crit, val }); } catch { r = { ok: false, error: 'The desk could not be reached. Check the connection and try again.' }; }
    setFlying((n) => n - 1);
    if (!r.ok) { setPend((o) => { const n = { ...o }; delete n[key]; return n; }); say('e:' + e.no, r.error || 'That score was not saved. Try again.', true); }
  };
  const f = s.events.find((x) => x.id === s.event)?.f || BUILDER_DAY;
  const j = s.can.scout ? s.scouting : null;
  const budget = j && 'budget' in j ? j : null, scores = j && 'scores' in j ? j.scores : null;
  const open = c.buildStart != null && now < (c.voteEnd ?? 0);
  const left = budget ? budget.budget - budget.used : 0;
  /* the ones a host has to check first (most likely first), then the rest, newest first */
  const toCheck = (e: DeskEntry) => !!e.check && !e.hidden && waiting(e.check.standing);
  const isCleared = (e: DeskEntry) => e.check?.standing === 'cleared';
  /* a scout's own: what they put votes on, or scored */
  const given = (e: DeskEntry) => budget ? budget.per[String(e.no)] || 0 : scores && scores[String(e.no)] ? Object.keys(scores[String(e.no)]).length : 0;
  const scouting = !!(budget || scores);
  const all = useMemo(() => s.entries.slice().sort((a, b) => Number(toCheck(b)) - Number(toCheck(a)) || (toCheck(a) ? b.check!.score - a.check!.score : 0) || b.created - a.created), [s.entries]);
  const checking = all.filter(toCheck).length, hidden = all.filter((e) => e.hidden).length, cleared = all.filter(isCleared).length, voted = scouting ? all.filter((e) => given(e) > 0).length : 0;
  /* the search and the filters once the list is long, and always for a scout (Voted is their list) */
  const many = all.length > 6 || (scouting && all.length > 1);
  const list = useMemo(() => {
    if (!many) return all;
    const k = q.trim().toLowerCase();
    const out = all.filter((e) => (show === 'all' || (show === 'look' ? toCheck(e) : show === 'voted' ? given(e) > 0 : isCleared(e))) &&
      (!k || e.name.toLowerCase().includes(k) || e.by.toLowerCase().includes(k) || e.byEmail.toLowerCase().includes(k)));
    /* the ones you gave most first */
    return show === 'voted' ? out.sort((a, b) => given(b) - given(a)) : out;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- given reads the scouting, which comes with the state
  }, [all, many, q, show, s.scouting]);
  const aside = all.length + (all.length === 1 ? ' entry' : ' entries') + (checking ? ', ' + checking + ' to check' : '') + (hidden ? ', ' + hidden + ' hidden' : '');
  return (
    <section className="dk-sec" aria-labelledby="dk-ent">
      <h2 className="dk-h2" id="dk-ent">{'Entries in ' + c.name}<small>{aside}</small></h2>
      <FinalOrder s={s} c={c} f={f} now={now} act={act} />
      <Ties s={s} c={c} f={f} now={now} act={act} />
      {/* a scout only needs to know a host is on it; the host gets the whole rule */}
      {checking && !s.can.host ? <p className="dk-note"><b>{checking}</b> flagged for a host to look at. You can vote on every entry.</p> : null}
      {checking && s.can.host ? <p className="dk-scout-line"><b>{checking}</b> to check in the room. The checks found reasons to look; a host decides each one. Until a host clears it, an entry is off the public list. While one is in the top 3, the places cannot be set.</p> : null}
      {budget ? <p className={'dk-scout-line' + (left ? '' : ' is-out')}><b>{left}</b> of your {budget.budget} votes left{f.scoutWeight > 1 ? ', each worth ' + f.scoutWeight : ''}{open ? '. Put several on one project if it earns them; take them back while voting is open.' : c.buildStart == null ? '. Scouting opens when building starts.' : '. Voting has closed.'}</p> : null}
      {scores ? <p className="dk-scout-line">Score every project 1 to 5 on each criterion{open ? '. Press a number again to take it back.' : c.buildStart == null ? '. Scouting opens when building starts.' : '. Scouting has closed.'}</p> : null}
      {many ? (
        <div className="dk-listhead">
          <div className="dk-f">
            <label className="sr-only" htmlFor="dk-eq">Find an entry</label>
            <input id="dk-eq" className="fm-i" type="search" placeholder="Find by project or builder" autoComplete="off" spellCheck={false} value={q} onChange={(x) => setQ(x.target.value)} />
          </div>
          <div className="dl-seg">
            <Seg label="Show" value={show} onPick={(v) => setShow(v as Show)} items={[
              { value: 'all', label: 'All ' + all.length },
              { value: 'look', label: 'Needs a look ' + checking },
              { value: 'cleared', label: 'Cleared ' + cleared },
            ].concat(scouting ? [{ value: 'voted', label: (scores ? 'Scored ' : 'Voted ') + voted }] : [])} />
          </div>
        </div>
      ) : null}
      {list.length ? (
        <ul className="dl-ents">
          {list.map((e) => {
            const k = 'e:' + e.no, n = numbers(e, f), mine = budget ? budget.per[String(e.no)] || 0 : 0;
            const page = s.event === BUILDER_EVENT ? at('/city/' + c.id + '/p/' + e.slug) : null;
            const links = [
              page ? { href: page, label: 'City page', aria: 'Open ' + e.name + ' on the city page' } : null,
              e.url && e.url !== e.repo ? { href: e.url, label: 'Live link', aria: e.name + '’s live link' } : null,
              e.repo ? { href: e.repo, label: 'Repository', aria: e.name + '’s repository' } : null,
            ].filter((x): x is { href: string; label: string; aria: string } => !!x);
            return (
              <li key={e.no} className={'dl-ent' + (e.hidden ? ' is-off' : '')}>
                <div className="dl-ent-top">
                  <EntPic e={e} />
                  <div className="dl-ent-who">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the page's icon from our bucket */}
                    <b>{e.favicon ? <img className="dl-icon" src={e.favicon} alt="" width={20} height={20} loading="lazy" /> : null}{e.name}</b>
                    <span>{e.by || 'No name'}{e.byEmail ? ' · ' + e.byEmail : ''}</span>
                    <p className="dl-words">
                      <span>{ago(e.created, now)}</span>
                      <span>{e.via === 'editor' ? 'From an agent' : 'From the web'}</span>
                      {e.hidden ? <span className="dk-mark-box">{e.check?.review === 'removed' ? 'Removed' : 'Hidden'}</span> : null}
                      {e.pending?.state === 'held' ? <span className="dk-mark-box">Waiting for you</span> : e.pending ? <span className="dk-mark-box">Checking</span> : e.held && !e.hidden ? <span className="dk-mark-box">{e.check ? 'Not public until cleared' : 'Not shown'}</span> : null}
                    </p>
                    {e.pending?.state === 'held' ? (
                      <div className="dl-pending">
                        <p>{e.held ? 'Not on the city page yet. ' : 'An edit waits; the version before it stays on the city page. '}{e.pending.note}{e.pending.name && e.pending.name !== e.name ? ' New name: ' + e.pending.name + '.' : ''}{e.pending.url && e.pending.url !== e.url ? ' New link: ' + e.pending.url + '.' : ''}</p>
                        {s.can.host ? <button type="button" className="fm-b" disabled={busy === k} onClick={() => run(k, 'submission.publish', { city: c.id, id: e.pending!.id }, () => 'Shown on the city page.')}>Show it</button> : null}
                      </div>
                    ) : null}
                    {e.pitch ? <p className="dl-pitch">{e.pitch}</p> : null}
                    {productNames(e.products).length ? <p className="dl-built"><span>Built with</span> {productNames(e.products).map((n) => <span key={n} className="dl-prod">{n}</span>)}</p> : null}
                  </div>
                  <p className="dl-num">{n.big}<small>{n.small}</small></p>
                  {s.can.host ? (
                    <div className="dl-ent-more">
                      <More label={'More for ' + e.name} items={[
                        !e.check && c.buildStart != null ? { label: 'Run the checks', off: busy === k, run: () => run(k, 'entry.check', { city: c.id, no: e.no }, () => 'Checked.') } : null,
                        { label: 'Take the screenshot again', off: busy === k, run: () => run(k, 'entry.picture', { city: c.id, no: e.no }, () => 'A new screenshot and video are taken from the project’s page.') },
                        !e.hidden && !e.held ? { label: 'Hold until a host clears it', off: busy === k, run: () => run(k, 'entry.hold', { city: c.id, no: e.no }, () => e.name + ' is off the public list until someone clears it.') } : null,
                        { label: e.hidden ? 'Show on the city page' : 'Hide from the city page', off: busy === k, run: () => run(k, e.hidden ? 'entry.show' : 'entry.hide', { city: c.id, no: e.no }, () => e.hidden ? 'Shown again on the city page.' : 'Hidden from the city page and the ranking.') },
                      ]} />
                    </div>
                  ) : null}
                </div>
                {e.flags.length ? <ul className="dk-flags dl-flags" aria-label="Signs on the votes">{e.flags.map((fl) => <li key={fl}>{FLAG_WORDS[fl] || fl}</li>)}</ul> : null}
                {e.check ? <CheckPanel e={e} c={c} now={now} act={act} host={s.can.host} open={toCheck(e)} /> : null}
                {budget && !e.hidden ? (
                  <div className="dl-scout">
                    <span className="dl-scout-n" id={'dk-jv-' + e.no}><b className="dl-n">{mine}</b> of yours</span>
                    <Toolbar className="dl-scout-k" aria-label={'Your votes on ' + e.name}>
                      <ToolbarButton className="fm-b" disabled={!open || busy === k || !(mine > 0)} aria-label={'Take one vote back from ' + e.name} onClick={() => run(k, 'scout.vote', { city: c.id, no: e.no, delta: -1 })}>−1</ToolbarButton>
                      <ToolbarButton className="fm-b" disabled={!open || busy === k || left < 1} aria-label={'Give ' + e.name + ' one vote'} onClick={() => run(k, 'scout.vote', { city: c.id, no: e.no, delta: 1 })}>+1</ToolbarButton>
                      <ToolbarButton className="fm-b" disabled={!open || busy === k || left < 5} aria-label={'Give ' + e.name + ' five votes'} onClick={() => run(k, 'scout.vote', { city: c.id, no: e.no, delta: 5 })}>+5</ToolbarButton>
                    </Toolbar>
                  </div>
                ) : null}
                {scores && !e.hidden ? (
                  <div className="dk-scores dl-scores">
                    {f.criteria.map((cr) => {
                      const pk = e.no + ':' + cr.id, v0 = pk in pend ? pend[pk] : scores[String(e.no)]?.[cr.id];
                      return (
                        <div key={cr.id} className="dk-score" role="group" aria-label={cr.name + ' for ' + e.name}>
                          <span>{cr.name}</span>
                          {[1, 2, 3, 4, 5].map((v) => <button key={v} type="button" aria-pressed={v0 === v} className="dk-sc" disabled={!open} aria-label={cr.name + ': ' + v} onClick={() => score(e, cr.id, v0 === v ? null : v)}>{v}</button>)}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {links.length ? (
                  <div className="dl-links" role="group" aria-label={'Links for ' + e.name}>
                    {links.map((l) => <a key={l.label} className="dl-link" href={l.href} target="_blank" rel="noreferrer" aria-label={l.aria + ' (opens in a new tab)'}>{l.label}<IconOut /></a>)}
                  </div>
                ) : null}
                <Status said={said} k={k} />
              </li>
            );
          })}
        </ul>
      ) : all.length ? (
        <div className="dk-empty"><b>Nothing matches</b>{show === 'look' ? 'No entry is waiting for a look.' : show === 'cleared' ? 'No entry has been cleared yet.' : show === 'voted' ? (scores ? 'You have not scored a project yet.' : 'You have not put votes on a project yet.') : 'No project or builder has “' + q + '”.'} <button type="button" className="dk-t" onClick={() => { setQ(''); setShow('all'); }}>Show every entry</button></div>
      ) : <div className="dk-empty"><b>No entries yet</b>They appear here the moment someone submits, from the web or an agent.</div>}
      {s.can.host && s.deleted?.length ? (
        <section className="dl-del" aria-labelledby="dk-del">
          <h3 className="dl-del-h" id="dk-del">Deleted by their builders <small>{s.deleted.length}</small></h3>
          <p className="dk-note">Kept in case a delete was a mistake. Restore puts it back with its number and votes, while its builder has no other entry.</p>
          <ul className="dl-del-list">
            {s.deleted.map((x) => {
              const k = 'd:' + x.id;
              return (
                <li key={x.id} className="dl-del-row">
                  <div className="dl-del-what">
                    <b title={x.name}>{x.name}</b>
                    <span>{[x.by, x.votes + (x.votes === 1 ? ' vote' : ' votes'), 'deleted ' + ago(x.at, now)].filter(Boolean).join(' · ')}</span>
                  </div>
                  <button type="button" className="fm-b dl-del-b" aria-label={busy === k ? 'Restoring ' + x.name : 'Restore ' + x.name} disabled={busy === k} aria-busy={busy === k || undefined} onClick={() => run(k, 'entry.restore', { city: c.id, id: x.id }, () => x.name + ' is back, with its votes.')}>{busy === k ? 'Restoring…' : 'Restore'}</button>
                  <Status said={said} k={k} />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

/* the entry's picture, and its scroll clip: played while a mouse is over the picture (leaving rewinds it), a tap or
   Enter plays and stops it; never on its own under reduced motion */
function EntPic({ e }: { e: DeskEntry }) {
  const [on, setOn] = useState(false);
  const play = (box: HTMLElement, go: boolean) => {
    const v = box.querySelector('video'); if (!v) return;
    if (go) { v.play().catch(() => {}); setOn(true); } else { v.pause(); v.currentTime = 0; setOn(false); }
  };
  const still = e.picture
    // eslint-disable-next-line @next/next/no-img-element -- the entry's picture from our bucket
    ? <img src={e.picture} alt="" loading="lazy" />
    : <span className="is-empty">{(e.name.trim()[0] || '?').toUpperCase()}</span>;
  if (!e.clip) return <span className="dl-pic" aria-hidden="true">{still}</span>;
  return (
    <button type="button" className={'dl-pic has-clip' + (on ? ' is-on' : '')} aria-label={(on ? 'Stop ' : 'Play ') + e.name + '’s page clip'} aria-pressed={on}
      onPointerEnter={(x) => { if (x.pointerType === 'mouse' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) play(x.currentTarget, true); }}
      onPointerLeave={(x) => { if (x.pointerType === 'mouse') play(x.currentTarget, false); }}
      onClick={(x) => { if (!(x.nativeEvent as PointerEvent).pointerType || (x.nativeEvent as PointerEvent).pointerType !== 'mouse') play(x.currentTarget, !on); }}>
      {still}
      <video src={e.clip} muted loop playsInline preload="none" poster={e.picture ?? undefined} tabIndex={-1} />
      <span className="dl-play" aria-hidden="true">{on ? 'Playing' : 'Clip'}</span>
    </button>
  );
}
