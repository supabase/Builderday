/* GET /api/checks: the entry checks' round (lib/server/checks.ts sweep), every five minutes from Vercel's cron: entries
   in places that are building and not read for ten minutes, and once each after a place closes. With CRON_SECRET set,
   only Vercel's cron (which sends it) may run it, and without it production refuses; the round is safe to run twice (it skips what it read lately). */
import { timingSafeEqual } from 'node:crypto';
import { no, ok } from '@/lib/server/http';
import { dbUrl } from '@/lib/server/env';
import { sweep } from '@/lib/server/checks';
import { resumeStalled } from '@/lib/server/submit-job';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  /* no secret set: closed in production, open only on a dev machine */
  if (!secret && process.env.NODE_ENV === 'production') return no('Not allowed.', 401);
  if (secret) {
    const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + secret);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return no('Not allowed.', 401);
  }
  if (!dbUrl()) return ok({ checked: 0, swept: 0 });
  /* up to four minutes: queued captures wait for a sandbox, then the checks get the rest (maxDuration 300) */
  /* submits nobody is working on first (a function cut off), then the checks' round */
  const resumed = await resumeStalled(40);
  return ok({ resumed, ...(await sweep(200_000)) });
}

export const maxDuration = 300;
export const dynamic = 'force-dynamic';
