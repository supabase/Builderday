/* entries.ts: the one submit, for both doors (the form on a city's page and the editor's MCP tool), with the checks of
   lib/hackday-server.ts really run:
   - the clock: only while building runs in the entry's city, and not while a super admin has paused submissions;
   - one entry per person: a second submit edits the first;
   - the repository (required): GitHub must be able to read it, and it must be made on the day (a block); a fork is a
     flag for the hosts;
   - the demo link: fetched once, guarded; no answer is a flag, never a block.
   The refusal words come from lib/submit.ts, so the form and the tool say the same thing.
   The picture: the person's upload first; with no upload, the demo page's own share image, copied into our bucket, until
   the capture (capture.ts, after the answer) puts a screenshot, a scroll clip and the page's icon in. */
import { lookup } from 'node:dns/promises';
import { lookup as dnsLookup } from 'node:dns';
import { Agent, fetch as ufetch } from 'undici';
import { isIP } from 'node:net';
import { verify, type Draft, type RepoFacts, type Verdict } from '@/lib/submit';
import { githubOK, slugOf, urlOK, withScheme, entryName, PIC_TYPES, MAX_PIC } from '@/lib/forms';
import { CHECKS } from '@/lib/hackday-server';
import { atCity } from '@/lib/forms';
import { admin } from './supabase';
import { EVENT_ID, type Person } from './people';
import { eventById } from './events';
import { mayBuild } from './room';
import { entryOf, entryRowOf, type MyEntry } from './me';
import { forget } from './snapshot';
import { guardKey } from './repo-key';
import { whenLocal } from './time';
import { after } from 'next/server';
import { captureEntry, captureOn } from './capture';
import { checkEntry, setHeld } from './checks';
import { pageFacts, nameAndPitch } from './page';

export type SubmitInput = { name: string; pitch: string; repo: string; demo?: string; video?: string; by?: string };
export type Upload = { bytes: Uint8Array; type: string };
export type SubmitResult = { ok: true; entry: MyEntry; verdict: Verdict; keyFound?: string } | { ok: false; error: string; field?: string; verdict?: Verdict; status?: number };
type Row = Record<string, unknown>;

const T = 5000;
/* a fetch that only goes to public addresses, with a time limit and a size cap */
/* every hop of a redirect is checked before it is followed: a public address that answers 302 to an inside one gets nowhere */
/* the address a connection really uses is checked at the moment it is made, so a name that answered with a public
   address a moment ago and an inside one now (rebinding) gets nowhere */
const publicOnly = new Agent({
  connect: {
    lookup: (host, opts, cb) => {
      dnsLookup(host, { all: true }, (err, addrs) => {
        if (err) return cb(err, '', 4);
        if (!addrs.length || addrs.some((a) => privateIp(a.address))) return cb(Object.assign(new Error('private'), { code: 'PRIVATE' }) as NodeJS.ErrnoException, '', 4);
        return opts?.all ? cb(null, addrs as never, 4) : cb(null, addrs[0].address, addrs[0].family);
      });
    },
  },
});
async function publicFetch(first: URL, init: RequestInit): Promise<Response> {
  let u = first;
  for (let hop = 0; hop < 5; hop++) {
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw Object.assign(new Error('scheme'), { code: 'PRIVATE' });
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
    if (!ips.length || ips.some(privateIp)) throw Object.assign(new Error('private'), { code: 'PRIVATE' });
    const r = await ufetch(u, { ...(init as object), redirect: 'manual', dispatcher: publicOnly } as never) as unknown as Response;
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!to) return r;
    await r.body?.cancel();
    u = new URL(to, u);
  }
  throw Object.assign(new Error('redirects'), { code: 'REDIRECTS' });
}
/* a fetch that only goes to public addresses, with a time limit and a size cap */
export async function guarded(url: string, accept: string, cap: number): Promise<{ type: string; body: Uint8Array; final: string } | null> {
  try {
    const r = await publicFetch(new URL(url), { headers: { accept, 'user-agent': 'SupabaseBuilderDay/1 (entry check)' }, signal: AbortSignal.timeout(T) });
    if (!r.ok || !r.body) return null;
    const reader = r.body.getReader(), parts: Uint8Array[] = []; let n = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > cap) { await reader.cancel(); break; } parts.push(value); }
    const body = new Uint8Array(Math.min(n, cap)); let o = 0; for (const p of parts) { body.set(p.subarray(0, Math.max(0, body.length - o)), o); o += p.length; }
    return { type: (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), body, final: r.url };
  } catch { return null; }
}
function privateIp(ip: string): boolean {
  const low = ip.toLowerCase();
  if (low === '::1' || low === '::' || low.startsWith('fe80:') || low.startsWith('fc') || low.startsWith('fd')) return true;
  /* an IPv4 address inside IPv6 (::ffff:7f00:1 or ::ffff:127.0.0.1) is read as the IPv4 one */
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(low);
  const v4 = hex ? [parseInt(hex[1], 16) >> 8, parseInt(hex[1], 16) & 255, parseInt(hex[2], 16) >> 8, parseInt(hex[2], 16) & 255].join('.') : low.replace(/^::ffff:/, '');
  const m = v4.split('.').map(Number);
  if (m.length !== 4) return false;
  return m[0] >= 224 || (m[0] === 192 && m[1] === 0 && m[2] === 0) || (m[0] === 198 && (m[1] === 18 || m[1] === 19)) || m[0] === 10 || m[0] === 127 || m[0] === 0 || (m[0] === 169 && m[1] === 254) || (m[0] === 172 && m[1] >= 16 && m[1] <= 31) || (m[0] === 192 && m[1] === 168) || (m[0] === 100 && m[1] >= 64 && m[1] <= 127);
}

