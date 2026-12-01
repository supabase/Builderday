/* POST /api/entry/peek { url }: read a demo page's title, description and icon while the person fills in the form, so
   the name and pitch can start from the page's own. Signed in only; the page is fetched once, guarded (public
   addresses, five seconds, 1 MB). The icon is only an address here: the browser shows it from the page's own site. */
import { no, ok } from '@/lib/server/http';
import { authUser } from '@/lib/server/supabase';
import { guarded } from '@/lib/server/entries';
import { urlOK, withScheme } from '@/lib/forms';

const unent = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_m, n: string) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();

export async function POST(req: Request) {
  if (!(await authUser())) return no('Sign in first.', 401);
  let url = ''; try { url = withScheme(String(((await req.json()) as { url?: string }).url || '').trim()); } catch { return no('Send the link as JSON.'); }
  if (!urlOK(url)) return no('Check the link. It needs to be a full web address.', 400, { field: 'demo' });
  const page = await guarded(url, 'text/html', 1_000_000);
  if (!page || page.type.indexOf('html') < 0) return ok({ found: false });
  const html = new TextDecoder().decode(page.body);
  const meta = (k: string) => { const tag = new RegExp('<meta[^>]+(?:property|name)=["\']' + k + '["\'][^>]*>', 'i').exec(html)?.[0]; const v = tag?.match(/content=["']([^"']*)["']/i)?.[1]; return v ? unent(v) : ''; };
  const title = unent(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '') || meta('og:title');
  const description = meta('description') || meta('og:description');
  /* the icon: an SVG, then the largest sized icon, then a touch icon, then /favicon.ico */
  const links = [...html.matchAll(/<link[^>]+>/gi)].map((m) => m[0]).filter((t) => /rel=["'][^"']*icon[^"']*["']/i.test(t));
  const score = (t: string) => (/svg/i.test(t) ? 1e4 : Math.max(0, ...((/sizes=["']([^"']+)["']/i.exec(t)?.[1] || '').split(/\s+/).map((x) => parseInt(x, 10) || 0))) || (/apple-touch/i.test(t) ? 180 : 16));
  const best = links.sort((a, b) => score(b) - score(a))[0]?.match(/href=["']([^"']+)["']/i)?.[1];
  let icon = ''; try { icon = new URL(best ? unent(best) : '/favicon.ico', page.final).toString(); } catch {}
  if (!/^https?:/.test(icon)) icon = '';
  return ok({ found: true, title: title.slice(0, 120), description: description.slice(0, 300), icon, final: page.final });
}
