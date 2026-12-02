/* the authorization server document for /mcp at the host's root (next.config rewrites the root .well-known paths here) */
import { CORS, serverMeta } from '@/lib/server/oauth';

export const dynamic = 'force-dynamic';
export function GET(req: Request) { return Response.json(serverMeta(req, 'root'), { headers: CORS }); }
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
