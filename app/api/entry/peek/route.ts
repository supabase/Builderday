/* POST /api/entry/peek { url }: read a demo page's title, description and icon while the person fills in the form, so
   the form can show which page it found and the name the entry will take. Signed in only; the page is fetched once,
   guarded (public addresses, five seconds, 1 MB). The icon is only an address here: the browser shows it from the
   page's own site. A link that fails the submit's checks comes back with the reason. */
import { crossSite, no, ok } from '@/lib/server/http';
import { limited } from '@/lib/server/limit';
import { signedIn } from '@/lib/server/supabase';
import { checkLink } from '@/lib/server/entries';
import { pageFacts } from '@/lib/server/page';
import { urlOK, withScheme } from '@/lib/forms';

export async function POST(req: Request) {
  if (crossSite(req)) return no('Not allowed.', 403);
  const u = await signedIn(); if (!u) return no('Sign in first.', 401);
  /* each peek is two lookups and a page fetch from our server */
  const lim = await limited(req, 'peek', { email: u.email }, { person: [40, 600], ip: [600, 600] }); if (lim) return lim;
  let url = ''; try { url = withScheme(String(((await req.json()) as { url?: string }).url || '').trim()); } catch { return no('Send the link as JSON.'); }
  if (!urlOK(url)) return no('Check the link to your app. Use a full address, like https://my-app.vercel.app.', 400, { field: 'demo' });
  /* the same checks as the submit (it opens, it is public, its site is not flagged): said under the field at once */
  const link = await checkLink(url);
  if (!link.ok) return ok({ found: false, error: link.error });
  return ok(await pageFacts(url));
}
