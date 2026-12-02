/* GET /api/checks: the entry checks' round (lib/server/checks.ts sweep), every five minutes from Vercel's cron: entries
   in places that are building and not read for ten minutes, and once each after a place closes. With CRON_SECRET set,
   only Vercel's cron (which sends it) may run it, and without it production refuses; the round is safe to run twice (it skips what it read lately). */
import { timingSafeEqual } from 'node:crypto';
import { no, ok } from '@/lib/server/http';
import { sweep } from '@/lib/server/checks';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  /* no secret set: closed in production, open only on a dev machine */
  if (!secret && process.env.NODE_ENV === 'production') return no('Not allowed.', 401);
  if (secret) {
    const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + secret);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return no('Not allowed.', 401);
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return ok({ checked: 0, swept: 0 });
  return ok(await sweep());
}

export const maxDuration = 120;
export const dynamic = 'force-dynamic';
