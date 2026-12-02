/* the protected resource document (RFC 9728): which authorization server signs editors in to the MCP server. Served at
   the host's root as /.well-known/oauth-protected-resource[/mcp] (next.config rewrites to ./root), and here for /api/mcp. */
import { CORS, resourceMeta } from '@/lib/server/oauth';

export const dynamic = 'force-dynamic';
export function GET(req: Request) { return Response.json(resourceMeta(req, false), { headers: CORS }); }
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