/* what GitHub says about a repository; null when GitHub could not be asked (then the age check waits, never passes) */
export async function repoFacts(repo: string, dayStart: string | null): Promise<RepoFacts | null> {
  const m = /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/|$)/i.exec(repo);
  if (!m) return { readable: false };
  /* the local stack only: a stand-in GitHub that reads every repository as made now, for local tests and the load run.
     Never on a real project: it needs the database to be on this machine. */
  if (process.env.HACKDAY_FAKE_GITHUB === '1' && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env['NEXT_PUBLIC_SUPABASE_URL'] || '')) return { readable: !/not-found/.test(repo), createdAt: new Date().toISOString(), fork: /fork/.test(repo), dayStart: dayStart || undefined };
  try {
    const h: Record<string, string> = { accept: 'application/vnd.github+json', 'user-agent': 'SupabaseBuilderDay/1' };
    if (process.env.GITHUB_TOKEN) h.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    const at = 'https://api.github.com/repos/' + m[1] + '/' + m[2];
    let r = await fetch(at, { headers: h, signal: AbortSignal.timeout(T) });
    /* an organisation can refuse a token by its own rules (an enterprise that caps a token's lifetime, say); a public
       repository can still be read without one */
    if ((r.status === 401 || r.status === 403) && h.authorization) {
      delete h.authorization;
      r = await fetch(at, { headers: h, signal: AbortSignal.timeout(T) });
    }
    if (r.status === 404) return { readable: false };
    if (!r.ok) return null;   /* rate limit or GitHub down: not checked, never refused for it */
    const j = await r.json() as { created_at?: string; fork?: boolean; private?: boolean };
    if (j.private) return { readable: false };
    return { readable: true, createdAt: j.created_at, fork: !!j.fork, dayStart: dayStart || undefined };
  } catch { return null; }
}

/* the demo page's own share image (og:image, then twitter:image), copied into our bucket */
async function shareImage(demo: string): Promise<Upload | null> {
  const page = await guarded(demo, 'text/html', 1_000_000);
  if (!page || page.type.indexOf('html') < 0) return null;
  const html = new TextDecoder().decode(page.body);
  const pick = (k: string) => new RegExp('<meta[^>]+(?:property|name)=["\']' + k + '["\'][^>]*>', 'i').exec(html)?.[0].match(/content=["']([^"']+)["']/i)?.[1];
  const src = pick('og:image') || pick('og:image:url') || pick('twitter:image');
  if (!src) return null;
  let abs: string; try { abs = new URL(src.replace(/&amp;/g, '&'), page.final).toString(); } catch { return null; }
  const img = await guarded(abs, 'image/*', MAX_PIC);
  if (!img || PIC_TYPES.indexOf(img.type) < 0 || img.body.length >= MAX_PIC) return null;
  return { bytes: img.body, type: img.type };
}
/* The preview link has to be a real, public page, and not a site that harms or shocks the people who open it from the
   ranking. Two checks, both on every submit (and early, when the form reads the page):
   - it answers: a public address, a 2xx page within the time limit, no login wall (a protected Vercel preview answers
     401 or 403);
   - its host is not blocked by Cloudflare's filtering resolvers (1.1.1.1 for Families): `security.` blocks malware and
     phishing, `family.` also blocks adult sites; a blocked name resolves to 0.0.0.0. They are asked for the host the
     link starts on and the one it ends on after redirects. A resolver that does not answer lets the link through
     (the hosts can still hide an entry at the desk); a block refuses it. */
