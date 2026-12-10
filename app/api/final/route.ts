/* GET /api/final: every closed place's finalists with the votes on them here; for someone signed in, their own votes.
   GET /api/final?shared=1: the same list for nobody in particular (no own votes), kept two seconds at the edge, so the
   page's refresh every few seconds costs one database read for everyone rather than one each.
   POST /api/final { city, entry (its number), on }: a vote, or taking it back; the city pages' rules (lib/server/final-vote.ts). */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { finalBoard, finalVoter, finalVote } from '@/lib/server/final-vote';

export const dynamic = 'force-dynamic';
const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } };

const SHARED = { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=2, stale-while-revalidate=4' } };

export async function GET(req: Request) {
  const off = offline(); if (off) return off;
  if (new URL(req.url).searchParams.get('shared') === '1') return ok(await finalBoard(null), SHARED);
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
