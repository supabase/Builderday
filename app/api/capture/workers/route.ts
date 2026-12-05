/* The page readers: POST {n, minutes, slots, vcpus} starts n of them, DELETE stops them all, GET lists them. For a super
   admin signed in, or with the cron secret. Started before a place's building begins, stopped after its last submit. */
import { timingSafeEqual } from 'node:crypto';
import { no, ok } from '@/lib/server/http';
import { authUser, admin } from '@/lib/server/supabase';
import { personByAuth, rolesOf } from '@/lib/server/people';
import { startWorkers, stopWorkers } from '@/lib/server/capture';
import { BASE } from '@/lib/routes';

async function allowed(req: Request): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + secret);
    if (got.length === want.length && timingSafeEqual(got, want)) return true;
  }
  const u = await authUser(); const p = u ? await personByAuth(u.id) : null;
  return !!p && (await rolesOf(p.id)).some((r) => r.role === 'super');
}

export async function GET(req: Request) {
  if (!(await allowed(req))) return no('Not allowed.', 401);
  const { data } = await admin().from('capture_workers').select('*').is('stopped_at', null).order('started_at', { ascending: false });
  const now = Date.now();
  return ok({ workers: (data || []).map((w) => ({ id: w.id, slots: w.slots, until: w.until, seen: w.seen_at, alive: !!w.seen_at && now - new Date(w.seen_at as string).getTime() < 30_000, done: w.done, failed: w.failed })) }, { headers: { 'cache-control': 'no-store' } });
}

export async function POST(req: Request) {
  if (!(await allowed(req))) return no('Not allowed.', 401);
  const b = (await req.json().catch(() => ({}))) as { n?: number; minutes?: number; slots?: number; vcpus?: number; site?: string };
  const n = Math.max(1, Math.min(200, Number(b.n) || 1)), minutes = Math.max(5, Math.min(300, Number(b.minutes) || 60));
  const slots = Math.max(1, Math.min(8, Number(b.slots) || 3)), vcpus = [2, 4, 8].indexOf(Number(b.vcpus)) >= 0 ? Number(b.vcpus) : 2;
  /* the readers ask this deployment itself (its own host and base path), never through a proxy in front of it */
  const site = /^https:\/\/[\w.-]+\.vercel\.app(\/[\w/-]*)?$/.test(String(b.site || '')) ? String(b.site).replace(/\/+$/, '') : new URL(req.url).origin + BASE;
  try { return ok(await startWorkers(n, { minutes, slots, vcpus, site })); }
  catch (e) { return no(String((e as Error).message || e), 500); }
}

export async function DELETE(req: Request) {
  if (!(await allowed(req))) return no('Not allowed.', 401);
  return ok({ stopped: await stopWorkers() });
}
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