/* soft: the page could not be reached just now (slow, down for a moment, a bot challenge): the submit goes through with a flag for the hosts, never a block at minute 89 */
export type LinkVerdict = { ok: true; final: string } | { ok: false; error: string; soft?: boolean };
async function blocked(host: string): Promise<'harm' | 'adult' | null> {
  if (isIP(host)) return null;
  const ask = async (resolver: string) => {
    try {
      const r = await fetch('https://' + resolver + '/dns-query?type=A&name=' + encodeURIComponent(host), { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(3000) });
      if (!r.ok) return false;
      const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
      return (j.Answer || []).some((a) => a.type === 1 && a.data === '0.0.0.0');
    } catch { return false; }
  };
  const [harm, family] = await Promise.all([ask('security.cloudflare-dns.com'), ask('family.cloudflare-dns.com')]);
  return harm ? 'harm' : family ? 'adult' : null;
}
export async function checkLink(url: string): Promise<LinkVerdict> {
  let u: URL; try { u = new URL(url); } catch { return { ok: false, error: 'Check the preview link. Use a full address, like https://my-app.vercel.app.' }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, error: 'The preview link has to be a web address, starting with https://.' };
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const say = (b: 'harm' | 'adult' | null): LinkVerdict | null => b === 'harm' ? { ok: false, error: 'That site is flagged for malware or phishing, so it can’t be an entry.' }
    : b === 'adult' ? { ok: false, error: 'That site is flagged as adult content, so it can’t be an entry.' } : null;
  /* the host is asked about before anything is fetched from it */
  const first = say(await blocked(host)); if (first) return first;
  let status = 0, final = url, challenged = false;
  try {
    const r = await publicFetch(u, { headers: { accept: 'text/html,*/*', 'user-agent': 'SupabaseBuilderDay/1 (entry check)' }, signal: AbortSignal.timeout(T) });
    status = r.status; final = r.url || url; challenged = !!r.headers.get('cf-mitigated') || /cloudflare/i.test(r.headers.get('server') || ''); await r.body?.cancel();
  } catch (e) {
    const code = (e as { code?: string; cause?: { code?: string } }).code || (e as { cause?: { code?: string } }).cause?.code || '';
    if (code === 'PRIVATE') return { ok: false, error: 'That address is not on the public internet. Use the link people can open.' };
    const gone = /ENOTFOUND/.test(code);
    return { ok: false, soft: !gone, error: gone ? 'That address does not exist. Check the spelling.' : 'The preview link did not open within 5 seconds. Check it loads, then try again.' };
  }
  let end = host; try { end = new URL(final).hostname; } catch { /* kept */ }
  const after = end !== host ? say(await blocked(end)) : null; if (after) return after;
  /* a protected preview sends people to a login on another host (Vercel's answers 200 at vercel.com/login) */
  let wall = false; try { const f = new URL(final); wall = end !== host && /(^|\/)(login|sign-?in|sso[-\w]*|auth)(\/|$)/i.test(f.pathname); } catch { /* kept */ }
  if (status === 429 || status >= 500 || (challenged && (status === 403 || status === 503))) return { ok: false, soft: true, error: 'The preview link is not answering right now (' + status + '). Check it loads, then try again.' };
  if (wall || status === 401 || status === 403) return { ok: false, error: 'The preview link asks for a login. Make the deployment public so people can try it.' };
  if (status >= 400) return { ok: false, error: 'The preview link answers with an error (' + status + '). Check the page loads.' };
  return { ok: true, final };
}

