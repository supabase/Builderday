/* the resource document for /mcp at the host's root (next.config rewrites /.well-known/oauth-protected-resource here) */
import { CORS, resourceMeta } from '@/lib/server/oauth';

export const dynamic = 'force-dynamic';
export function GET(req: Request) { return Response.json(resourceMeta(req, 'root'), { headers: CORS }); }
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
