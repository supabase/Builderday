/* GET /try/in: the way into the test run (lib/test-run.ts). With ?t=, the ticket Builder Day's desk gave a host or admin
   (lib/server/test-run.ts ticketFor): they are signed in here as themselves, with their test places made. With no ticket,
   someone from the Supabase team already signed in on the test run gets every test place. Then the console. */
import { at } from '@/lib/routes';
import { RUN } from '@/lib/day-data';
import { arrive, readTicket } from '@/lib/server/test-run';
import { authUser } from '@/lib/server/supabase';
import { personByAuth } from '@/lib/server/people';
import { isStaff } from '@/lib/signin';
import { offline } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
/* a relative address under the base path (behind supabase.com the host is not ours to name); the cookies set above go with it */
const go = (path: string) => new Response(null, { status: 307, headers: { Location: at(path), 'Cache-Control': 'no-store' } });
const page = (msg: string, status = 400) => new Response('<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Test run</title><body style="font:16px/1.5 system-ui;background:#111;color:#eee;padding:48px;max-width:36em"><h1 style="font-size:20px">Test run</h1><p>' + msg + '</p></body>', { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function GET(req: Request) {
  if (RUN !== 'test') return new Response('Not found', { status: 404 });
  const off = offline(); if (off) return off;
  const t = new URL(req.url).searchParams.get('t');
  let to: string;
  if (t) {
    const k = readTicket(t);
    if (!k) return page('This link has run out (it lasts five minutes). Open the test run again from the desk.', 410);
    const r = await arrive({ p: k.p, e: k.e, n: k.n, c: k.c });
    if (!r.ok) return page(r.error, 403);
    to = r.first;
  } else {
    const u = await authUser();
    if (!u || !isStaff(u.email)) return go('/team');
    const p = await personByAuth(u.id);
    const r = await arrive({ p: p?.id || '', e: u.email, n: p?.name || null, c: 'all' });
    if (!r.ok) return page(r.error, 403);
    to = r.first;
  }
  return go('/try?city=' + encodeURIComponent(to));
}
