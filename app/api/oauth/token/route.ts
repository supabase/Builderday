/* POST /api/oauth/token: the editor trades its code (and PKCE verifier) for the account's editor token */
import { CORS, exchange } from '@/lib/server/oauth';
import { offline } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  const f: Record<string, string> = {};
  const type = req.headers.get('content-type') || '';
  try {
    if (type.includes('application/json')) Object.entries(await req.json() as Record<string, unknown>).forEach(([k, v]) => { if (typeof v === 'string') f[k] = v; });
    else new URLSearchParams(await req.text()).forEach((v, k) => { f[k] = v; });
  } catch { return Response.json({ error: 'invalid_request', error_description: 'Could not read the form.' }, { status: 400, headers: CORS }); }
  const r = await exchange(f);
  return r.ok ? Response.json(r.body, { headers: CORS }) : Response.json({ error: r.error, error_description: r.description }, { status: r.status || 400, headers: CORS });
}
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
