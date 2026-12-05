/* POST /api/capture/claim {worker, n}: a page reader asks for up to n pages to read (lib/server/capture-api.ts).
   Answers { jobs }, or { stop: true } once the reader is told to stop. */
import { after } from 'next/server';
import { no, ok } from '@/lib/server/http';
import { resumeStalled } from '@/lib/server/submit-job';

/* the readers ask every moment: at most every five seconds per instance, an ask also starts again the submits nobody
   is working on (a GitHub retry due, a function cut off), so nothing waits for the five-minute cron */
let kicked = 0;
import { readerAllowed, readerLive, claim } from '@/lib/server/capture-api';

export async function POST(req: Request) {
  if (!readerAllowed(req)) return no('Not allowed.', 401);
  const b = (await req.json().catch(() => ({}))) as { worker?: string; n?: number };
  const w = String(b.worker || '');
  if (!w || !(await readerLive(w))) return ok({ stop: true });
  if (Date.now() - kicked > 5000) { kicked = Date.now(); after(() => resumeStalled(20).then(() => null, () => null)); }
  /* n 0 is a reader whose slots are all busy saying it is alive: it gets no pages */
  const n = Math.max(0, Math.floor(Number(b.n ?? 1)) || 0);
  return ok({ jobs: await claim(w, n) });
}
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
