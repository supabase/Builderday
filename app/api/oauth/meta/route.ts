/* the authorization server document (RFC 8414, and the OpenID path editors also try): where to register, sign in and
   get the token. At the host's root (next.config rewrites to ./root) for /mcp. */
import { CORS, serverMeta } from '@/lib/server/oauth';

export const dynamic = 'force-dynamic';
export function GET(req: Request) { return Response.json(serverMeta(req, false), { headers: CORS }); }
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
