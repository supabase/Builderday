/* GET /api/capture/keep: every ten minutes from Vercel's cron, the page readers kept up while places are building. Ten
   readers for each place that is building or about to (lib/server/readers-plan.ts), forty at most,
   none when no place is on; each lives 40 minutes, so the next rounds top it up and the last ones end by themselves.
   Only Vercel's cron (CRON_SECRET) may run it, as /api/checks. */
import { timingSafeEqual } from 'node:crypto';
import { no, ok } from '@/lib/server/http';
import { admin } from '@/lib/server/supabase';
import { startWorkers } from '@/lib/server/capture';
import { EVENT } from '@/lib/day-data';
import { BASE } from '@/lib/routes';
import { readersWanted, type PlaceTimes } from '@/lib/server/readers-plan';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') return no('Not allowed.', 401);
  if (secret) {
    const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + secret);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return no('Not allowed.', 401);
  }
  if (!process.env.CAPTURE_SNAPSHOT || !process.env.CAPTURE_WORKER_SECRET) return ok({ wanted: 0, why: 'capture off' });
  const db = admin(), now = Date.now();
  const { data: places } = await db.from('cities').select('id, planned_start, build_start, vote_end').eq('event', EVENT.id);
  const wanted = readersWanted((places || []) as PlaceTimes[], now);
  /* the readers that will still be there at the next round: heard from lately (or just started), living 12 more minutes */
  const { data: ws } = await db.from('capture_workers').select('id, seen_at, started_at, until').is('stopped_at', null).gt('until', new Date(now + 12 * 60_000).toISOString());
  const have = (ws || []).filter((w) => (w.seen_at && now - Date.parse(w.seen_at as string) < 60_000) || (!w.seen_at && now - Date.parse(w.started_at as string) < 180_000)).length;
  const need = Math.max(0, wanted - have);
  if (!need) return ok({ wanted, have, started: 0 });
  /* the readers ask this deployment itself, never through supabase.com in front of it */
  const host = [process.env.VERCEL_PROJECT_PRODUCTION_URL, new URL(req.url).host, process.env.VERCEL_URL].find((h) => !!h && /\.vercel\.app$/.test(h)) || new URL(req.url).host;
  const r = await startWorkers(need, { minutes: 40, slots: 4, vcpus: 4, site: 'https://' + host + BASE });
  return ok({ wanted, have, started: r.started.length, failed: r.failed });
}

export const maxDuration = 300;
export const dynamic = 'force-dynamic';
