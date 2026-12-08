/* POST /api/auth/out: sign out this browser ("Not you? Sign out") */
import { crossSite, no, offline, ok } from '@/lib/server/http';
import { endEditorTokens } from '@/lib/server/oauth';
import { cookies } from 'next/headers';
import { COOKIE_PATH } from '@/lib/server/supabase';
import { endSession, sessionOf } from '@/lib/server/session';
import { DESK_COOKIE } from '@/lib/server/keys';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  if (crossSite(req)) return no('Not allowed.', 403);
  /* the editor's sign-in ends with the site's: every editor token of this account stops */
  const s = await sessionOf();
  if (s) await endEditorTokens(s.id);
  await endSession();
  (await cookies()).delete({ name: DESK_COOKIE, path: COOKIE_PATH });
  return ok({ signedOut: true });
}
