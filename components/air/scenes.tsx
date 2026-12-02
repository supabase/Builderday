'use client';
import { homeAt, type Day } from '@/components/board/day-model';
import { sched, type Sched } from '@/lib/day-data';
import { hhmm } from '@/lib/format';
import { dayEvents, type AirEvent, type AirKind } from './director';

/* The admin's scenes for the home on the day: every kind of thing that can be on air, what the hero does then, and a
   button that moves the clock to one of them in the day being drawn and holds it on air (the pin), so each can be
   looked at for as long as needed. Auto hands the hero back to the director. Only for the ?admin panel. */

export type Pin = { kind: AirKind; i: number; at: number };
type Def = { kind: AirKind | 'many'; label: string; hero: string };

const DEFS: Def[] = [
  { kind: 'next', label: 'Before a city opens', hero: 'The wheel faces the next city and the headline counts down to its start. The ticket says Watch. With no city live there is no column: the wheel has the whole screen.' },
  { kind: 'now', label: 'Quiet while a city is live', hero: 'Nothing new for a while. The wheel rests on the live city that closes first and the headline says who is live and how long is left, with the latest entry. The card keeps the top 3 and the latest line; Show top 10 opens in place.' },
  { kind: 'open', label: 'A city opens', hero: 'The headline says it is open; the ticket turns to Vote now in the city. Its rows are still empty.' },
  { kind: 'entry', label: 'An entry comes in', hero: 'The program card shows the project under the headline, its clip playing. Just in gets the line at the left and the rows under the ticket list the last in. Counts stay hidden (··) until minute 60.' },
  { kind: 'many', label: 'Two or more cities live', hero: 'The wheel stays on one city for a few holds, then turns. The column shows every live city’s top 3 at once, the one on air marked.' },
  { kind: 'counts', label: 'Counts shown (minute 60)', hero: 'The headline names the leader and the program card shows it. The column swaps the arrivals tape for the vote chart, places and counts.' },
  { kind: 'lead', label: 'The lead changes', hero: 'The headline names the new leader; the program card shows it and its row lights in the column.' },
  { kind: 'close', label: 'A city closes (minute 90)', hero: 'The headline names who wins the city and the program card shows it; the rows under the ticket show its top 3. The city reads Closed; the ticket says See top 3 in.' },
  { kind: 'final', label: 'Every city has closed', hero: 'The headline counts the cities and the finalists; the bug reads The final, waiting for the pick.' },
  { kind: 'pick', label: 'The pick', hero: 'The headline names the picked project and the program card shows it; the bug reads Picked and stays on it.' },
];

type Found = Def & { m: number; pin: Pin | null; where: string };

/* one of each kind in this day: the one nearest the middle of the day, so other cities are around it */
function find(day: Day, S: Sched): Found[] {
  const all = dayEvents(homeAt(day, S.pickAt + 1)), mid = (S.first + S.last) / 2;
  const near = (k: AirKind) => all.filter((e) => e.kind === k).sort((a, b) => Math.abs(a.at - mid) - Math.abs(b.at - mid))[0] as AirEvent | undefined;
  const city = (i: number) => homeAt(day, S.first).cs[i]?.name ?? '';
  /* the minute with the most cities live at once */
  let many = S.first, best = 0;
  for (let m = S.first; m < S.last; m += 5) { const n = S.cs.filter((x) => x.start <= m && m < x.end).length; if (n > best) { best = n; many = m; } }
  return DEFS.map((d): Found => {
    if (d.kind === 'many') return { ...d, m: many + 0.5, pin: null, where: best + ' live at ' + hhmm(many) + ' UTC' };
    if (d.kind === 'next') { const x = [...S.cs].sort((a, b) => a.start - b.start)[0]; return { ...d, m: x.start - 20, pin: { kind: 'next', i: S.cs.indexOf(x), at: 0 }, where: city(S.cs.indexOf(x)) + ', 20 min before' }; }
    if (d.kind === 'now') {
      /* the live minute with the longest quiet behind it (the sample day is busy, so the scene holds this state on air
         whether or not the director would have come to rest there) */
      let m = S.first + 1, gap = -1;
      for (let t = S.first + 1; t < S.last; t++) {
        if (!S.cs.some((x) => x.start <= t && t < x.end)) continue;
        const g = t - Math.max(S.first, ...all.filter((e) => e.kind !== 'pick' && e.at <= t).map((e) => e.at));
        if (g > gap) { gap = g; m = t; }
      }
      const i = S.cs.findIndex((x) => x.start <= m && m < x.end);
      return { ...d, m, pin: { kind: 'now', i: Math.max(0, i), at: 0 }, where: hhmm(m) + ' UTC' };
    }
    if (d.kind === 'final') { const m = (S.last + S.pickAt) / 2; return { ...d, m, pin: { kind: 'final', i: 0, at: 0 }, where: hhmm(m) + ' UTC' }; }
    const e = near(d.kind);
    /* a minute past it: the board's clock ticks by whole minutes, and a lead change is counted at the minute's end */
    return e ? { ...d, m: e.at + 1.2, pin: { kind: e.kind, i: e.i, at: e.at }, where: city(e.i) + ', ' + hhmm(e.at) + ' UTC' } : { ...d, m: S.first, pin: null, where: 'not in this day' };
  });
}

/* the panel's part: what is on air now, and the scenes */
export function Scenes({ day, now, pin, onAir, go }: {
  day: Day; now: number; pin: Pin | null; onAir: AirEvent | null;
  /* move the clock to m and hold this on air (null: the director picks) */
  go: (m: number, pin: Pin | null) => void;
}) {
  const S = sched(day), list = find(day, S);
  const kinds: Record<AirKind, string> = { open: 'Opens', entry: 'Entry', counts: 'Counts shown', lead: 'Lead changes', last: 'Last five minutes', close: 'Closes', stand: 'Standings', next: 'Next to open', now: 'Live, quiet', final: 'The final', pick: 'The pick' };
  return (
    <fieldset className="lab-scenes"><legend>What the hero shows</legend>
      <p className="lab-scenes-now">
        <span>{pin ? 'Held' : 'On air'} · {hhmm(now)} UTC</span>
        {onAir ? <b>{kinds[onAir.kind]}: {onAir.text || '…'}</b> : null}
      </p>
      <button type="button" className="lab-scenes-auto" aria-pressed={!pin} onClick={() => go(now, null)}>Auto: the director picks</button>
      <ol>
        {list.map((s) => {
          const on = pin ? s.pin?.kind === pin.kind && s.pin.i === pin.i && s.pin.at === pin.at : s.kind === 'many' ? false : onAir?.kind === s.kind;
          return (
            <li key={s.kind}>
              <button type="button" aria-pressed={on} disabled={!s.pin && s.kind !== 'many'} onClick={() => go(s.m, s.pin)}>
                <span className="lab-scenes-k">{s.label}</span><span className="lab-scenes-w">{s.where}</span>
              </button>
              <p>{s.hero}</p>
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}
