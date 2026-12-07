/* /mcp at the host's root (next.config rewrites it here): the one install line for everyone. Without a token it
   answers 401 and the editor signs in through the browser (lib/server/oauth.ts). */
import { handleMcp } from '@/lib/server/mcp';
import { offline } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
const NO = { allow: 'POST', 'cache-control': 'no-store' };

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  return handleMcp(req, undefined, 'root');
}
export function GET() { return new Response(null, { status: 405, headers: NO }); }
export function DELETE() { return new Response(null, { status: 405, headers: NO }); }
export const maxDuration = 300;
