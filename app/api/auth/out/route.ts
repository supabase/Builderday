/* POST /api/auth/out: sign out this browser ("Not you? Sign out") */
import { crossSite, no, offline, ok } from '@/lib/server/http';
import { personByAuth } from '@/lib/server/people';
import { endEditorTokens } from '@/lib/server/oauth';
import { cookies } from 'next/headers';
import { COOKIE_PATH, asUser } from '@/lib/server/supabase';
import { DESK_COOKIE } from '@/lib/server/keys';

export async function POST(req: Request) {
  const off = offline(); if (off) return off;
  if (crossSite(req)) return no('Not allowed.', 403);
  const sb = await asUser();
  /* the editor's sign-in ends with the site's: every editor token of this account stops */
  const { data } = await sb.auth.getUser();
  const person = data.user ? await personByAuth(data.user.id) : null;
  if (person) await endEditorTokens(person.id);
  await sb.auth.signOut({ scope: 'local' });
  (await cookies()).delete({ name: DESK_COOKIE, path: COOKIE_PATH });
  return ok({ signedOut: true });
}
