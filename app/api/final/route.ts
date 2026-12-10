/* The Supabase team's vote on the finalists, for Supabase accounts only (lib/server/final-vote.ts).
   GET /api/final: every closed place's finalists with the votes on them, and the reader's own.
   POST /api/final { city, entry (its number), on }: a vote, or taking it back. */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { finalBoard, finalVoter, finalVote } from '@/lib/server/final-vote';

export const dynamic = 'force-dynamic';
const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } };
const NOT = 'Sign in with your Supabase account to see the finalists.';

export async function GET() {
  const off = offline(); if (off) return off;
  const v = await finalVoter();
  if (!v) return no(NOT, 401);
  return ok(await finalBoard(v), NO_STORE);
}

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const v = await finalVoter();
  if (!v) return no(NOT, 401);
  const b = await body(req); const city = str(b?.city, 40), n = Number(b?.entry);
  if (!city || !Number.isFinite(n)) return no('Say which project.');
  const r = await finalVote(v, city, n, b?.on !== false);
  if (!r.ok) return no(r.error, r.status);
  return ok(await finalBoard(v), NO_STORE);
}
