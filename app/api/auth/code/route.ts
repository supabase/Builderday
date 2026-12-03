/* POST /api/auth/code { email, next? }: email a six-digit code (and a link that does the same) */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { limited } from '@/lib/server/limit';
import { emailSignIn } from '@/lib/server/env';
import { EMAIL_OFF } from '@/lib/event/rule';
import { sendCode } from '@/lib/server/auth';
import { emailOK } from '@/lib/forms';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  if (!emailSignIn()) return no(EMAIL_OFF, 403);
  const b = await body(req); const email = str(b?.email, 200), next = str(b?.next, 200);
  if (!emailOK(email)) return no('Check the email. It needs an @ and a domain.');
  /* a code costs an email: a few an hour for one address, and a loose net for one connection */
  const lim = await limited(req, 'code', { email }, { person: [6, 3600], ip: [300, 3600] }); if (lim) return lim;
  const r = await sendCode(email, req, next.startsWith('/') ? next : undefined);
  return r.ok ? ok({ sent: true, wait: r.wait }) : no(r.error, r.status ?? (r.wait ? 429 : 502), { wait: r.wait });
}
