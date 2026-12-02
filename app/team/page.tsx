import { notFound } from 'next/navigation';
import '@/components/forms/forms.css';
import { EVENT, RUN } from '@/lib/day-data';
import { TeamWall } from '@/components/forms/team-wall';

/* The team sign-in of a run-through (lib/day-data.ts RUN). proxy.ts shows it under any page's own address until
   someone with a Supabase team email is signed in; signing in reloads that page. Builder Day itself has no such page. */
export const metadata = { title: EVENT.name, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function Page() {
  if (!RUN) notFound();
  return <TeamWall />;
}
