/* GET /api/final/state: whether the vote on the finalists is open and until when, for the home page's dock. Kept a few
   seconds at the edge: every home page asks it. */
import { offline, ok } from '@/lib/server/http';
import { finalWindow } from '@/lib/server/final-vote';

export const dynamic = 'force-dynamic';

export async function GET() {
  const off = offline(); if (off) return off;
  return ok(await finalWindow(), { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=10' } });
}
