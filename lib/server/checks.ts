/* checks.ts: what the outside world says about one entry, found and stored (entry_checks). Everything is read from
   outside: GitHub's own records (when the repository was made, when GitHub received each push, the commits, the
   deploys Vercel and Netlify write back), the page as the capture saw it, the Wayback Machine, and the other entries.
   Commit dates are the builder's machine's word, so they count only against GitHub's clock (made after the start,
   holding commits dated before it). The words and weights are lib/event/checks.ts.
   Runs after a submit (once the capture is in), every half hour while building runs (only the push log is read when
   nothing new came in, and GitHub does not count it when it has not changed), once after the close, and when a host presses Check again. Never refuses or hides anything:
   a host decides. */
import { TEST_EVENT } from '@/lib/test-run';
import { admin } from './supabase';
import { allRows } from './all-rows';
import { captureEntry } from './capture';
import { gh, ghRaw, repoName, githubLimited, repoSnap, type RepoRecord, type RepoCommit } from './github';
import { WEIGHT, scoreOf, standingOf, waiting, type Review, type Push, type CommitMark, type Signal, type SignalId } from '@/lib/event/checks';
import { clockText } from '@/lib/event/desk';
import { at } from '@/lib/routes';
import { forget } from './snapshot';

type Row = Record<string, unknown>;
const MIN = 60000, SKEW = 2 * MIN, FIRST = 15 * MIN, BIG = 80_000;
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : NaN);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

/* the reasons that come from GitHub; kept as they were when nothing new reached GitHub since the last run */
const GH: string[] = ['old-commits', 'other-history', 'big-first', 'fork-old', 'own-template', 'others', 'after-submit', 'late-push', 'force', 'elsewhere', 'no-supabase', 'no-supabase-repo', 'template', 'no-deploys', 'fork'];

/* commits a tool or a bot made for the builder: never someone else (Builder Day is solo, tools are welcome) */
const TOOL = /\[bot\]|\bbot\b|cursor|\bv0\b|lovable|bolt|replit|jules|github-actions|vercel|netlify|dependabot|renovate/i;
/* code a person wrote, by its file; lockfiles, builds, pictures and fonts never count */
const SOURCE = /\.(tsx?|jsx?|mjs|cjs|vue|svelte|astro|py|rb|go|rs|java|kt|swift|dart|php|cs|sql|css|scss|html)$/i;
const NOT_SOURCE = /(^|\/)(node_modules|dist|build|out|\.next|\.nuxt|\.svelte-kit|vendor|public|static|assets|coverage)\/|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$|\.min\.(js|css)$/i;
const MANIFEST = /(^|\/)(package\.json|requirements\.txt|pyproject\.toml|go\.mod|Cargo\.toml|pubspec\.yaml|Gemfile|composer\.json|Package\.swift|deno\.json)$/;
/* platforms whose bare address says nothing (the Wayback Machine has them from years ago) */
const PLATFORM = /^(vercel\.app|netlify\.app|github\.io|pages\.dev|onrender\.com|railway\.app|fly\.dev|replit\.app|lovable\.app|bolt\.new|web\.app|firebaseapp\.com|herokuapp\.com|surge\.sh)$/i;

type Gh = RepoRecord;
type Act = { id: number; timestamp: string; activity_type: string; after?: string; ref?: string; actor?: { login?: string } | null };
type Cm = RepoCommit;

const normRepo = (u: string) => { const r = repoName(u); return r ? (r.owner + '/' + r.name).toLowerCase() : ''; };
const normUrl = (u: string) => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase(); } catch { return ''; } };

/* the project part of a platform address: proj-abc123-team.vercel.app and proj-git-main-team.vercel.app are proj;
   deploy-preview-3--site.netlify.app is site */
function sameProject(a: string, b: string): boolean {
  const la = a.split('.')[0], lb = b.split('.')[0];
  if (a.endsWith('.netlify.app') && b.endsWith('.netlify.app')) return la.split('--').pop() === lb.split('--').pop();
  const base = (l: string) => l.split('-git-')[0];
  return la === lb || lb.startsWith(la + '-') || la.startsWith(lb + '-') || base(la) === base(lb) || la.startsWith(base(lb) + '-') || lb.startsWith(base(la) + '-');
}

