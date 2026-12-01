'use client';
import type { HomeCity } from '@/lib/home';

/* The Sheet's parts the final still draws: a city's top 3 with the judge mark, and whether a city is live. */

/* ---------------- a city's top 3 ---------------- */
/* a judge's mark: a small outlined square and how many of the votes are judges' */
export function JudgeMark({ j, long }: { j: number; long?: boolean }) {
  if (!j) return null;
  return (
    <span className="inline-flex flex-none items-center gap-1 text-ink-2 tabular-nums" title={j + ' from judges'}>
      <i className="inline-block size-[7px] edge-ink-2" aria-hidden="true" />
      {long ? <span>{j} from judges</span> : <><span aria-hidden="true">{j}</span><span className="sr-only">{j} from judges</span></>}
    </span>
  );
}
export function liveOf(x: HomeCity): boolean { return x.state === 'build' || x.state === 'vote'; }
