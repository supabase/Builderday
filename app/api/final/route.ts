/* GET /api/final: every closed place's finalists with the votes on them here; for someone signed in, their own votes.
   POST /api/final { city, entry (its number), on }: a vote, or taking it back; the city pages' rules (lib/server/final-vote.ts). */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { finalBoard, finalVoter, finalVote } from '@/lib/server/final-vote';

export const dynamic = 'force-dynamic';
const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } };

export async function GET() {
  const off = offline(); if (off) return off;
  return ok(await finalBoard(await finalVoter()), NO_STORE);
}

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const v = await finalVoter();
  if (!v) return no('Sign in to vote.', 401);
  const b = await body(req); const city = str(b?.city, 40), n = Number(b?.entry);
  if (!city || !Number.isFinite(n)) return no('Say which project.');
  const r = await finalVote(v, city, n, b?.on !== false);
  if (!r.ok) return no(r.error, r.status);
  return ok(await finalBoard(v), NO_STORE);
}
