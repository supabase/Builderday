/* GET /api/desk/state?event=<id>&city=<id>&tab=<id>: what the desk shows, by role: the events, one event, or one of
   its places, with the heavy parts the tab needs. Never cached by anyone in between; an unchanged answer is a 304 by
   its ETag, so a poll that finds nothing new costs the screen nothing. Runs in Tokyo, beside the database. */
import { createHash } from 'node:crypto';
import { no, offline } from '@/lib/server/http';
import { deskUser } from '@/lib/server/roles';
import { deskState } from '@/lib/server/desk';

export const dynamic = 'force-dynamic';
export const preferredRegion = 'hnd1';

export async function GET(req: Request) {
  const off = offline(); if (off) return off;
  const d = await deskUser();
  if ('error' in d) return no(d.error, d.status);
  const q = new URL(req.url).searchParams;
  const body = JSON.stringify(await deskState(d, { event: q.get('event'), city: q.get('city'), tab: q.get('tab') }));
  const tag = '"' + createHash('sha1').update(body).digest('base64url').slice(0, 22) + '"';
  const headers = { 'Cache-Control': 'private, no-cache', ETag: tag, Vary: 'Cookie' };
  if (req.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers });
  return new Response(body, { status: 200, headers: { ...headers, 'content-type': 'application/json' } });
}