async function store(city: string, entry: string, up: Upload): Promise<string | null> {
  const ext = up.type === 'image/png' ? 'png' : up.type === 'image/webp' ? 'webp' : 'jpg', path = city + '/' + entry + '-' + Date.now().toString(36) + '.' + ext;
  const db = admin(), { error } = await db.storage.from('pictures').upload(path, up.bytes, { contentType: up.type, upsert: false, cacheControl: '31536000' });
  if (error) return null;
  return db.storage.from('pictures').getPublicUrl(path).data.publicUrl;
}

const closedSay = (city: string, end: string, off: number) => CHECKS.find((c) => c.id === 'closed')!.say!({ city, time: atCity(end, off) });

/* where the clock stands for submitting in a city, or why not */
function clockSays(c: Row, now: number): string | null {
  if (c.submissions_paused) return 'Submissions are paused in ' + c.name + ' for a moment. Try again shortly; your work is safe in your repository.';
  if (!c.build_start || now < new Date(c.build_start as string).getTime()) return 'Submissions open in ' + c.name + ' when building starts' + (c.build_start ? '.' : ', planned for ' + whenLocal(c.planned_start as string, c.offset_min as number) + ' local time.');
  if (now >= new Date(c.build_end as string).getTime()) return closedSay(c.name as string, c.build_end as string, c.offset_min as number);
  return null;
}

/* event: the event the entry is in (Builder Day unless named; the editor server names the one of the person's key).
   The event's own rules decide what is asked: a host's check-in, a repository, one made on the day, a demo link. */
