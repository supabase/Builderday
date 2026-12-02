/* run-wall.ts: a run-through (lib/day-data.ts RUN) is for the Supabase team only. proxy.ts walls its pages; the reads
   the pages make from the browser (/api/*, which the proxy skips) ask here. Builder Day itself has no wall. */
import { RUN } from '@/lib/day-data';
import { isStaff } from '@/lib/signin';
import { authUserFast } from './supabase';
import { no } from './http';

/* null to go on; otherwise the answer to send */
export async function runWall(): Promise<Response | null> {
  if (!RUN) return null;
  const u = await authUserFast();
  return u && isStaff(u.email) ? null : no('Sign in with your Supabase team account.', 401);
}

/* a run's answers belong to the person asking, never to a shared cache */
export const cacheIn = (publicValue: string) => (RUN ? 'private, no-store' : publicValue);
