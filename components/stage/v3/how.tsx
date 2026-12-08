'use client';
import { EVENT } from '@/lib/day-data';
import { HOW_STEPS, RULES } from '@/lib/stage/deck';
import { In } from '../parts';
import type { P } from './scenes';

/* How it works (owner, 2026-12-04): the 90-minute block drawn on the same timeline the room then watches on Live, one
   beat a press: the minutes, building (the whole block), voting (from the start, counts hidden), minute 60 (the counts
   show), minute 90 (everything closes, the top 3 demo, the hosts decide). Minutes only, never a clock
   time: nobody knows when the host will press Start. The last press is the rules. */

const BEATS: { a: string; b: string }[] = [
  { a: '90 minutes', b: 'to build and vote.' },
  { a: 'Build and submit', b: 'You have 90 minutes. Submit before the end.' },
  { a: 'Anyone can vote', b: 'In this room or online. You cannot see the counts yet.' },
  { a: 'Counts show at 60 minutes', b: 'Everyone can see the ranking.' },
  { a: 'Voting closes at 90 minutes', b: 'The top 3 show their project. The judges pick the winner.' },
];

export function How(p: P) {
  const step = Math.min(p.step, HOW_STEPS.length - 1);
  if (step === HOW_STEPS.length - 1) return <Rules />;
  const M = p.city.build_min, show = EVENT.showAt ?? 60, b = BEATS[step];
  const x = (m: number) => (Math.max(0, Math.min(M, m)) / M) * 100 + '%';
  const ticks = [0, 15, 30, 45, 60, 75, M].filter((v, i, a) => v <= M && a.indexOf(v) === i);
  return (
    <div className="v3-sc v3-how" data-step={step}>
      <h1 className="v3-two v3-d" key={step}><span>{b.a}</span><span className="v3-g">{b.b}</span></h1>
      <div className="v3-lanes" aria-hidden="true">
        <div className="v3-lane" data-on={step >= 1 ? '' : undefined}>
          <span className="v3-l">Build</span>
          <span className="v3-lane-t"><i className="v3-lane-b" style={{ left: 0, width: '100%' }} /></span>
        </div>
        {/* the vote bar only from "Anyone can vote" on; its place is kept so nothing moves when it arrives */}
        <div className="v3-lane" data-on={step >= 2 ? '' : undefined} style={{ opacity: step >= 2 ? 1 : 0, transition: 'opacity var(--st-enter) var(--ease)' }}>
          <span className="v3-l">Vote</span>
          <span className="v3-lane-t">
            <i className="v3-lane-b v3-lane-hid" style={{ left: 0, width: x(show) }} />
            <i className={'v3-lane-b v3-lane-g' + (step >= 3 ? '' : ' v3-lane-wait')} style={{ left: x(show), width: `calc(100% - ${x(show)})` }} />
          </span>
        </div>
        <div className="v3-lane v3-lane-axis">
          <span />
          <span className="v3-lane-t">
            <i className="v3-lane-ax" />
            {ticks.map((m) => <b key={m} className="v3-lane-tk" data-on={(step >= 3 && m === show) || (step >= 4 && m === M) ? '' : undefined} style={{ left: x(m) }}><span className="v3-num">{String(m).padStart(2, '0')}</span></b>)}
          </span>
        </div>
      </div>
    </div>
  );
}

function Rules() {
  return (
    <div className="v3-sc v3-needs" data-who="">
      <h1 className="v3-two v3-h"><span>Three rules.</span></h1>
      <ol className="v3-rows v3-rows-2">
        {RULES.map((r, i) => <In key={r} i={i} as="li"><span className="v3-n">{String(i + 1).padStart(2, '0')}</span><span className="v3-h">{r}</span></In>)}
      </ol>
      <In i={RULES.length} as="div" className="v3-public">
        <p className="v3-l"><span className="v3-dot v3-dot-on" aria-hidden="true" />Voting is public</p>
        <p className="v3-b">Anyone with the link can vote, in this room or online. Share your project. To vote, sign in with Supabase.</p>
      </In>
    </div>
  );
}
