/* GET /api/checks: the entry checks' round (lib/server/checks.ts sweep), every five minutes from Vercel's cron: entries
   in places that are building and not read for ten minutes, and once each after a place closes. With CRON_SECRET set,
   only Vercel's cron (which sends it) may run it; the round is safe to run twice (it skips what it read lately). */
import { no, ok } from '@/lib/server/http';
import { sweep } from '@/lib/server/checks';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== 'Bearer ' + secret) return no('Not allowed.', 401);
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return ok({ checked: 0, swept: 0 });
  return ok(await sweep());
}

export const maxDuration = 60;
export const dynamic = 'force-dynamic';
