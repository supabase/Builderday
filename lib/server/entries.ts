/* entries.ts: the one submit, for both doors (the form on a city's page and the editor's MCP tool), with the checks of
   lib/hackday-server.ts really run:
   - the clock: only while building runs in the entry's city, and not while a super admin has paused submissions;
   - one entry per person, submitted once: a second submit is refused (delete the entry to send another);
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
import { type RepoFacts } from '@/lib/submit';
import { githubOK, urlOK, withScheme, PIC_TYPES, MAX_PIC } from '@/lib/forms';
import { CHECKS } from '@/lib/hackday-server';
import { atCity } from '@/lib/forms';
import { admin } from './supabase';
import { EVENT_ID, type Pass, type Person } from './people';
import { eventById } from './events';
import { mayBuild } from './room';
import { entryRowOf, myEntryFrom, type EntryRow, type MyEntry } from './me';
import { forget } from './snapshot';
import { whenLocal } from './time';
import { after } from 'next/server';
import { captureOn, readersUp } from './capture';
import { gh, repoSnap } from './github';
import { runSubmission, firstSteps, viewOf, type Input, type SubmissionView } from './submit-job';

export type SubmitInput = { name: string; pitch: string; repo: string; demo?: string; video?: string; by?: string };
export type Upload = { bytes: Uint8Array; type: string };
export type SubmitResult = { ok: true; entry: MyEntry; submission: SubmissionView } | { ok: false; error: string; field?: string; status?: number };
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
  /* through gh(): a 403 with none left is the rate limit (not a refused token), and once GitHub says none are left
     nothing is asked until the hour turns */
  /* one GraphQL query (its own allowance, and the fair-play checks reuse its answer); REST when it cannot be asked */
  const q = await repoSnap(m[1], m[2]);
  if (q) return q.status === 404 || q.repo.private ? { readable: false } : { readable: true, createdAt: q.repo.created_at, fork: !!q.repo.fork, dayStart: dayStart || undefined };
  const r = await gh<{ created_at?: string; fork?: boolean; private?: boolean }>('/repos/' + m[1] + '/' + m[2]);
  if (!r) return null;   /* rate limit or GitHub down: not checked, never refused for it */
  if (r.status === 404 || r.status === 451) return { readable: false };
  const j = r.json;
  if (!j || j.private) return j ? { readable: false } : null;
  return { readable: true, createdAt: j.created_at, fork: !!j.fork, dayStart: dayStart || undefined };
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
/* The link to your app has to be a real, public page, and not a site that harms or shocks the people who open it from the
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
  let u: URL; try { u = new URL(url); } catch { return { ok: false, error: 'Check the link to your app. Use a full address, like https://my-app.vercel.app.' }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, error: 'The link to your app has to be a web address, starting with https://.' };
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
    return { ok: false, soft: !gone, error: gone ? 'That address does not exist. Check the spelling.' : 'The link to your app did not open within 5 seconds. Check it loads, then try again.' };
  }
  let end = host; try { end = new URL(final).hostname; } catch { /* kept */ }
  const after = end !== host ? say(await blocked(end)) : null; if (after) return after;
  /* a protected preview sends people to a login on another host (Vercel's answers 200 at vercel.com/login) */
  let wall = false; try { const f = new URL(final); wall = end !== host && /(^|\/)(login|sign-?in|sso[-\w]*|auth)(\/|$)/i.test(f.pathname); } catch { /* kept */ }
  if (status === 429 || status >= 500 || (challenged && (status === 403 || status === 503))) return { ok: false, soft: true, error: 'The link to your app is not answering right now (' + status + '). Check it loads, then try again.' };
  if (wall || status === 401 || status === 403) return { ok: false, error: 'The link to your app asks for a login. Make the deployment public so people can try it.' };
  if (status >= 400) return { ok: false, error: 'The link to your app answers with an error (' + status + '). Check the page loads.' };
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

/* The press. Only what can be known at once is checked here (the list and the check-in, the clock at this moment, the
   links' form, a demo link when the event asks for one); the answer comes within a second with the submission to
   follow. Everything else (the page, GitHub, the editor key, the capture, the fair-play checks) runs after it, in
   submit-job.ts, and the version is shown only once that is done. event: the entry's event (Builder Day unless named;
   the editor server names the one of the person's key). */