export async function submitEntry(p: Person, input: SubmitInput, o: { via: 'web' | 'editor'; upload?: Upload | null; keepPicture?: boolean; event?: string; fromPage?: boolean }): Promise<SubmitResult> {
  const db = admin(), now = Date.now(), ev = o.event || EVENT_ID;
  /* the event's rules, and the person's entry if they have one (a second submit edits it), read at once */
  const [evRec, old] = await Promise.all([eventById(ev), entryRowOf(p.id, ev, 'id, city, slug, name, url, picture, picture_from, capture')]);
  const rules = evRec?.f;
  /* rule 7c: on the city's list, then the clock, then checked in by a host (so a late press reads "closed",
     not "type the code") */
  const gate = await mayBuild(p, (old?.city as string) || null, ev);
  if (!gate.ok && gate.field === 'list') return { ok: false, status: gate.status, error: gate.error, field: 'list' };
  const cityId = (old?.city as string) || (gate.ok ? gate.pass.city : gate.city!);
  const { data: c } = await db.from('cities').select('*').eq('id', cityId).single();
  if (!c) return { ok: false, error: 'That city is not on the list.' };
  const clock = clockSays(c, now);
  if (clock) return { ok: false, status: 409, error: clock, field: 'closed' };
  if (!gate.ok) return { ok: false, status: gate.status, error: gate.error, field: 'room' };

  /* the public name: Luma's, or what the person types the first time; never from the email */
  let name = p.name;
  const by = String(input.by || '').trim().slice(0, 60);
  if (!name && by) { await db.from('people').update({ name: by }).eq('id', p.id); name = by; }
  if (!name) return { ok: false, error: 'Say your name as it should show beside your project.', field: 'by' };

  const d: Draft = { name: String(input.name || '').trim().slice(0, 40), pitch: String(input.pitch || '').trim().slice(0, 140), repo: withScheme(String(input.repo || '').trim()), demo: input.demo ? withScheme(String(input.demo).trim()) : '', video: input.video ? withScheme(String(input.video).trim()) : '', city: cityId, cityName: c.name, deadline: c.build_end };
  const needRepo = rules?.repoRequired !== false;
  if ((needRepo || d.repo) && !githubOK(d.repo)) return { ok: false, error: CHECKS.find((x) => x.id === 'repo')!.say!({ repo: d.repo || 'the repository' }), field: 'repo' };
  if (rules?.demoRequired && !d.demo) return { ok: false, error: 'Add the link where your project runs, so people can try it.', field: 'demo' };
  if (!d.repo && !d.demo) return { ok: false, error: 'Add a link to your demo or your repository.', field: 'demo' };
  if (d.demo && !urlOK(d.demo)) return { ok: false, error: 'Check the demo link. It needs to be a full web address.', field: 'demo' };
  if (d.video && !urlOK(d.video)) return { ok: false, error: 'Check the video link. It needs to be a full web address.', field: 'video' };
  /* the name and pitch are always the page's own, its title and description, read again on every save; nothing typed
     replaces them. Never the repository's name: a page with no title keeps the entry's name on an edit, and a new entry
     is numbered in its city ("Entry 12") */
  if (d.demo) {
    const np = nameAndPitch(await pageFacts(d.demo));
    d.name = np.name; d.pitch = np.pitch;
  }
  if (!d.name && old?.name) d.name = String(old.name);
  if (!d.name) {
    /* one past the city's count and past any "Entry N" still showing, so a deletion never makes two of the same */
    const [{ count }, { data: named }] = await Promise.all([db.from('entries').select('id', { count: 'exact', head: true }).eq('city', cityId), db.from('entries').select('name').eq('city', cityId).like('name', 'Entry %')]);
    const top = Math.max(0, ...(named || []).map((r) => parseInt(String(r.name).slice(6), 10) || 0));
    d.name = entryName(Math.max((count || 0) + 1, top + 1));
  }

  const [facts, link] = await Promise.all([d.repo ? repoFacts(d.repo, c.build_start as string) : Promise.resolve({ readable: true } as RepoFacts), d.demo ? checkLink(d.demo) : Promise.resolve({ ok: true, final: '' } as LinkVerdict)]);
  if (!link.ok && !link.soft) return { ok: false, error: link.error, field: 'demo' };
  const verdict = verify(d, { now: new Date(now), hasEntry: !!old, off: c.offset_min as number, repo: facts || undefined, noRepo: !d.repo });
  if (!link.ok) verdict.flags.push('demo');
  if (!facts) verdict.later = ['age', 'fork', 'push', 'dates', 'supabase'];
  /* an event that allows older repositories: made before the day is a flag for the hosts, not a block */
  if (rules && !rules.repoNew && verdict.refused.some((r) => r.check === 'age')) { verdict.refused = verdict.refused.filter((r) => r.check !== 'age'); verdict.flags.push('age'); verdict.ok = verdict.refused.length === 0; }
  if (!verdict.ok) { const r = verdict.refused[0]; return { ok: false, error: r.say, field: r.check === 'closed' ? 'closed' : 'repo', verdict }; }
  /* the editor key in the repository: replaced, the entry still taken, the hosts told by a flag */
  const leak = d.repo ? await guardKey(gate.pass, d.repo) : null;
  if (leak) verdict.flags.push('key');

  /* the slug: from the first name, unique in the city, then kept for good, so a link shared before a rename still opens */
  let slug = old?.slug as string | undefined;
  if (!slug) {
    const base = slugOf(d.name); slug = base;
    let q = db.from('entries').select('slug').eq('city', cityId).like('slug', base + '%');
    if (old) q = q.neq('id', old.id as string);
    const { data: taken } = await q;
    const set = new Set((taken || []).map((t) => t.slug)); for (let k = 2; set.has(slug); k++) slug = base + '-' + k;
  }
  const row = { city: cityId, slug, name: d.name, pitch: d.pitch, url: d.demo || d.repo, repo: d.repo || null, video: d.video || null, via: o.via, flags: verdict.flags, updated_at: new Date().toISOString() };
  /* a first entry is the submitter's; an edit keeps its owner */
  /* two entries with one name at the same moment can pick the same slug: on that clash, the next free one is tried */
  const save = (r: typeof row) => old
    ? db.from('entries').update(r).eq('id', old.id as string).select('id').single()
    : db.from('entries').insert({ ...r, owner: p.id }).select('id').single();
  let w = await save(row);
  for (let k = 2; w.error?.code === '23505' && /slug/.test(w.error.message || '') && k < 8; k++) w = await save({ ...row, slug: slug + '-' + (Math.floor(Math.random() * 900) + 100) });
  if (w.error || !w.data) return { ok: false, error: w.error?.code === '23505' ? 'You already have an entry. Reload the page to edit it.' : 'Your entry was not saved. Try again.' };
  const id = w.data.id as string;

  /* the picture: an upload replaces; no upload keeps the old one when asked; otherwise the demo's share image */
  let pic: { url: string; from: string } | null = null;
  if (o.upload) { const u = await store(cityId, id, o.upload); if (u) pic = { url: u, from: 'upload' }; }
  else if (!(o.keepPicture && old?.picture) && d.demo) { const s = await shareImage(d.demo); if (s) { const u = await store(cityId, id, s); if (u) pic = { url: u, from: 'share' }; } }
  if (pic) await db.from('entries').update({ picture: pic.url, picture_from: pic.from }).eq('id', id);
  else if (!o.keepPicture && old?.picture && !o.upload) await db.from('entries').update({ picture: null, picture_from: null }).eq('id', id);

  /* the capture: a new or changed demo link (or one never read) is read again after the answer */
  const recap = captureOn() && !!d.demo && (o.fromPage || !old || old.url !== d.demo || !old.capture || old.capture === 'failed');
  if (recap) await db.from('entries').update({ capture: 'queued' }).eq('id', id);
  else if (!d.demo && old) await db.from('entries').update({ favicon: null, clip: null, products: [], capture: null }).eq('id', id);
  /* then the checks (lib/server/checks.ts), once the capture has said whether the page calls Supabase */
  /* a new entry is held until this first check (the column's default): clear shows it, a flag keeps it for a host. A
     check that fails lets it through, so nobody's entry waits on GitHub being slow. */
  after(async () => {
    let ok = false;
    try { if (recap) await captureEntry(id); ok = (await checkEntry(id, { force: true })).ok; } catch { ok = false; }
    if (!ok) await setHeld(id, false);
    forget(cityId);
  });

  forget(cityId);
  return { ok: true, entry: (await entryOf(p.id, ev))!, verdict, ...(leak ? { keyFound: leak.say } : {}) };
}

