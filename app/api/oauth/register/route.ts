/* POST /api/oauth/register: an editor registers itself (RFC 7591). Nothing is stored: the client id is its signed record. */
import { CORS, register } from '@/lib/server/oauth';
import { offline } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return Response.json({ error: 'invalid_client_metadata', error_description: 'The body is not JSON.' }, { status: 400, headers: CORS }); }
  const r = register(b || {});
  return r.ok ? Response.json(r.out, { status: 201, headers: CORS }) : Response.json({ error: r.error, error_description: r.description }, { status: 400, headers: CORS });
}
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
