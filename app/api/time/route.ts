/* The server's time, for pages to set their countdowns by (lib/server-clock.ts): a visitor's computer clock can be off. */
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ now: Date.now() }, { headers: { 'Cache-Control': 'no-store' } });
}