async function wayback(url: string, before: number): Promise<string | null | undefined> {
  let u: URL; try { u = new URL(url); } catch { return undefined; }
  if (PLATFORM.test(u.hostname) || /^(localhost|127\.)/.test(u.hostname)) return undefined;
  const q = u.hostname + (u.pathname.replace(/\/+$/, '') || '');
  const to = new Date(before - 86400000).toISOString().slice(0, 10).replace(/-/g, '');
  try {
    const r = await fetch('https://web.archive.org/cdx/search/cdx?url=' + encodeURIComponent(q) + '&output=json&limit=1&to=' + to + '&filter=statuscode:200', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return undefined;
    const j = (await r.json().catch(() => [])) as string[][];
    return j.length > 1 && j[1][1] ? j[1][1] : null;
  } catch { return undefined; }
}

export type CheckOut = { ok: boolean; why?: string; score?: number; waits?: boolean; unchecked?: boolean; signals?: Signal[] };
/* a version not shown yet, read in place of the entry's own fields (a submit being checked) */
export type CheckAs = { repo?: string | null; url?: string; products?: string[]; capture?: string | null; flags?: string[] };

/* o.force: read everything again (a host's Check again, a new submit); o.sweep: the run after the close;
   o.cascade: look again at entries that share a link with this one (off when called from one) */
export async function checkEntry(id: string, o: { force?: boolean; sweep?: boolean; cascade?: boolean; as?: CheckAs } = {}): Promise<CheckOut> {
  const db = admin();
  const [{ data: e }, { data: prevRow }] = await Promise.all([
    db.from('entries').select('id, no, event, city, slug, name, repo, url, owner, products, capture, flags, hidden_at, created_at, cities(name, build_start, build_end, offset_min)').eq('id', id).maybeSingle(),
    db.from('entry_checks').select('*').eq('entry', id).maybeSingle(),
  ]);
  if (!e) return { ok: false, why: 'gone' };
  if (o.as) Object.assign(e, o.as);
  const c = e.cities as unknown as Row, start = ms(c.build_start), end = ms(c.build_end), off = (c.offset_min as number) || 0;
  if (!Number.isFinite(start)) return { ok: false, why: 'not started' };
  const prev = (prevRow || {}) as Row;
  const prevSignals = ((prev.signals as Signal[]) || []).concat((prev.notes as Signal[]) || []);
  const now = Date.now(), minute = (t: number) => Math.max(0, Math.round((t - start) / MIN)), hhmm = (t: number) => clockText(t, off);
  const out: Signal[] = [], add = (id: SignalId | Signal['id'], say: string, link?: string) => out.push({ id, w: (WEIGHT as Record<string, number>)[id] ?? 0, say, ...(link ? { link } : {}) });
  let pushes: Push[] = (prev.pushes as Push[]) || [], commits: CommitMark[] = (prev.commits as CommitMark[]) || [], head = (prev.head as string) || null;
  const page = { ...((prev.page as Row) || {}) };

  /* ---- GitHub ---- */
  const rn = e.repo ? repoName(e.repo as string) : null;
  let repoUses: boolean | null = null, ghRead = false, etag: string | null = null, lastAfter = 0, afterN = 0;
  if (rn) {
    const base = '/repos/' + rn.owner + '/' + rn.name;
    /* the push log first: when nothing is new since the last run, GitHub's reasons stand and the rest is not asked. Asked
       with the ETag of the last full read, GitHub answers "not changed" (304) without counting it, so a routine run, and
       the run after the close when nothing was pushed since, costs nothing */
    const A = await gh<Act[]>(base + '/activity?per_page=100&direction=asc', { etag: o.force ? null : ((prev.gh_etag as string) || null) });
    const acts = (A?.json || []).filter((a) => /^(push|force_push|branch_creation)$/.test(a.activity_type));
    const newest = acts.length ? String(acts[acts.length - 1].id) : null;
    const same = !o.force && !!prev.checked_at && (A?.status === 304 || (!!A?.json && newest === head));
    /* the record, the commits and the newest deploy in one GraphQL query (its own allowance); REST when it cannot be asked */
    const Q = same ? null : await repoSnap(rn.owner, rn.name);
    const R: { status: number; json: Gh | null } | null = same ? null : Q ? (Q.status === 404 ? { status: 404, json: null } : { status: 200, json: Q.repo }) : await gh<Gh>(base);
    if (same || (A && R?.json && !R.json.private)) etag = A?.etag || null;
    if (same) {
      prevSignals.filter((s) => GH.indexOf(s.id) >= 0).forEach((s) => out.push(s));
      repoUses = !out.some((s) => s.id === 'no-supabase' || s.id === 'no-supabase-repo') ? true : false;
      ghRead = true;
    } else if (!R) add('unchecked', 'GitHub could not be read at ' + hhmm(now) + '; the reasons below are from the run before.');
    else if (!R.json || R.json.private) {
      add('gone', 'The repository is private or gone (' + hhmm(now) + ').', e.repo as string);
    } else {
      const g = R.json, me = new Set([(g.owner?.login || '').toLowerCase()]);
      if (A) {
        ghRead = true; head = newest;
        acts.forEach((a) => { if (a.actor?.login) me.add(a.actor.login.toLowerCase()); });
        pushes = acts.map((a) => ({ at: ms(a.timestamp), kind: a.activity_type === 'force_push' ? 'force' : a.activity_type === 'branch_creation' ? 'new' : 'push' }));

        /* where it came from */
        if (g.fork && g.parent) {
          const pc = ms(g.parent.created_at);
          if (pc < start) add('fork-old', 'A fork of ' + g.parent.full_name + ', made on ' + day(pc) + '.', g.parent.html_url);
          else add('fork', 'A fork of ' + g.parent.full_name + ' (made today).', g.parent.html_url);
        }
        const tp = g.template_repository;
        if (tp?.full_name) {
          if (me.has((tp.owner?.login || '').toLowerCase())) add('own-template', 'Made from ' + tp.full_name + ', a template of the builder’s own.', tp.html_url);
          else add('template', 'Started from the template ' + tp.full_name + '.', tp.html_url);
        }

        /* the commits: the dates the builder's machine wrote, and who */
        const list = Q?.status === 200 ? Q.commits : (await gh<Cm[]>(base + '/commits?per_page=100'))?.json || [];
        const mineEmail = new Set<string>();
        list.forEach((x) => { if (x.author?.login && me.has(x.author.login.toLowerCase()) && x.commit.author?.email) mineEmail.add(x.commit.author.email.toLowerCase()); });
        const byTool = (x: Cm) => TOOL.test([x.author?.login, x.commit.author?.name, x.commit.author?.email].join(' '));
        const isMine = (x: Cm) => (x.author?.login ? me.has(x.author.login.toLowerCase()) : mineEmail.has((x.commit.author?.email || '').toLowerCase()));
        let ownOld = 0, firstOld = Infinity, foreignOld = 0;
        const foreignBy = new Set<string>(), others = new Set<string>();
        commits = list.map((x) => ({ at: ms(x.commit.author?.date), mine: isMine(x) || byTool(x) })).filter((x) => Number.isFinite(x.at));
        list.forEach((x) => {
          const t = ms(x.commit.author?.date), who = x.author?.login || x.commit.author?.name || x.commit.author?.email || 'someone';
          if (!Number.isFinite(t)) return;
          if (t < start - SKEW) {
            if (g.fork) return;   /* a fork's older commits are its parent's: the fork reason covers them */
            if (isMine(x)) { ownOld++; firstOld = Math.min(firstOld, t); }
            else if (!byTool(x)) { foreignOld++; foreignBy.add(who); firstOld = Math.min(firstOld, t); }
          } else if (!isMine(x) && !byTool(x)) others.add(who);
        });
        const commitsAt = 'https://github.com/' + rn.owner + '/' + rn.name + '/commits';
        if (ownOld) add('old-commits', ownOld + (ownOld === 1 ? ' commit is' : ' commits are') + ' dated before the start (the first ' + day(firstOld) + ').', commitsAt);
        else if (foreignOld) add('other-history', 'The history starts with ' + foreignOld + ' older commit' + (foreignOld === 1 ? '' : 's') + ' by ' + [...foreignBy].slice(0, 3).join(', ') + ', from ' + day(firstOld) + '.', commitsAt);
        if (others.size) add('others', 'Commits by someone else: ' + [...others].slice(0, 4).join(', ') + '.', commitsAt);

        /* GitHub's clock: the first push, force pushes, pushes after the close */
        const first = acts[0];
        if (first && ms(first.timestamp) - start <= FIRST && first.after && !/^0+$/.test(first.after)) {
          const T = await gh<{ tree?: { path: string; type: string; size?: number }[] }>(base + '/git/trees/' + first.after + '?recursive=1');
          const bytes = (T?.json?.tree || []).filter((f) => f.type === 'blob' && SOURCE.test(f.path) && !NOT_SOURCE.test(f.path)).reduce((s, f) => s + (f.size || 0), 0);
          if (pushes[0]) pushes[0].bytes = bytes;
          if (bytes >= BIG) add('big-first', 'The first push, at minute ' + minute(ms(first.timestamp)) + ', already held about ' + Math.round(bytes / 40).toLocaleString('en') + ' lines of code.', commitsAt);
        }
        const forced = acts.filter((a) => a.activity_type === 'force_push' && ms(a.timestamp) >= start && (!Number.isFinite(end) || ms(a.timestamp) <= end));
        if (forced.length) add('force', 'History rewritten (force push) at minute ' + forced.map((a) => minute(ms(a.timestamp))).join(', ') + '.', 'https://github.com/' + rn.owner + '/' + rn.name + '/activity');
        const late = Number.isFinite(end) ? acts.filter((a) => ms(a.timestamp) > end + MIN) : [];
        /* one submit per person: pushes after the press (a little after it, for one already on its way) and before the
           close. The submit is what counts, so the entry is removed (below) */
        const pressed = ms(e.created_at as string);
        const after = Number.isFinite(pressed) ? acts.filter((a) => a.activity_type !== 'branch_creation' && ms(a.timestamp) > pressed + 2 * MIN && (!Number.isFinite(end) || ms(a.timestamp) <= end + MIN)) : [];
        if (after.length) { afterN = after.length; lastAfter = ms(after[after.length - 1].timestamp); }
        if (after.length) add('after-submit', 'Pushed ' + after.length + (after.length === 1 ? ' time' : ' times') + ' after the submit at ' + hhmm(pressed) + ', the last at ' + hhmm(ms(after[after.length - 1].timestamp)) + '.', 'https://github.com/' + rn.owner + '/' + rn.name + '/activity');
        if (late.length) add('late-push', 'Pushed ' + late.length + (late.length === 1 ? ' time' : ' times') + ' after building closed, the last at ' + hhmm(ms(late[late.length - 1].timestamp)) + '.', 'https://github.com/' + rn.owner + '/' + rn.name + '/activity');

        /* the deploys Vercel and Netlify write back: did one go to the submitted preview? */
        let host = ''; try { host = new URL(e.url as string).hostname.toLowerCase(); } catch {}
        const platform = /\.(vercel|netlify)\.app$/.test(host);
        let deps: number | null = null, urls: string[] = [];
        if (Q?.status === 200) { deps = Q.deploys; urls = Q.deployUrls; }
        else {
          const D = await gh<{ id: number; created_at: string }[]>(base + '/deployments?per_page=20');
          deps = D ? (D.json || []).length : null;
          const d = D?.json?.[0];
          if (d && platform) {
            const S = await gh<{ environment_url?: string; target_url?: string }[]>(base + '/deployments/' + d.id + '/statuses?per_page=5');
            (S?.json || []).forEach((s) => [s.environment_url, s.target_url].forEach((u) => { if (u) urls.push(u); }));
          }
        }
        if (deps === 0 && e.url !== e.repo) add('no-deploys', 'The repository records no deploys (deployed from a laptop, or not on Vercel or Netlify).');
        if (deps && platform) {
          const hosts = new Set<string>();
          urls.forEach((u) => { try { const h = new URL(u).hostname.toLowerCase(); if (/\.(vercel|netlify)\.app$/.test(h)) hosts.add(h); } catch {} });
          if (hosts.size && ![...hosts].some((h) => sameProject(host, h))) add('elsewhere', 'The repository deployed to ' + [...hosts].slice(0, 2).join(', ') + ', never to ' + host + '.', 'https://github.com/' + rn.owner + '/' + rn.name + '/deployments');
        }

        /* Supabase in the repository: its folder, or a package in any manifest */
        /* the folder tree only answers whether the repository uses Supabase, which the page already said if it called it */
        const L = (e.products as string[] | null)?.length ? null : await gh<{ tree?: { path: string; type: string }[] }>(base + '/git/trees/HEAD?recursive=1');
        const paths = (L?.json?.tree || []).map((f) => f.path).filter((p) => !/(^|\/)node_modules\//.test(p));
        if (L?.json) {
          repoUses = paths.some((p) => /(^|\/)supabase\/(config\.toml|migrations\/|functions\/)/.test(p));
          if (!repoUses) {
            const files = paths.filter((p) => MANIFEST.test(p)).sort((a, b) => a.split('/').length - b.split('/').length).slice(0, 4);
            for (const f of files) { const t = await ghRaw(rn.owner, rn.name, g.default_branch || 'main', f); if (t && /supabase/i.test(t)) { repoUses = true; break; } }
          }
        }
      } else add('unchecked', 'GitHub’s push log could not be read at ' + hhmm(now) + '.');
    }
    /* GitHub did not answer: keep its reasons from the run before */
    if (!ghRead && !out.some((s) => s.id === 'gone')) prevSignals.filter((s) => GH.indexOf(s.id) >= 0).forEach((s) => out.push(s));
  }

  /* ---- the page ---- */
  const products = (e.products as string[]) || [], pageUses = products.length > 0;
  if (ghRead && repoUses === false) {
    if (e.capture === 'done' && !pageUses) add('no-supabase', 'The page called no Supabase while it loaded, and the repository has no Supabase package or folder.');
    else if (e.capture !== 'done' && e.capture !== 'queued' && e.capture !== 'running') add('no-supabase-repo', 'The repository has no Supabase package or folder (the page could not be read).');
  }
  const iat = Number(page.keyIat);
  if (Number.isFinite(iat) && iat * 1000 < start) add('supabase-old', 'The page’s Supabase project has a key from ' + day(iat * 1000) + ' (an older project is allowed).');
  if (e.url && e.url !== e.repo) {
    if (page.waybackFor !== e.url) { const w = await wayback(e.url as string, start); if (w !== undefined) { page.waybackFor = e.url; page.wayback = w; } }
    if (page.waybackFor === e.url && typeof page.wayback === 'string') {
      const w = page.wayback as string;
      add('archived', 'The Wayback Machine has this address from ' + w.slice(0, 4) + '-' + w.slice(4, 6) + '-' + w.slice(6, 8) + ', before the day.', 'https://web.archive.org/web/' + w + '/' + (e.url as string));
    }
  }
  const flags = (e.flags as string[]) || [];
  if (flags.indexOf('key') >= 0) add('key', 'The builder’s editor line was in the repository (replaced; they were told).');
  if (flags.indexOf('demo') >= 0) add('demo', 'The link to your app did not answer at submit.');

  /* ---- other entries with the same repository or preview ---- */
  /* asked by the repository and the link alone (a pattern that may match a little more, then compared exactly here), not by
     reading every entry of the event: with thousands of entries that was most of a check's time */
  const r0 = normRepo((e.repo as string) || ''), u0 = e.url && e.url !== e.repo ? normUrl(e.url as string) : '';
  const like = (v: string) => '"*' + v.replace(/["\\]/g, '') + '*"';
  const ors = [r0 ? 'repo.ilike.' + like('github.com/' + r0) : '', u0 ? 'url.ilike.' + like(u0) : ''].filter(Boolean);
  const rest = ors.length ? (await db.from('entries').select('id, no, name, slug, city, repo, url, cities(name)').eq('event', e.event as string).neq('id', id).is('hidden_at', null).or(ors.join(',')).limit(50)).data || [] : [];
  const twins = (rest as Row[]).filter((x) => (r0 && normRepo((x.repo as string) || '') === r0) || (u0 && x.url !== x.repo && normUrl((x.url as string) || '') === u0));
  twins.slice(0, 3).forEach((x) => add('same', 'Same ' + (r0 && normRepo((x.repo as string) || '') === r0 ? 'repository' : 'app link') + ' as #' + x.no + ' ' + x.name + ' (' + ((x.cities as unknown as Row)?.name || x.city) + ').', at('/city/' + x.city + '/p/' + x.slug)));

  /* ---- the score, and the host's decision ---- */
  const signals = out.filter((s) => s.w > 0), notes = out.filter((s) => s.w <= 0);
  const score = scoreOf(signals);
  const row: Row = { entry: id, score, signals, notes, pushes, commits, head, page, gh_etag: ghRead ? etag : null, checked_at: new Date(now).toISOString() };
  if (o.sweep) row.swept_at = new Date(now).toISOString();
  /* a clearing covers the reasons it saw; a new reason brings the entry back to the hosts */
  if (prev.review === 'cleared') {
    const seen = (prev.review_sig as string[]) || [];
    if (signals.some((s) => seen.indexOf(s.id) < 0)) Object.assign(row, { review: null, review_sig: [], review_note: null, review_by: null, review_at: null });
  }
  /* pushed after the submit (owner, 2026-12-08: "not flag but remove"): removed as a host's Remove does, with the line
     the builder reads. Once per push: a super admin who brings it back is not overruled by the same push, only a newer one */
  let removed = false;
  if (lastAfter && (prev.review as Review) !== 'removed' && !e.hidden_at && lastAfter > (Number(page.afterActed) || 0)) {
    page.afterActed = lastAfter; removed = true;
    Object.assign(row, { page, review: 'removed', review_sig: [], review_note: 'Pushed to the repository after the submit (' + afterN + (afterN === 1 ? ' time' : ' times') + ', the last at ' + hhmm(lastAfter) + '). You submit once, so the entry is off the list.', review_by: null, review_at: new Date(now).toISOString() });
  }
  const w = await db.from('entry_checks').upsert(row, { onConflict: 'entry' });
  if (w.error) return { ok: false, why: w.error.message };
  if (removed) { await db.from('entries').update({ hidden_at: new Date(now).toISOString() }).eq('id', id); forget(e.city as string); }
  /* whether a held entry is shown is the submit's to decide (lib/server/submit-job.ts publishes it) */
  if (o.cascade !== false) for (const x of twins.slice(0, 3)) await checkEntry(x.id as string, { cascade: false });
  const review = (row.review === null ? null : ((row.review as Review) ?? (prev.review as Review)) ?? null);
  return { ok: true, score, signals, waits: waiting(standingOf(score, review)), unchecked: out.some((s) => s.id === 'unchecked') };
}

/* The run every few minutes (the cron): entries in places that are building and not read for 30 minutes, and once
   each, every entry of a place that has closed. Bounded per run so it never outlasts the function. */
export async function sweep(budgetMs = 50_000): Promise<{ checked: number; swept: number }> {
  const db = admin(), t0 = Date.now(), now = new Date().toISOString();
  /* never the test run's places (lib/test-run.ts): their sample projects have made-up repositories */
  const { data: live } = await db.from('cities').select('id, build_start, build_end').not('build_start', 'is', null).lte('build_start', now).neq('event', TEST_EVENT);
  const ids = (live || []).map((c) => c.id as string);
  if (!ids.length) return { checked: 0, swept: 0 };
  /* a capture that is still queued (Vercel was busy starting sandboxes) or was started and never finished (the function
     was cut off): read the page again, many at once, each given the run's time left to get a sandbox */
  const { data: stuck } = await db.from('entries').select('id').in('capture', ['queued', 'running']).lt('updated_at', new Date(Date.now() - 4 * MIN).toISOString()).order('updated_at').limit(40);
  await Promise.all((stuck || []).map((x) => captureEntry(x.id as string, { wait: Math.max(5_000, budgetMs - 40_000 - (Date.now() - t0)) }).catch(() => null)));
  const ents = await allRows<Row>((x, y) => db.from('entries').select('id, city, entry_checks(checked_at, swept_at)').in('city', ids).order('id').range(x, y));
  const byCity = new Map((live || []).map((c) => [c.id as string, c]));
  /* what is due, the oldest read first (never read before everything else), then a few at a time: a run is short, and a
     few thousand entries take many runs */
  const due: { id: string; closed: boolean; at: number }[] = [];
  for (const x of ents) {
    const c = byCity.get(x.city as string)!, ck = (Array.isArray(x.entry_checks) ? x.entry_checks[0] : x.entry_checks) as Row | null;
    const closed = !!c.build_end && Date.now() > ms(c.build_end) + 2 * MIN;
    if (closed) { if (!ck?.swept_at) due.push({ id: x.id as string, closed: true, at: ck?.checked_at ? ms(ck.checked_at) : 0 }); }
    else if (!ck?.checked_at || Date.now() - ms(ck.checked_at) > 30 * MIN) due.push({ id: x.id as string, closed: false, at: ck?.checked_at ? ms(ck.checked_at) : 0 });
  }
  due.sort((p, q) => p.at - q.at);
  let checked = 0, swept = 0, next = 0;
  const worker = async () => {
    while (next < due.length && Date.now() - t0 < budgetMs && !githubLimited()) {
      const j = due[next++];
      await checkEntry(j.id, j.closed ? { sweep: true, cascade: false } : { cascade: false });
      if (j.closed) swept++; else checked++;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { checked, swept };
}

/* show or hold an entry; a held one keeps the moment it was first held */
export async function setHeld(id: string, held: boolean): Promise<void> {
  const db = admin();
  if (held) await db.from('entries').update({ held_at: new Date().toISOString() }).eq('id', id).is('held_at', null);
  else await db.from('entries').update({ held_at: null }).eq('id', id).not('held_at', 'is', null);
}
