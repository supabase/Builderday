'use client';
/* An entry's checks, for the hosts: where it stands and why, each reason with where to look, GitHub's pushes on the
   building clock, what to do in the room, the builder's word, and the decision (Cleared, or Removed with a reason the
   builder reads). A host can take a decision back. Scouts read it and decide nothing. */
import { useId, useRef, useState } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { pct, standingOf, waiting } from '@/lib/event/checks';
import { clockText, type DeskCity, type DeskEntry } from '@/lib/event/desk';
import { ago, IconOut, Status, usePress } from './parts';
import type { DeskAct } from '@/lib/event/desk';
import './lists.css';

const MIN = 60000;

/* the 90 minutes as one ruler: every push GitHub received (its own clock) as a solid tick, the commit dates the
   builder's machine wrote as hollow ones; anything before the start sits in the band at the left, anything after the
   close in the band at the right */
function Timeline({ e, c }: { e: DeskEntry; c: DeskCity }) {
  const k = e.check!, start = c.buildStart!, end = c.buildEnd ?? start + c.buildMin * MIN;
  if (!k.pushes.length && !k.commits.length) return null;
  const W = 600, pad = 44, inner = W - pad * 2;
  const x = (t: number) => (t < start ? pad / 2 : t > end + MIN ? W - pad / 2 : pad + ((t - start) / (end - start)) * inner);
  const before = k.commits.some((m) => m.at < start) || k.pushes.some((p) => p.at < start), after = k.pushes.some((p) => p.at > end + MIN);
  const big = Math.max(1, ...k.pushes.map((p) => p.bytes || 0));
  const label = k.pushes.length + (k.pushes.length === 1 ? ' push' : ' pushes') + ' to GitHub and ' + k.commits.length + (k.commits.length === 1 ? ' commit' : ' commits') +
    (before ? ', some dated before the start' : '') + (after ? ', some pushes after the close' : '') + '.';
  return (
    <figure className="dk-tl dl-tl">
      <svg viewBox={'0 0 ' + W + ' 56'} role="img" aria-label={label} preserveAspectRatio="none">
        {before ? <rect x={0} y={8} width={pad} height={36} className="dk-tl-band" /> : null}
        {after ? <rect x={W - pad} y={8} width={pad} height={36} className="dk-tl-band" /> : null}
        <line x1={pad} x2={W - pad} y1={44} y2={44} className="dk-tl-axis" />
        {[0, 30, 60, 90].filter((m) => start + m * MIN <= end).map((m) => <line key={m} x1={x(start + m * MIN)} x2={x(start + m * MIN)} y1={44} y2={48} className="dk-tl-axis" />)}
        {k.commits.map((m, i) => <circle key={'c' + i} cx={x(m.at)} cy={14} r={3} className={'dk-tl-commit' + (m.mine ? '' : ' is-other')} />)}
        {k.pushes.map((p, i) => { const h = p.bytes ? 8 + 16 * Math.sqrt(p.bytes / big) : 12; return <rect key={'p' + i} x={x(p.at) - 1.5} y={44 - h} width={3} height={h} className={'dk-tl-push' + (p.kind === 'force' ? ' is-force' : '')} />; })}
      </svg>
      <figcaption>
        <span>{before ? 'Before' : ''}</span><span>Start {clockText(start, c.offset)}</span><span>Close {clockText(end, c.offset)}</span><span>{after ? 'After' : ''}</span>
      </figcaption>
      <ul className="dl-tl-key">
        <li><i className="is-push" aria-hidden="true" />Pushes as GitHub received them{k.pushes.some((p) => p.bytes) ? ' (height is size)' : ''}</li>
        <li><i className="is-commit" aria-hidden="true" />Commit dates from the builder’s machine{k.commits.some((m) => !m.mine) ? ' (open: someone else’s)' : ''}</li>
      </ul>
    </figure>
  );
}

/* where an entry stands, in the words a host acts on (the score stays in the head's title) */
const STANDS: Record<string, string> = { clear: 'Looks fine', check: 'Needs a look', likely: 'Likely built before the day', cleared: 'Cleared', removed: 'Removed' };

const Look = ({ href }: { href: string }) => <a className="dk-t dl-look" href={href} target="_blank" rel="noreferrer">Look<IconOut /></a>;

