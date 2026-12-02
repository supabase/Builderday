/* the resource document for /mcp under the base: it names the host we serve whole as the authorization server */
import { CORS, resourceMeta } from '@/lib/server/oauth';

export const dynamic = 'force-dynamic';
export function GET(req: Request) { return Response.json(resourceMeta(req, 'site'), { headers: CORS }); }
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
