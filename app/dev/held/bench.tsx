'use client';
/* the real held box and the real desk check card, with test data */
import { StillSheet, FM_H } from '@/components/forms/sheet';
import { CheckBox } from '@/components/forms/submit-sheet';
import { CheckPanel } from '@/components/desk/check';
import { builderWords, stepsFor } from '@/lib/event/checks';
import type { EntryCheck } from '@/components/forms/store';
import type { DeskCity, DeskEntry, DeskAct } from '@/lib/event/desk';
import '@/components/desk/desk.css';

const CASES: [string, string[]][] = [['No Supabase', ['no-supabase']], ['Commits before the start, and no Supabase', ['old-commits', 'no-supabase-repo']], ['Private repo', ['gone']], ['Pushes after the close', ['late-push']]];
const sheet = (ids: string[]): EntryCheck => { const w = builderWords(ids); return { standing: 'check', reasons: w.reasons, ready: w.ready, have: w.have, fix: w.fix, note: '', removedWhy: '' }; };
const NOW = Date.now(), START = NOW - 70 * 60000;
const CITY = { id: 'london', name: 'London', offset: 0, buildMin: 90, buildStart: START, buildEnd: null } as unknown as DeskCity;
const entry = (ids: string[], said: string): DeskEntry => ({
  no: 7, name: 'Tide Table', by: 'Ana', votes: 4, votesClean: 4,
  check: { score: 0.5, standing: 'check', signals: ids.map((id) => ({ id, w: 0.5, say: builderWords([id]).reasons[0] || id })), notes: [], pushes: [], commits: [], checkedAt: NOW - 120000, swept: false,
    review: null, reviewNote: '', reviewBy: '', reviewAt: null, builderNote: said, steps: stepsFor(ids) },
} as unknown as DeskEntry);
const act: DeskAct = async () => ({ ok: true } as never);

export function Bench() {
  return (
    <main className="min-h-dvh bg-ground px-4 py-8 text-ink md:px-8">
      <h1 className="text-xl">Held entry: the submit sheet and the desk</h1>
      <div className="mt-8 flex flex-wrap items-start gap-x-10 gap-y-12">
        {CASES.map(([t, ids]) => (
          <figure key={t} className="m-0 grid content-start gap-2">
            <figcaption className="font-mono text-xs text-ink-3">{t}</figcaption>
            <StillSheet label="Entry · London" wide><h2 className={FM_H}>Edit your project</h2><CheckBox c={sheet(ids)} /></StillSheet>
          </figure>
        ))}
        <figure className="m-0 grid content-start gap-2">
          <figcaption className="font-mono text-xs text-ink-3">Removed</figcaption>
          <StillSheet label="Entry · London" wide><h2 className={FM_H}>Edit your project</h2><CheckBox c={{ standing: 'removed', reasons: [], ready: '', note: '', removedWhy: 'Built before the day: the first commit is from last week.' }} /></StillSheet>
        </figure>
      </div>
      <div className="dk mt-16"><div className="grid max-w-[720px] gap-10">
        <CheckPanel e={entry(['no-supabase', 'old-commits'], 'I started from the Supabase Next.js template, then added the tide data.')} c={CITY} now={NOW} act={act} host sup={false} open />
        <CheckPanel e={entry(['late-push'], '')} c={CITY} now={NOW} act={act} host sup={false} open />
      </div></div>
    </main>
  );
}
