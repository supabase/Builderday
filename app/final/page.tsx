import '@/components/forms/forms.css';
import { EVENT } from '@/lib/day-data';
import { backendOn } from '@/lib/server/env';
import { finalBoard, finalVoter } from '@/lib/server/final-vote';
import { STAFF_DOMAINS } from '@/lib/signin';
import { TeamWall } from '@/components/forms/team-wall';
import { FormsProvider } from '@/components/forms/forms-provider';
import { FinalPage } from '@/components/final/final-page';
import fold from '@/saved/fold.config.json';

/* The Supabase team's vote on the finalists (lib/server/final-vote.ts): for Supabase accounts, every closed place's top
   3 in a city ranking's look; anyone else, the team sign-in. Never indexed, never cached. */
export const metadata = { title: 'The finalists · ' + EVENT.name, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function Page() {
  const v = backendOn() ? await finalVoter() : null;
  if (!v) return <TeamWall word="Final" title="The finalists" text={'The vote on the finalists is for the Supabase team. Sign in with your @' + (STAFF_DOMAINS[0] || 'supabase.io') + ' account to see it.'} />;
  return <FormsProvider live signin={fold.signin === 'on'}><FinalPage initial={await finalBoard(v)} /></FormsProvider>;
}
