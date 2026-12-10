/* forms.ts: what the sheets check and write, as pure functions. The checks and the share text. */
import { EVENT } from '@/lib/day-data';
import { at } from '@/lib/routes';

/* under the 4.5 MB a serverless request body may carry, with the form's other fields */
export const MAX_PIC = 4 * 1024 * 1024;
export const PIC_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const RESEND_S = 30;

export function emailOK(v: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()); }
export function withScheme(v: string): string { v = String(v).trim(); return v && !/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? 'https://' + v : v; }
export function urlOK(v: string): boolean { try { const u = new URL(withScheme(v)); return (u.protocol === 'https:' || u.protocol === 'http:') && /\.[a-z]{2,}$/i.test(u.hostname); } catch { return false; } }
export function githubOK(v: string): boolean { try { const u = new URL(withScheme(v)); return /^(www\.)?github\.com$/i.test(u.hostname) && /^\/[\w.-]+\/[\w.-]+/.test(u.pathname); } catch { return false; } }
/* the app link must be where the app runs: people paste their repo, a video or a doc there instead. The reason, or '' */
export function notAnApp(v: string): string {
  let u: URL; try { u = new URL(withScheme(v)); } catch { return ''; }
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  if (/^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/.test(h)) return 'A localhost link only works on your computer. Deploy your app and paste its public link.';
  if (h === 'github.com' || h === 'gitlab.com' || h === 'bitbucket.org') return 'That is your code. Paste the link where your app runs, like https://my-app.vercel.app. The repo goes in the next field.';
  if (/(^|\.)(youtube\.com|youtu\.be|loom\.com|vimeo\.com)$/.test(h)) return 'That is a video. Paste the link where your app runs, like https://my-app.vercel.app. We record the video for you.';
  if (/(^|\.)(docs\.google\.com|drive\.google\.com|figma\.com|canva\.com|notion\.so|notion\.site)$/.test(h)) return 'That is a document or a design. Paste the link where your app runs, like https://my-app.vercel.app.';
  return '';
}
/* a time in the city's own clock with UTC beside it, as the page around the sheet says it; UTC alone without an offset */
export function atCity(d: Date | string | number, off?: number): string {
  const x = d instanceof Date ? d : new Date(d); if (isNaN(x.getTime()) || off == null || off === 0) return utc(d);
  const m = ((x.getUTCHours() * 60 + x.getUTCMinutes() + off) % 1440 + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + ' (' + utc(x) + ')';
}
function utc(d: Date | string | number): string { const x = d instanceof Date ? d : new Date(d); if (isNaN(x.getTime())) return ''; return String(x.getUTCHours()).padStart(2, '0') + ':' + String(x.getUTCMinutes()).padStart(2, '0') + ' UTC'; }
export function ordinal(n: number): string { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function votesText(n: number): string { return Number(n).toLocaleString('en-US') + (n === 1 ? ' vote' : ' votes'); }
export function cityLabel(id: string | null | undefined): string { return String(id || '').split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '); }
export function slugOf(s: string): string { return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'entry'; }

/* the submit form's checks: an empty string means the field is fine */
export type FieldName = 'name' | 'pitch' | 'repo' | 'demo' | 'video' | 'rules';
export const CHECKS: Record<FieldName, (v: string | boolean) => string> = {
  name: (v) => String(v).trim() ? '' : 'Add a project name.',
  pitch: (v) => String(v).trim() ? '' : 'Add a one-line pitch. Say what it does in one sentence.',
  repo: (v) => !String(v).trim() ? 'Add the link to the GitHub repo.' : githubOK(String(v)) ? '' : 'Use the GitHub link to the repo, like https://github.com/you/project.',
  demo: (v) => !String(v).trim() ? 'Add the link where your project runs, so people can try it.' : !urlOK(String(v)) && !notAnApp(String(v)) ? 'Check the link to your app. Use a full address, like https://my-app.vercel.app.' : notAnApp(String(v)),
  video: (v) => !String(v).trim() || urlOK(String(v)) ? '' : 'Check the video link. Use a full address, like https://youtu.be/abc123.',
  rules: (v) => v ? '' : 'Tick the box to submit.',
};
/* an entry's name and pitch, from its preview page: the title's first part (before " | ", " – " and the like) and the
   description cut at a word. A page with no title gets a number instead ("Entry 12": the twelfth in its city), never
   the repository's name. Pure, for the form's line and the server's save alike. */
export function nameFrom(title: string): string {
  const t = wellFormed(title).trim(), first = t.split(/\s[|·–—-]\s/)[0].trim();
  return cut(first || t, 40).trim();
}
export const entryName = (n: number) => 'Entry ' + n;
export function pitchFrom(desc: string, max: number): string {
  const d = wellFormed(desc).trim(); return [...d].length > max ? cut(d, max - 1).replace(/\s+\S*$/, '') + '…' : d;
}
/* text from someone's page, cut by whole characters: slice() counts halves of an emoji, and half an emoji left at the
   end is text the database refuses as JSON (a title ending in 👑 at character 40 did that) */
export const cut = (s: string, n: number) => [...s].slice(0, n).join('');
/* half an emoji (a lone surrogate) anywhere in the text: dropped */
export const wellFormed = (s: string) => s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

/* ---------------- share ---------------- */
export type ShareProject = { name: string; pitch?: string; handle?: string; city?: string; cityName?: string; slug?: string; url?: string; rank?: number | null; votes?: number | null; picture?: string | null };
/* a project's own address, under its city, on whatever host the page is served from (the live site when drawn
   outside a browser) */
const SITE = 'https://hackday-seven.vercel.app';
export function projectURL(p: ShareProject): string {
  if (p.url) return p.url;
  const host = typeof location !== 'undefined' ? location.origin : SITE, slug = p.slug || slugOf(p.name);
  return host + at(p.city ? '/city/' + p.city + '/p/' + slug : '/p/' + slug);
}
export function shareText(p: ShareProject, myHandle: string | null): string {
  const me = myHandle && p.handle === myHandle, where = p.cityName || cityLabel(p.city);
  if (p.rank) return p.name + ' is ' + ordinal(p.rank) + ' in ' + where + ' at ' + EVENT.name + (p.votes != null ? ', with ' + votesText(p.votes) : '') + '.';
  return me ? 'I built ' + p.name + ' at ' + EVENT.name + ' in ' + where + '.' : p.name + ', built at ' + EVENT.name + ' in ' + where + '.';
}
