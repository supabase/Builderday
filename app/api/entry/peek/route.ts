/* POST /api/entry/peek { url }: read a preview page's title, description and icon while the person fills in the form,
   so they see what the entry will be called. Signed in only. The icon is only an address here: the browser shows it from
   the page's own site. */
import { no, ok } from '@/lib/server/http';
import { authUser } from '@/lib/server/supabase';
import { pageFacts } from '@/lib/server/page';
import { urlOK, withScheme } from '@/lib/forms';

export async function POST(req: Request) {
  if (!(await authUser())) return no('Sign in first.', 401);
  let url = ''; try { url = withScheme(String(((await req.json()) as { url?: string }).url || '').trim()); } catch { return no('Send the link as JSON.'); }
  if (!urlOK(url)) return no('Check the link. It needs to be a full web address.', 400, { field: 'demo' });
  return ok(await pageFacts(url));
}
