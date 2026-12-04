/* GET /api/entry/status?id=<submission>: where the person's own submit stands, step by step (lib/server/submit-job.ts).
   The submit sheet asks every second while it runs; a submit nobody is working on is started again from here. */
import { no, ok } from '@/lib/server/http';
import { authUserFast } from '@/lib/server/supabase';
import { personByAuth } from '@/lib/server/people';
import { statusFor } from '@/lib/server/submit-job';

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return no('Which submit?', 400);
  const u = await authUserFast(); const p = u ? await personByAuth(u.id) : null;
  if (!p) return no('Sign in first.', 401);
  const v = await statusFor(p.id, id);
  return v ? ok({ submission: v }, { headers: { 'cache-control': 'no-store' } }) : no('That submit is not yours.', 404);
}

/* a submit picked up again here runs its checks after the answer */
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