export function CheckPanel({ e, c, now, act, host, open: startOpen }: { e: DeskEntry; c: DeskCity; now: number; act: DeskAct; host: boolean; open?: boolean }) {
  const { busy, said, run } = usePress(act);
  const [note, setNote] = useState(''), [removing, setRemoving] = useState(false), [noting, setNoting] = useState(false), [miss, setMiss] = useState(false);
  const writing = removing || noting;
  const area = useRef<HTMLTextAreaElement>(null);
  const id = useId(), k = e.check!, key = 'ck:' + e.no, wait = waiting(k.standing);
  const why = k.signals.length ? k.signals.length + (k.signals.length === 1 ? ' reason' : ' reasons') : 'No reasons';
  const startRemove = () => { setRemoving(true); setMiss(false); requestAnimationFrame(() => area.current?.focus()); };
  const remove = () => {
    if (!note.trim()) { setMiss(true); area.current?.focus(); return; }
    run(key, 'entry.remove', { city: c.id, no: e.no, note }, () => { setRemoving(false); setNote(''); return 'Removed. ' + e.name + ' is hidden and its builder can read why.'; });
  };
  const notes = k.notes.length ? ', ' + k.notes.length + (k.notes.length === 1 ? ' note' : ' notes') : '';
  return (
    <Collapsible className={'dl-ck is-' + k.standing} defaultOpen={startOpen}>
      <div className="dl-ck-head">
        <CollapsibleTrigger className="dl-ck-t" title={'Score ' + pct(k.score)}>
          <i className="dl-ck-dot" aria-hidden="true" />
          <b className="dl-ck-tier">{STANDS[k.standing]}</b>
          <span className="dl-ck-at">{why}{notes}{k.checkedAt ? ' · read ' + ago(k.checkedAt, now) : ''}{k.swept ? ' · after the close' : ''}</span>
          <i className="dl-chev" aria-hidden="true" />
        </CollapsibleTrigger>
        {host ? <button type="button" className="fm-b is-quiet dl-quiet" disabled={busy === key + ':r'} aria-busy={busy === key + ':r'} aria-label={'Check ' + e.name + ' again'} onClick={() => run(key + ':r', 'entry.check', { city: c.id, no: e.no }, () => 'Read again.')}>{busy === key + ':r' ? 'Reading…' : 'Check again'}</button> : null}
      </div>
      <Status said={said} k={key + ':r'} />
      <CollapsiblePanel className="dl-ck-b" keepMounted>
        <div className="dl-ck-body">
          <section className="dl-ck-row">
            <h4>Why</h4>
            <div>
              {k.signals.length ? <ul className="dl-ck-why">{k.signals.map((s, i) => <li key={s.id + i}><span>{s.say}</span>{s.link ? <Look href={s.link} /> : null}</li>)}</ul> : <p className="dl-ck-quiet">The checks found nothing to look at.</p>}
              {k.notes.length ? <ul className="dl-ck-why is-notes">{k.notes.map((s, i) => <li key={s.id + i}><span>{s.say}</span>{s.link ? <Look href={s.link} /> : null}</li>)}</ul> : null}
              {e.votesClean != null && e.votesClean !== e.votes ? <p className="dl-ck-quiet"><b className="dl-n">{e.votes}</b> votes, <b className="dl-n">{e.votesClean}</b> without the flagged ones</p> : null}
            </div>
          </section>
          {c.buildStart != null && (k.pushes.length || k.commits.length) ? <section className="dl-ck-row"><h4>Pushes</h4><Timeline e={e} c={c} /></section> : null}
          {k.builderNote ? <p className="dl-ck-said"><b>{e.by || 'The builder'}</b> wrote: {k.builderNote}</p> : null}
          {wait && k.steps.length ? (
            <section className="dl-ck-row">
              <h4>In the room</h4>
              <ol className="dl-ck-steps">{k.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </section>
          ) : null}
          {k.review ? (
            <section className="dl-ck-row">
              <h4>Decision</h4>
              <div className="dl-ck-done">
                <p><b>{k.review === 'cleared' ? 'Cleared' : 'Removed'}</b>{k.reviewBy ? ' by ' + k.reviewBy : ''}{k.reviewAt ? ' at ' + clockText(k.reviewAt, c.offset) : ''}</p>
                {k.reviewNote ? <p className="dl-ck-said">{k.reviewNote}</p> : null}
                {host ? <button type="button" className="fm-b is-quiet dl-quiet" disabled={busy === key} onClick={() => run(key, 'entry.reopen', { city: c.id, no: e.no }, () => waiting(standingOf(k.score, null)) ? 'Taken back. The checks still flag it, so it waits for a host again, off the public list.' : 'Taken back. The entry is on the list again' + (k.review === 'removed' ? ' and shown.' : '.'))}>Take the decision back</button> : null}
              </div>
            </section>
          ) : null}
          {host && wait ? (
            <section className="dl-ck-decide">
              {writing ? <div className="dl-ck-field">
                <label className="dl-ck-lab" htmlFor={id + '-n'}>{removing ? 'Why it goes. ' + (e.by || 'The builder') + ' reads this.' : 'Your note goes with Clear it. Only hosts and admins read it.'}</label>
                <textarea ref={area} id={id + '-n'} className="fm-i dk-ck-note" rows={2} maxLength={500} value={note}
                  aria-invalid={miss || undefined} aria-describedby={miss ? id + '-err' : undefined}
                  onChange={(x) => { setNote(x.target.value); if (miss && x.target.value.trim()) setMiss(false); }}
                  onKeyDown={(x) => { if ((x.metaKey || x.ctrlKey) && x.key === 'Enter' && removing) { x.preventDefault(); remove(); } }} />
                {miss ? <p className="dk-hint dl-err" id={id + '-err'}>Write why it is removed. The builder reads this.</p> : null}
              </div> : null}
              <div className="dk-acts-row">
                {removing ? <>
                  <button type="button" className="fm-b is-danger" disabled={busy === key} aria-busy={busy === key} onClick={remove}>{busy === key ? 'Removing…' : 'Remove ' + e.name}</button>
                  <button type="button" className="dk-t" onClick={() => { setRemoving(false); setMiss(false); }}>Not now</button>
                </> : <>
                  <button type="button" className="fm-b" disabled={busy === key} aria-busy={busy === key} onClick={() => run(key, 'entry.clear', { city: c.id, no: e.no, note }, () => { setNote(''); setNoting(false); return 'Cleared. These reasons will not bring it back.'; })}>{busy === key ? 'Saving…' : 'Clear it'}</button>
                  <button type="button" className="fm-b is-quiet dl-quiet dl-ck-rm" onClick={startRemove}>Remove…</button>
                  {noting ? <button type="button" className="dk-t" onClick={() => { setNoting(false); setNote(''); }}>No note</button>
                    : <button type="button" className="dk-t" onClick={() => { setNoting(true); requestAnimationFrame(() => area.current?.focus()); }}>Add a note</button>}
                </>}
              </div>
            </section>
          ) : null}
          <Status said={said} k={key} />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
