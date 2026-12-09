/* What a press does: one pure function from (deck, row, city, action, now) to the new row and, for the presses that
   set the city's clock, the new city times. Both drivers call it, so a press means the same thing on the lab's local
   driver and on the Realtime one. Times are ms. Pure. */

import { stepsOf, visible } from './deck';
import type { CityLive, SceneRow, StageAction, StageRow } from './types';

export type ActOut = { row: StageRow; city?: Partial<CityLive>; ask?: string } | null;

/* where building ends when the host starts the clock: the deadline the wall said, if the full building time still fits
   before it (it is rounded up to five minutes); otherwise the full building time from now. Never shorter: counts show
   and scouts vote from minute 60 of the block, so a short block would lose them. */
function buildEndFor(row: StageRow, city: CityLive, now: number): number {
  const d = row.timer.deadline, min = city.build_min * 60000;
  return d && d - now >= min ? d : now + min;
}
export const started = (c: CityLive) => c.build_start !== null;

/* the question a press asks before it is done (Start building, Close voting); null when it asks nothing */
export function askOf(deck: SceneRow[], row: StageRow, city: CityLive, a: StageAction, cityName: string, at: (ms: number) => string, now: number): string | null {
  const s = visible(deck).find((x) => x.id === row.scene);
  if (a.t === 'start' || (a.t === 'next' && s?.kind === 'building' && !started(city)))
    return started(city) ? null : 'Start the clock for ' + cityName + '? Building ends at ' + at(buildEndFor(row, city, now)) + '. This cannot be undone.';
  if (a.t === 'close') return 'Close voting in ' + cityName + ' now? This cannot be undone.';
  return null;
}

export function act(deck: SceneRow[], row: StageRow, city: CityLive, a: StageAction, now: number, by: string | null, talkMin = 2): ActOut {
  const v = visible(deck), i = Math.max(0, v.findIndex((s) => s.id === row.scene)), s = v[i];
  const out = (r: Partial<StageRow>, c?: Partial<CityLive>): ActOut => ({ row: { ...row, ...r, updated_at: now, updated_by: by }, city: c });
  const go = (j: number, step: number): ActOut => { const t = v[j]; return t ? out({ scene: t.id, step, timer: { ...row.timer, ends_at: null, paused_left: null } }) : null; };
  const startClock = (): ActOut => {
    if (started(city)) return null;
    const end = buildEndFor(row, city, now);
    /* the wall says the deadline the clock keeps */
    return out({ timer: { ...row.timer, deadline: end } }, { build_start: now, build_end: end, vote_end: end + city.vote_after * 60000 });
  };
  switch (a.t) {
    case 'next': {
      if (!s) return go(0, 0);
      /* Building's next press starts the clock (once, asked first); after that it moves on */
      if (s.kind === 'building' && !started(city)) return startClock();
      if (row.step + 1 < stepsOf(s)) return out({ step: row.step + 1, timer: row.timer });
      return go(i + 1, 0);
    }
    case 'back': {
      if (!s) return go(0, 0);
      if (row.step > 0) return out({ step: row.step - 1, timer: row.timer });
      const p = v[i - 1]; return p ? go(i - 1, stepsOf(p) - 1) : null;
    }
    case 'jump': return a.i >= 0 && a.i < v.length ? go(a.i, 0) : null;
    case 'to': {
      const j = v.findIndex((x) => x.id === a.scene);
      if (j < 0 || !Number.isInteger(a.step) || a.step < 0 || a.step >= stepsOf(v[j])) return null;
      /* within the same scene the talk timer goes on, as with Next and Back */
      return j === i ? out({ step: a.step, timer: row.timer }) : go(j, a.step);
    }
    case 'blank': return out({ blank: !row.blank });
    case 'qr': return out({ timer: { ...row.timer, qr: !row.timer.qr } });
    case 'chart': return out({ chart_on: !row.chart_on });
    case 'start': return startClock();
    case 'add': {
      if (!started(city) || !city.build_end || !city.vote_end) return null;
      const ms = a.min * 60000;
      /* while building: building and voting both move; once building has closed: voting only */
      if (now < city.build_end) return out({}, { build_end: city.build_end + ms, vote_end: city.vote_end + ms });
      if (now < city.vote_end) return out({}, { vote_end: city.vote_end + ms });
      return null;
    }
    case 'close': {
      if (!started(city) || !city.vote_end || now >= city.vote_end) return null;
      return out({}, { build_end: Math.min(city.build_end ?? now, now), vote_end: now });
    }
    case 'talk': {
      /* running or over time, a press stops it; the next press starts a fresh one for the next finalist */
      const on = !!row.timer.ends_at;
      return out({ timer: { ...row.timer, ends_at: on ? null : now + talkMin * 60000, paused_left: null } });
    }
    case 'view': return out({ timer: { ...row.timer, view: a.v } });
    /* Live's view: a host's pick of view lets go of a held project */
    case 'live': return out({ timer: { ...row.timer, live: a.v, pick: null, pick_at: null } });
    case 'pick': return out({ timer: { ...row.timer, pick: a.id, pick_at: a.id ? now : null } });
    /* the showcase by hand: a press moves one project on or back (the wall wraps it round its list); 0 hands it back */
    case 'show': return s?.kind === 'showcase' ? out({ timer: { ...row.timer, show: a.d === 0 ? null : (row.timer.show ?? (a.d > 0 ? -1 : 0)) + a.d } }) : null;
  }
}
