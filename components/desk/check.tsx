'use client';
/* An entry's checks, for the hosts: where it stands and why, each reason with where to look, GitHub's pushes on the
   building clock, what to do in the room, the builder's word, and the decision (Cleared, or Removed with a reason the
   builder reads). A super admin can take a decision back. Judges read it and decide nothing. */
import { useId, useState } from 'react';
import { TIER_WORD, pct, waiting } from '@/lib/event/checks';
import { clockText, type DeskCity, type DeskEntry } from '@/lib/event/desk';
import { Status, usePress } from './parts';
import type { DeskAct } from '@/lib/event/desk';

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
    <figure className="dk-tl">
      <svg viewBox={'0 0 ' + W + ' 56'} role="img" aria-label={label} preserveAspectRatio="none">
        {before ? <rect x={0} y={8} width={pad} height={36} className="dk-tl-band" /> : null}
        {after ? <rect x={W - pad} y={8} width={pad} height={36} className="dk-tl-band" /> : null}
        <line x1={pad} x2={W - pad} y1={44} y2={44} className="dk-tl-axis" />
        {[0, 30, 60, 90].filter((m) => start + m * MIN <= end).map((m) => <line key={m} x1={x(start + m * MIN)} x2={x(start + m * MIN)} y1={44} y2={48} className="dk-tl-axis" />)}
        {k.commits.map((m, i) => <circle key={'c' + i} cx={x(m.at)} cy={14} r={3} className={'dk-tl-commit' + (m.mine ? '' : ' is-other')} />)}
        {k.pushes.map((p, i) => { const h = p.bytes ? 8 + 16 * Math.sqrt(p.bytes / big) : 12; return <rect key={'p' + i} x={x(p.at) - 1.5} y={44 - h} width={3} height={h} className={'dk-tl-push' + (p.kind === 'force' ? ' is-force' : '')} />; })}
      </svg>
      <figcaption>
        <span>{before ? 'Before' : ''}</span><span>{clockText(start, c.offset)} start</span><span>close {clockText(end, c.offset)}</span><span>{after ? 'After' : ''}</span>
      </figcaption>
      <p className="dk-tl-key">Bars: pushes as GitHub received them{k.pushes.some((p) => p.bytes) ? ' (the first one’s height is its size)' : ''}. Dots: commit dates as the builder’s machine wrote them{k.commits.some((m) => !m.mine) ? ' (open: someone else’s)' : ''}.</p>
    </figure>
  );
}

export function CheckPanel({ e, c, now, act, host, sup, open: startOpen }: { e: DeskEntry; c: DeskCity; now: number; act: DeskAct; host: boolean; sup: boolean; open?: boolean }) {
  const { busy, said, run } = usePress(act);
  const [note, setNote] = useState(''), [removing, setRemoving] = useState(false);
  const id = useId(), k = e.check!, key = 'ck:' + e.no, wait = waiting(k.standing);
  const ago = k.checkedAt ? Math.max(0, Math.round((now - k.checkedAt) / MIN)) : null;
  const body = (
    <div className="dk-ck-body">
      {k.signals.length ? <ul className="dk-ck-why">{k.signals.map((s, i) => <li key={s.id + i}><span>{s.say}</span>{s.link ? <a className="dk-t" href={s.link} target="_blank" rel="noreferrer">Look</a> : null}</li>)}</ul> : <p className="dk-note">No reasons found.</p>}
      {k.notes.length ? <ul className="dk-ck-notes">{k.notes.map((s, i) => <li key={s.id + i}>{s.say}{s.link ? <> <a className="dk-t" href={s.link} target="_blank" rel="noreferrer">Look</a></> : null}</li>)}</ul> : null}
      {e.votesClean != null && e.votesClean !== e.votes ? <p className="dk-note"><b>{e.votes}</b> votes · <b>{e.votesClean}</b> without the flagged ones</p> : null}
      {c.buildStart != null ? <Timeline e={e} c={c} /> : null}
      {wait || k.standing === 'cleared' ? <>
        <h4 className="dk-ck-h">In the room</h4>
        <ol className="dk-ck-steps">{k.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </> : null}
      {k.builderNote ? <blockquote className="dk-ck-said"><span>The builder says</span>{k.builderNote}</blockquote> : null}
      {k.review ? (
        <p className="dk-note"><b>{k.review === 'cleared' ? 'Cleared' : 'Removed'}</b>{k.reviewBy ? ' by ' + k.reviewBy : ''}{k.reviewAt ? ' at ' + clockText(k.reviewAt, c.offset) : ''}{k.reviewNote ? ': ' + k.reviewNote : '.'}
          {sup ? <> <button type="button" className="dk-t" disabled={busy === key} onClick={() => run(key, 'entry.reopen', { city: c.id, no: e.no }, () => 'Taken back. The entry is on the list again' + (k.review === 'removed' ? ' and shown.' : '.'))}>Take back</button></> : null}
        </p>
      ) : null}
      {host && wait ? (
        <div className="dk-ck-decide">
          <label className="dk-l" htmlFor={id + '-n'}>{removing ? 'Why it is removed (the builder reads this)' : 'Note'} <small>{removing ? 'Required' : 'Optional'}</small></label>
          <textarea id={id + '-n'} className="fm-i dk-ck-note" rows={2} maxLength={500} value={note} onChange={(x) => setNote(x.target.value)} placeholder={removing ? 'The code was built before the day: their chat history starts last week.' : 'Chat history starts at minute 2; the old commits are from a starter.'} />
          <div className="dk-acts-row">
            {removing ? <>
              <button type="button" className="dk-t is-danger" disabled={busy === key || !note.trim()} onClick={() => run(key, 'entry.remove', { city: c.id, no: e.no, note }, () => { setRemoving(false); setNote(''); return 'Removed. ' + e.name + ' is hidden and its builder can read why.'; })}>Remove {e.name}</button>
              <button type="button" className="dk-t" onClick={() => setRemoving(false)}>Not now</button>
            </> : <>
              <button type="button" className="dk-t" disabled={busy === key} onClick={() => run(key, 'entry.clear', { city: c.id, no: e.no, note }, () => { setNote(''); return 'Cleared. These reasons will not bring it back.'; })}>Cleared</button>
              <button type="button" className="dk-t" onClick={() => setRemoving(true)}>Remove…</button>
            </>}
          </div>
        </div>
      ) : null}
      <Status said={said} k={key} />
      <Status said={said} k={key + ':r'} />
    </div>
  );
  return (
    <details className={'dk-ck is-' + k.standing} open={startOpen || undefined}>
      <summary>
        <b className="dk-ck-tier">{TIER_WORD[k.standing]}</b>
        <span className="dk-ck-pct">{pct(k.score)}</span>
        <span className="dk-ck-at">{k.signals.length ? k.signals.length + (k.signals.length === 1 ? ' reason' : ' reasons') : 'no reasons'}{k.notes.length ? ', ' + k.notes.length + (k.notes.length === 1 ? ' note' : ' notes') : ''}{ago != null ? ' · read ' + (ago < 1 ? 'just now' : ago + ' min ago') : ''}{k.swept ? ' · after the close' : ''}</span>
        {host ? <button type="button" className="dk-t" disabled={busy === key + ':r'} onClick={(x) => { x.preventDefault(); run(key + ':r', 'entry.check', { city: c.id, no: e.no }, () => 'Read again.'); }}>{busy === key + ':r' ? 'Reading…' : 'Check again'}</button> : null}
      </summary>
      {body}
    </details>
  );
}
