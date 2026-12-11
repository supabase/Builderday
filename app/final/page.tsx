import { EVENT } from '@/lib/day-data';
import { backendOn } from '@/lib/server/env';
import { finalBoard, finalVoter } from '@/lib/server/final-vote';
import { FormsProvider } from '@/components/forms/forms-provider';
import { FinalLocked, FinalPage } from '@/components/final/final-page';
import fold from '@/saved/fold.config.json';

/* The Supabase team's vote on the finalists (lib/server/final-vote.ts): for Supabase accounts, every closed place's top
   3 in a city ranking's look; anyone else, the same page with the Supabase sign-in in the list's place. Never indexed, never cached. */
export const metadata = { title: 'The finalists · ' + EVENT.name, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function Page() {
  const v = backendOn() ? await finalVoter() : null;
  if (!v) return <FormsProvider live={backendOn()} signin={fold.signin === 'on'}><FinalLocked /></FormsProvider>;
  return <FormsProvider live signin={fold.signin === 'on'}><FinalPage initial={await finalBoard(v)} /></FormsProvider>;
}
