/* page.ts: a preview page's own title, description and icon, read once (guarded: public addresses, five seconds, 1 MB).
   The entry's name and pitch come from here: the page should say what it is. */
import { guarded } from './entries';

const unent = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_m, n: string) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();

export type PageFacts = { found: boolean; title: string; description: string; icon: string; final: string };

export async function pageFacts(url: string): Promise<PageFacts> {
  const page = await guarded(url, 'text/html', 1_000_000);
  if (!page || page.type.indexOf('html') < 0) return { found: false, title: '', description: '', icon: '', final: url };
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
  return { found: true, title: title.slice(0, 120), description: description.slice(0, 300), icon, final: page.final };
}

/* the entry's name and pitch from the page: the title before its " | Site" tail, the description cut at a word.
   With no title at all, the address's own name. */
export function nameAndPitch(f: PageFacts, url: string): { name: string; pitch: string } {
  let name = f.title.split(/\s[|·–—-]\s/)[0].trim().slice(0, 40).trim();
  if (!name) { try { name = new URL(url).hostname.split('.')[0].replace(/[-_]+/g, ' ').slice(0, 40); } catch { name = 'Untitled'; } }
  const d = f.description;
  const pitch = d.length > 100 ? d.slice(0, 99).replace(/\s+\S*$/, '') + '…' : d;
  return { name, pitch };
}