/* Delete: the person's own entry, until building closes in its city */
export async function deleteEntry(p: Person, event: string = EVENT_ID): Promise<{ ok: true } | { ok: false; error: string; status?: number; field?: string }> {
  const db = admin();
  const e = await entryRowOf(p.id, event, 'id, city, cities(*)');
  if (!e) return { ok: false, status: 404, error: 'You have no entry to delete.' };
  const c = e.cities as unknown as Row;
  const gate = await mayBuild(p, e.city as string, event);
  if (!gate.ok && gate.field === 'list') return { ok: false, status: gate.status, error: gate.error, field: 'list' };
  if (c.build_end && Date.now() >= new Date(c.build_end as string).getTime()) return { ok: false, status: 409, error: closedSay(c.name as string, c.build_end as string, c.offset_min as number) };
  if (!gate.ok) return { ok: false, status: gate.status, error: gate.error, field: 'room' };
  const { error } = await db.from('entries').delete().eq('id', e.id as string);
  if (error) { console.error('entry delete failed:', error.message); return { ok: false, status: 500, error: 'Your entry could not be deleted. Try again in a minute.' }; }
  forget(e.city as string);
  return { ok: true };
}

/* Refresh picture: the demo's share image again (the person's own upload is replaced only when they ask) */
export async function refreshPicture(entryId: string, o: { anyTime?: boolean } = {}): Promise<{ ok: true; picture: string | null } | { ok: false; error: string }> {
  const db = admin();
  const { data: e } = await db.from('entries').select('id, city, url, repo').eq('id', entryId).maybeSingle();
  if (!e) return { ok: false, error: 'That entry is gone.' };
  if (e.url === e.repo) return { ok: false, error: 'This entry has no demo link to take a picture from.' };
  /* the builder's own refresh keeps the submit clock (not while paused, not after building closes); a host may any time */
  if (!o.anyTime) {
    const { data: c } = await db.from('cities').select('*').eq('id', e.city).single();
    const clock = c ? clockSays(c, Date.now()) : 'That city is not one of ours.';
    if (clock) return { ok: false, error: clock };
  }
  const s = await shareImage(e.url as string);
  if (!s) return { ok: false, error: 'The demo page has no share image we could read. Upload a picture instead.' };
  const u = await store(e.city as string, e.id as string, s);
  if (!u) return { ok: false, error: 'The picture could not be saved. Try again.' };
  await db.from('entries').update({ picture: u, picture_from: 'share' }).eq('id', e.id);
  forget(e.city as string);
  return { ok: true, picture: u };
}
