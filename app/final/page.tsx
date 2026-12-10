import { EVENT } from '@/lib/day-data';
import { backendOn } from '@/lib/server/env';
import { finalBoard, finalVoter } from '@/lib/server/final-vote';
import { FINAL_VOTES } from '@/lib/event/desk';
import { FormsProvider } from '@/components/forms/forms-provider';
import { FinalPage } from '@/components/final/final-page';
import fold from '@/saved/fold.config.json';

/* The vote on the finalists (lib/server/final-vote.ts): every closed place's top 3 in a city ranking's look. Anyone
   reads it; anyone who may vote on the city pages votes here. Never indexed, never cached. */
export const metadata = { title: 'The finalists · ' + EVENT.name, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function Page() {
  const board = backendOn() ? await finalBoard(await finalVoter())
    : { budget: FINAL_VOTES, used: 0, rows: [], closed: 0, places: 0, waiting: [], me: 'out' as const, window: { state: 'not' as const, opensAt: null, endsAt: null, now: 0 } };
  return <FormsProvider live={backendOn()} signin={fold.signin === 'on'}><FinalPage initial={board} /></FormsProvider>;
}