export async function submitEntry(who: Person | { auth: string }, input: SubmitInput, o: { via: 'web' | 'editor'; upload?: Upload | null; keepPicture?: boolean; event?: string; fromPage?: boolean; rate?: [number, number] }): Promise<SubmitResult> {
  const db = admin(), now = Date.now(), ev = o.event || EVENT_ID;
  /* one call for everything the press decides on: the person, the place on the list, the entry, the city, the event's
     check-in switch, and a hit on the allowance */
  const byAuth = 'auth' in who;
  const f = await db.rpc('press_facts', { uid: byAuth ? who.auth : null, pid: byAuth ? null : who.id, ev, rate_max: o.rate?.[0] || 0, rate_win: o.rate?.[1] || 0 });
  if (f.error || !f.data) { console.error('press facts', f.error?.message); return { ok: false, status: 503, error: 'Your entry was not saved. Try again.' }; }
  const F = f.data as { person: Person | null; rate_ok: boolean; pass: Pass | null; entry: { id: string; city: string; held_at: string | null; url?: string | null; capture?: string | null; captured_at?: string | null } | null; city: Row | null; room_code: boolean };
  const p = F.person;
  if (!p) return { ok: false, status: 401, error: 'Sign in to submit.' };
  if (!F.rate_ok) return { ok: false, status: 429, error: 'That is a lot of tries. Wait a minute and try again.' };
  const rules = (await eventById(ev))?.f, old = F.entry;
  /* rule 7c: on the city's list, then the clock, then checked in by a host (so a late press reads "closed",
     not "check in first") */
  const gate = await mayBuild(p, old?.city || null, ev, F.pass);
  if (!gate.ok && gate.field === 'list') return { ok: false, status: gate.status, error: gate.error, field: 'list' };
  const c = F.city;
  if (!c) return { ok: false, error: 'That city is not on the list.' };
  const cityId = c.id as string;
  const clock = clockSays(c, now);
  if (clock) return { ok: false, status: 409, error: clock, field: 'closed' };
  if (!gate.ok) return { ok: false, status: gate.status, error: gate.error, field: 'room' };
  /* one submit per person (owner, 2026-12-07): what was captured at the press is what voters see, so an entry is never
     edited. A refused first submit leaves no entry, so it can be sent again; to send a different project, the person
     deletes the entry, and its votes go with it */
  if (old) return { ok: false, status: 409, error: CHECKS.find((x) => x.id === 'one')!.say!({}), field: 'one' };

  /* the public name: Luma's, or what the person types the first time; never from the email */
  const by = String(input.by || '').trim().slice(0, 60);
  const newName = !p.name && by ? by : null;
  if (!p.name && !newName) return { ok: false, error: 'Say your name as it should show beside your project.', field: 'by' };

  const repo = withScheme(String(input.repo || '').trim()), demo = input.demo ? withScheme(String(input.demo).trim()) : '', video = input.video ? withScheme(String(input.video).trim()) : '';
  const needRepo = rules?.repoRequired !== false;
  if ((needRepo || repo) && !githubOK(repo)) return { ok: false, error: CHECKS.find((x) => x.id === 'repo')!.say!({ repo: repo || 'the repository' }), field: 'repo' };
  if (rules?.demoRequired && !demo) return { ok: false, error: 'Add the link where your project runs, so people can try it.', field: 'demo' };
  if (!repo && !demo) return { ok: false, error: 'Add a link to your demo or your repository.', field: 'demo' };
  if (demo && !urlOK(demo)) return { ok: false, error: 'Check the demo link. It needs to be a full web address.', field: 'demo' };
  if (video && !urlOK(video)) return { ok: false, error: 'Check the video link. It needs to be a full web address.', field: 'video' };

  /* the picture the person sent, kept now (it travels with this submit); always a first submit now */
  const first = true;
  const upload = o.upload ? await store(cityId, 'up-' + p.id, o.upload) : null;
  if (o.upload && !upload) return { ok: false, error: 'The picture could not be saved. Try again.', field: 'picture' };

  /* one call for the write: the entry (held until its checks are done), the submission, and the entry as the person's
     page shows it */
  const input2: Input = { repo, demo, video, keep: !!o.keepPicture, fromPage: !!o.fromPage, via: o.via, upload };
  /* the page goes to a reader now, beside the other steps, unless no reader is up (the run reads it in a sandbox of its
     own) */
  const queue = captureOn() && !!demo && (await readersUp()) > 0;
  const steps0 = firstSteps({ demo: !!demo, repo: !!repo, capture: captureOn() && !!demo });
  if (queue) steps0.capture = { s: 'run', say: 'Waiting for a browser' };
  const w = await db.rpc('press_write', {
    person: p.id, city: cityId, ev, entry: null, name: newName,
    fresh: { slug: 'new-' + Math.random().toString(36).slice(2, 10), url: demo || repo, repo: repo || '', via: o.via },
    sub: { first, pressed_at: new Date(now).toISOString(), input: input2, steps: steps0, cap: queue ? 'queued' : 'none' },
  });
  const W = w.data as { submission?: Row; entry?: EntryRow; error?: string } | null;
  if (w.error || !W?.submission || !W.entry) { console.error('press write', w.error?.message || W?.error); return { ok: false, error: 'Your entry was not saved. Try again.' }; }
  const sid = W.submission.id as string;
  /* an earlier submit still being checked is replaced by this one (after the answer: the newest press is the one that
     counts, and a run that finds itself replaced stops at its next write) */
  after(async () => {
    await db.from('submissions').update({ state: 'replaced', done_at: new Date().toISOString() }).eq('person', p.id).eq('event', ev).in('state', ['checking', 'held']).neq('id', sid);
    await runSubmission(sid);
  });
  return { ok: true, entry: myEntryFrom(W.entry), submission: viewOf(W.submission) };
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
  await db.from('submissions').update({ state: 'replaced', done_at: new Date().toISOString() }).eq('entry', e.id as string).in('state', ['checking', 'held']);
  const { error } = await db.from('entries').delete().eq('id', e.id as string);
  if (error) { console.error('entry delete failed:', error.message); return { ok: false, status: 500, error: 'Your entry could not be deleted. Try again in a minute.' }; }
  forget(e.city as string);
  return { ok: true };
}

/* the demo page's share image, stored; its address or null */
export async function shareImageUrl(city: string, key: string, demo: string): Promise<string | null> {
  const img = await shareImage(demo);
  return img ? store(city, key, img) : null;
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
