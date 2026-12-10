import '@/components/forms/forms.css';
import { EVENT } from '@/lib/day-data';
import { STAFF_DOMAINS } from '@/lib/signin';
import { backendOn } from '@/lib/server/env';
import { teamBoard, teamPerson } from '@/lib/server/team-vote';
import { TeamWall } from '@/components/forms/team-wall';
import { FormsProvider } from '@/components/forms/forms-provider';
import { TeamFinal } from '@/components/final/team-final';
import fold from '@/saved/fold.config.json';

/* The Supabase team's vote on the finalists (lib/server/team-vote.ts): signed in with a team email, every closed
   place's top 3 in the city ranking's look; anyone else, the team sign-in. Never indexed, never cached. */
export const metadata = { title: 'The finalists · ' + EVENT.name, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function Page() {
  const p = backendOn() ? await teamPerson() : null;
  if (!p) return <TeamWall word="Final" title="The finalists" text={'The finalists’ page is for the Supabase team. Sign in with your Supabase account on your @' + (STAFF_DOMAINS[0] || 'supabase.io') + ' email to vote.'} />;
  return <FormsProvider live signin={fold.signin === 'on'}><TeamFinal initial={await teamBoard(p.id)} /></FormsProvider>;
}
