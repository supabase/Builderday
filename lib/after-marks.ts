import { useEffect, useRef, type RefObject } from 'react';
import { serverNow } from './server-clock';

/* Reads again just after each upcoming moment (ms): at 0.3 s and 1.5 s past it. The server decides what is hidden at the
   moment it answers, so the reveal's counts and the close's order come with the first read after; the second covers a
   browser clock a little ahead of the server's. A read once set is kept until it fires, however often the moments are
   handed in again (each new snapshot hands them in), and only a page leaving cancels it. */
export function useAfterMarks(on: boolean, marks: readonly number[], read: RefObject<() => void>) {
  const set = useRef(new Map<number, number[]>());
  useEffect(() => {
    if (!on) return;
    const now = serverNow();
    for (const m of marks) {
      if (m < now - 1000 || m - now > 6 * 3600_000 || set.current.has(m)) continue;
      set.current.set(m, [300, 1500].map((d) => window.setTimeout(() => read.current(), Math.max(0, m - now) + d)));
    }
  }, [on, marks, read]);
  useEffect(() => {
    const all = set.current;
    return () => { all.forEach((ids) => ids.forEach((t) => window.clearTimeout(t))); all.clear(); };
  }, [on]);
}
