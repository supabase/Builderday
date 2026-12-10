/* GET /api/final: the finalists with the Supabase team's votes on them, for someone signed in with a team email.
   POST /api/final { city, entry (its number), on }: a team vote, or taking it back. lib/server/team-vote.ts */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { teamBoard, teamPerson, teamVote } from '@/lib/server/team-vote';

export const dynamic = 'force-dynamic';
const NOT = 'Sign in with your Supabase team account to see the finalists.';

export async function GET() {
  const off = offline(); if (off) return off;
  const p = await teamPerson();
  if (!p) return no(NOT, 401);
  return ok(await teamBoard(p.id), { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const p = await teamPerson();
  if (!p) return no(NOT, 401);
  const b = await body(req); const city = str(b?.city, 40), n = Number(b?.entry);
  if (!city || !Number.isFinite(n)) return no('Say which project.');
  const r = await teamVote(p.id, city, n, b?.on !== false);
  if (!r.ok) return no(r.error, r.status);
  return ok(await teamBoard(p.id), { headers: { 'Cache-Control': 'private, no-store' } });
}
