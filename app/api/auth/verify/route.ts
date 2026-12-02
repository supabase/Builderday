/* POST /api/auth/verify { email, code }: the six digits; on a match the session is in the cookies */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { limited } from '@/lib/server/limit';
import { emailSignIn } from '@/lib/server/env';
import { EMAIL_OFF } from '@/lib/event/rule';
import { verifyCode } from '@/lib/server/auth';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  if (!emailSignIn()) return no(EMAIL_OFF, 403);
  const b = await body(req);
  /* six digits are a million tries: a handful a quarter hour for one address is plenty for a person */
  const lim = await limited(req, 'verify', { email: str(b?.email, 200) }, { person: [20, 900], ip: [600, 900] }); if (lim) return lim;
  const r = await verifyCode(str(b?.email, 200), str(b?.code, 12));
  return r.ok ? ok({ signedIn: true }) : no(r.error, 401);
}
