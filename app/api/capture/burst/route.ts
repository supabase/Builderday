/* GET /api/capture/burst?n=&kind=rest|rpc: n database calls at once from this function, timed. For the page readers' secret only;
   a measuring tool for the load runs, removed after them. */
import { timingSafeEqual } from 'node:crypto';
import { admin } from '@/lib/server/supabase';

export async function GET(req: Request) {
  const secret = process.env.CAPTURE_WORKER_SECRET || '';
  const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + secret);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return new Response('no', { status: 401 });
  const q = new URL(req.url).searchParams, n = Math.min(4000, Number(q.get('n')) || 100), kind = q.get('kind') || 'rest';
  const db = admin(), ms: number[] = [];
  const t0 = performance.now();
  const rs = await Promise.all(Array.from({ length: n }, async () => {
    const t = performance.now();
    const r = kind === 'rpc' ? await db.rpc('lease_submission', { sid: '00000000-0000-0000-0000-000000000000', secs: 1 }) : await db.from('cities').select('id, build_start').eq('id', 'load-a').maybeSingle();
    ms.push(performance.now() - t);
    return r.error ? 'err' : 'ok';
  }));
  const wall = performance.now() - t0, s = ms.sort((a, b) => a - b), at = (p: number) => Math.round(s[Math.floor(p * (s.length - 1))]);
  return Response.json({ n, kind, wall: Math.round(wall), rps: Math.round((n / wall) * 1000), p50: at(0.5), p95: at(0.95), ok: rs.filter((x) => x === 'ok').length, region: process.env.VERCEL_REGION });
}
export const dynamic = 'force-dynamic';
export const maxDuration = 120;
