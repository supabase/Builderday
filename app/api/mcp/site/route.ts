/* /mcp under the base (next.config rewrites it here): supabase.com/builderday/mcp, the address the install line gives.
   Without a token it answers 401 and points the editor at the resource document under the base (lib/server/oauth.ts). */
import { handleMcp } from '@/lib/server/mcp';
import { offline } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
const NO = { allow: 'POST', 'cache-control': 'no-store' };

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  return handleMcp(req, undefined, 'site');
}
export function GET() { return new Response(null, { status: 405, headers: NO }); }
export function DELETE() { return new Response(null, { status: 405, headers: NO }); }
export const maxDuration = 120;
