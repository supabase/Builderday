/* POST /api/capture/done {worker, id, ok, meta | error}: a page reader hands a page back. The submit's run goes on
   (the checks, then shown or kept for a host) after the answer. */
import { after } from 'next/server';
import { no, ok } from '@/lib/server/http';
import { readerAllowed, outOf } from '@/lib/server/capture-api';
import { captureBack } from '@/lib/server/submit-job';

export async function POST(req: Request) {
  if (!readerAllowed(req)) return no('Not allowed.', 401);
  const b = (await req.json().catch(() => ({}))) as { worker?: string; id?: string; ok?: boolean; meta?: Record<string, unknown>; error?: string; paths?: Record<string, string> };
  const w = String(b.worker || ''), id = String(b.id || '');
  if (!w || !/^[0-9a-f-]{36}$/i.test(id)) return no('Which page?', 400);
  const out = b.ok && b.meta ? await outOf(id, b.meta) : undefined;
  after(() => captureBack(id, w, { ok: !!b.ok && !!out, out, error: b.error }));
  return ok({ taken: true });
}
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
