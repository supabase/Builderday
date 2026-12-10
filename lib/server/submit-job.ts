/* submit-job.ts: what happens to a press of Submit after it is taken. The press itself (entries.ts submitEntry) only
   checks what can be known at once (the list, the clock, the links' form) and answers within a second; the rest runs
   here, step by step, each step written to the submission so the person sees it move:
     link     the link to your app opens (public, not flagged, no login wall) and its title and description name the entry
     repo     GitHub can read the repository and it was made on the day
     key      the editor line is not in the repository (when it is: replaced, flagged)
     capture  the page read in a real browser: the screenshot, the clip, the icon, which Supabase it calls
     checks   the fair-play checks (lib/server/checks.ts) on this version
     publish  written into the entry and shown; or kept for a host
   Only then does the version reach the pages. A first entry stays held (not public) until then; an edit leaves the
   version already shown in place and swaps in at the end.
   The press time is the one that counts for the deadline: a submit pressed at minute 89 goes in, however long its
   checks take. Rules for what waits for a host: a fair-play flag, or a page that could not be read in three tries. */
import { after } from 'next/server';
import { admin } from './supabase';
import { forget } from './snapshot';
import { checkEntry } from './checks';
import { pageFacts, nameAndPitch } from './page';
import { checkLink, repoFacts, shareImageUrl } from './entries';
import { boardRow } from './sub-board';
import { captureOn, readOnce, readersUp, workersAlive, mergePage, Busy, type CapOut } from './capture';
import { verify, type Draft } from '@/lib/submit';
import { slugOf, entryName, wellFormed } from '@/lib/forms';

export const STEPS = ['link', 'repo', 'capture', 'checks', 'publish'] as const;
export type StepId = (typeof STEPS)[number];
export type StepState = 'wait' | 'run' | 'ok' | 'warn' | 'fail' | 'skip';
export type Step = { s: StepState; say?: string; n?: number };
export type SubState = 'checking' | 'published' | 'held' | 'refused' | 'replaced';
/* what the person sees of their submit */
export type SubmissionView = { id: string; state: SubState; steps: Record<StepId, Step>; error: string | null; field: string | null; note: string | null; pressedAt: string; doneAt: string | null; name: string | null };

type Row = Record<string, unknown>;
export type Input = { repo: string; demo: string; video: string; keep: boolean; fromPage: boolean; via: 'web' | 'editor'; upload: string | null };
export type DraftRow = { name?: string; pitch?: string; url?: string; repo?: string | null; video?: string | null; flags?: string[]; picture?: string | null; picture_from?: string | null; favicon?: string | null; clip?: string | null; clip_ms?: number | null; products?: string[]; capture?: string | null; page?: { ref?: string; keyIat?: number } | null };

const MIN = 60_000;
/* a capture tried again after a failure: three tries, a short wait between (a page that will not load should not hold
   its builder for minutes) */
const CAP_TRIES = 3, CAP_BACKOFF = [10_000, 30_000, 60_000];

export const firstSteps = (o: { demo: boolean; repo: boolean; capture: boolean }): Record<StepId, Step> => ({
  link: { s: o.demo ? 'wait' : 'skip' }, repo: { s: o.repo ? 'wait' : 'skip' },
  capture: { s: o.capture ? 'wait' : 'skip' }, checks: { s: 'wait' }, publish: { s: 'wait' },
});

export function viewOf(s: Row): SubmissionView {
  const d = (s.draft as DraftRow) || {};
  return { id: s.id as string, state: s.state as SubState, steps: s.steps as Record<StepId, Step>, error: (s.error as string) || null, field: (s.field as string) || null, note: (s.note as string) || null, pressedAt: new Date(s.pressed_at as string).toISOString(), doneAt: s.done_at ? new Date(s.done_at as string).toISOString() : null, name: d.name || null };
}

/* the person's latest submit in an event that still means something to them: checking, waiting for a host, refused
   in the last hour, or shown in the last minute */
export async function latestOf(person: string, event: string): Promise<SubmissionView | null> {
  const { data } = await admin().from('submissions').select('*').eq('person', person).eq('event', event).neq('state', 'replaced').order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const age = Date.now() - new Date((data.done_at || data.updated_at) as string).getTime();
  if (data.state === 'published' && age > MIN) return null;
  if (data.state === 'refused' && age > 60 * MIN) return null;
  return viewOf(data);
}

/* one submit's state for its person; a submit nobody is working on (a function cut off) is started again from here,
   so the person's own page keeps it moving */
export async function statusFor(who: { person: string } | { auth: string }, id: string): Promise<SubmissionView | null> {
  /* the sheets: from this server's board of recent changes (one read a second for all of them) */
  if ('auth' in who) {
    const r = await boardRow(id, who.auth);
    if (!r) return null;
    if (r.state === 'checking' && stalled(r)) after(() => runSubmission(id));
    return viewOf(r);
  }
  /* one call: the submission, only when it is this person's own */
  const q = admin().from('submissions').select('*, people!inner(auth_user)').eq('id', id);
  const { data } = await ('auth' in who ? q.eq('people.auth_user', who.auth) : q.eq('person', who.person)).maybeSingle();
  if (!data) return null;
  if (data.state === 'checking' && stalled(data)) after(() => runSubmission(id));
  return viewOf(data);
}
function stalled(s: Row): boolean {
  const now = Date.now(), lease = s.lease ? new Date(s.lease as string).getTime() : 0;
  if (lease > now) return false;
  /* just pressed or just written: its own run may be waiting for its turn on that server */
  if (s.updated_at && now - new Date(s.updated_at as string).getTime() < 20_000) return false;
  /* waiting for a page reader: only when the reader's lease ran out or the next try is due and no reader is up */
  if (s.cap === 'claimed') return !!s.cap_lease && new Date(s.cap_lease as string).getTime() < now - 30_000;
  /* queued at the press: the readers take it; picked up here only when none has for a minute (no reader up) */
  if (s.cap === 'queued') return (!s.cap_after || new Date(s.cap_after as string).getTime() <= now) && !!s.updated_at && now - new Date(s.updated_at as string).getTime() > 60_000;
  return true;
}

/* ---- the run ---- */
/* a few runs at once on one server: a room pressing Submit in the same minute would otherwise start hundreds of runs,
   each asking the database a dozen times in its first seconds, and every press and page would wait behind them. The
   rest wait here for a turn (the lease is taken only then); one that waits too long is left for the next ask. */
const AT_ONCE = 16, GIVE_UP = 240_000;
let running = 0;
const turns: (() => void)[] = [];
async function turn(first = false): Promise<boolean> {
  if (running < AT_ONCE) { running++; return true; }
  return new Promise((res) => {
    const t = setTimeout(() => { const i = turns.indexOf(go); if (i >= 0) turns.splice(i, 1); res(false); }, GIVE_UP);
    const go = () => { clearTimeout(t); running++; res(true); };
    if (first) turns.unshift(go); else turns.push(go);
  });
}
function done() { running--; const next = turns.shift(); if (next) next(); }

export async function runSubmission(id: string, back = false): Promise<void> {
  if (!(await turn(back))) return;
  try { await runNow(id); } finally { done(); }
}
async function runNow(id: string): Promise<void> {
  const db = admin();
  const { data: got } = await db.rpc('lease_submission', { sid: id, secs: 120 });
  if (!got) return;
  /* the lease is let go at the end, unless the run asked to be tried again later (a GitHub retry): then it stands until then */
  let later = false, wait = false;
  try { const r = await work(id); later = r === 'later'; wait = r === 'wait'; }
  catch (err) { console.error('submission', id, String(err).slice(0, 300)); }
  finally { if (!later) await db.from('submissions').update({ lease: null }).eq('id', id).eq('state', 'checking'); }
  /* the reader may have handed the page back while this run held the lease (its own call to go on was turned away):
     then this run goes on now */
  if (wait) {
    const { data: c } = await db.from('submissions').select('state, cap').eq('id', id).single();
    if (c?.state === 'checking' && (c.cap === 'done' || c.cap === 'failed')) return runNow(id);
  }
}

async function work(id: string): Promise<'later' | 'wait' | void> {
  const db = admin();
  const { data: s } = await db.from('submissions').select('*, cities(name, build_start, build_end, offset_min)').eq('id', id).single();
  if (!s || s.state !== 'checking') return;
  const c = s.cities as Row, inp = s.input as Input, steps = { ...(s.steps as Record<StepId, Step>) };
  const draft: DraftRow = { ...((s.draft as DraftRow) || {}) };
  /* each step's state is written as it changes, with the draft so far, so a reload or another function picks up there */
  const save = async (more: Row = {}) => { const w = await db.from('submissions').update({ steps, draft: clean(draft), updated_at: new Date().toISOString(), ...more }).eq('id', id).eq('state', 'checking'); if (w.error) console.error('submission save', id, w.error.message); };
  const set = (k: StepId, st: StepState, say?: string) => { steps[k] = say ? { s: st, say } : { s: st }; };
  const refuse = async (error: string, field: string, k: StepId) => {
    (Object.keys(steps) as StepId[]).forEach((x) => { if (steps[x].s === 'run') steps[x] = { s: 'wait' }; });
    set(k, 'fail', error);
    await db.from('submissions').update({ steps, draft: clean(draft), state: 'refused', error, field, done_at: new Date().toISOString(), ...(s.first ? { entry: null } : {}) }).eq('id', id).eq('state', 'checking');
    /* a first entry that was never shown goes with it, so the person starts clean */
    if (s.first && s.entry) await db.from('entries').delete().eq('id', s.entry as string).not('held_at', 'is', null);
  };

  /* ---- link and repo: at once, each written as it lands ---- */
  if ((['link', 'repo'] as StepId[]).some((k) => steps[k].s === 'wait' || steps[k].s === 'run')) {
    if (inp.demo) set('link', 'run'); if (inp.repo) set('repo', 'run');
    await save();
    const [facts, page, link] = await Promise.all([
      inp.repo ? repoFacts(inp.repo, c.build_start as string) : Promise.resolve(null),
      inp.demo ? pageFacts(inp.demo) : Promise.resolve(null),
      inp.demo ? checkLink(inp.demo) : Promise.resolve({ ok: true as const, final: '' }),
    ]);
    if (inp.demo) {
      if (!link.ok && !link.soft) return refuse(link.error, 'demo', 'link');
      set('link', link.ok ? 'ok' : 'warn', link.ok ? undefined : 'It did not open just now; the hosts will look.');
    }
    const flags: string[] = [];
    if (!link.ok) flags.push('demo');
    /* the name and pitch: the page's own title and description; with no title, the name it had, or "Entry N" */
    const np = page ? nameAndPitch(page) : { name: '', pitch: '' };
    const { data: e } = await db.from('entries').select('name, slug').eq('id', s.entry as string).maybeSingle();
    let name = np.name || (!s.first && e?.name ? String(e.name) : '');
    if (!name) {
      const [{ count }, { data: named }] = await Promise.all([db.from('entries').select('id', { count: 'exact', head: true }).eq('city', s.city).is('held_at', null), db.from('entries').select('name').eq('city', s.city).like('name', 'Entry %')]);
      const top = Math.max(0, ...(named || []).map((r) => parseInt(String(r.name).slice(6), 10) || 0));
      name = entryName(Math.max((count || 0) + 1, top + 1));
    }
    const d: Draft = { name, pitch: np.pitch, repo: inp.repo, demo: inp.demo, video: inp.video, city: s.city as string, cityName: c.name as string, deadline: c.build_end as string };
    const verdict = verify(d, { now: new Date(s.pressed_at as string), hasEntry: !s.first, off: c.offset_min as number, repo: inp.repo ? facts || undefined : undefined, noRepo: !inp.repo });
    const { data: ev } = await db.from('events').select('repo_new').eq('id', s.event).maybeSingle();
    if (ev && ev.repo_new === false && verdict.refused.some((r) => r.check === 'age')) { verdict.refused = verdict.refused.filter((r) => r.check !== 'age'); verdict.flags.push('age'); verdict.ok = verdict.refused.length === 0; }
    if (inp.repo) {
      if (!verdict.ok) { const r = verdict.refused[0]; return refuse(r.say, r.check === 'closed' ? 'closed' : 'repo', 'repo'); }
      set('repo', facts ? 'ok' : 'warn', facts ? undefined : 'GitHub did not answer; checked again later.');
    }
    flags.push(...verdict.flags.filter((f) => flags.indexOf(f) < 0));
    Object.assign(draft, { name, pitch: np.pitch, url: inp.demo || inp.repo, repo: inp.repo || null, video: inp.video || null, flags });
    await save();
  }

  /* ---- capture: queued for a reader at the press (or here, when that was not done), else a sandbox started here.
     A reader's result is in cap_out (read fresh: it may have landed while the steps above ran) ---- */
  if (steps.capture.s === 'wait' || steps.capture.s === 'run') {
    const { data: cs } = await db.from('submissions').select('cap, cap_out').eq('id', id).single();
    const cap = (cs?.cap as string) || 'none';
    if (!captureOn() || !inp.demo) set('capture', 'skip');
    else if (cap === 'done') { if (cs?.cap_out) takeCapture(draft, cs.cap_out as CapOut, inp); set('capture', 'ok'); await save(); }
    else if (cap === 'failed') { draft.capture = 'failed'; set('capture', 'fail', 'The page could not be read in a browser.'); await save(); }
    else if (cap === 'queued' || cap === 'claimed') { set('capture', 'run', 'Waiting for a browser'); await save(); return 'wait'; }
    else if (!s.first && await sameRead(s.entry as string, inp, draft)) { set('capture', 'ok'); await save({ cap: 'done' }); }
    else if (await readersUp()) {
      /* the readers take it from here; /api/capture/done brings it back */
      set('capture', 'run', 'Waiting for a browser'); await save({ cap: 'queued', cap_after: s.cap_after ?? null });
      return 'wait';
    } else {
      set('capture', 'run'); await save();
      let out: CapOut | null = null, tries = s.cap_tries as number;
      for (; tries < CAP_TRIES && !out; tries++) {
        try { out = await readOnce(inp.demo, s.city as string, 'sub-' + id, Date.now() + 60_000); }
        catch (err) {
          if (!(err instanceof Busy)) console.error('capture', id, String(err).slice(0, 200));
          if (tries + 1 < CAP_TRIES) { await db.from('submissions').update({ cap_tries: tries + 1, lease: new Date(Date.now() + 120_000 + CAP_BACKOFF[tries]).toISOString() }).eq('id', id); await new Promise((r) => setTimeout(r, Math.min(CAP_BACKOFF[tries], 40_000))); }
        }
      }
      await db.from('submissions').update({ cap_tries: tries, cap: out ? 'done' : 'failed' }).eq('id', id);
      if (out) takeCapture(draft, out, inp);
      else draft.capture = 'failed';
      set('capture', out ? 'ok' : 'fail', out ? undefined : 'The page could not be read in a browser.');
      await save();
    }
  }
  return finish(id, steps, draft);
}

/* the same link as the version shown, read in the last half hour: its reading stands (no browser for a press that only
   changed nothing, or the name) */
const REREAD = 30 * MIN;
async function sameRead(entry: string, inp: Input, draft: DraftRow): Promise<boolean> {
  const { data: e } = await admin().from('entries').select('url, capture, captured_at, favicon, clip, clip_ms, products, picture, picture_from').eq('id', entry).maybeSingle();
  if (!e || e.url !== inp.demo || e.capture !== 'done' || !e.captured_at || Date.now() - new Date(e.captured_at as string).getTime() > REREAD) return false;
  Object.assign(draft, { favicon: e.favicon, clip: e.clip, clip_ms: e.clip_ms ?? null, products: e.products || [], capture: 'done' });
  if (!inp.upload && e.picture_from === 'shot' && draft.picture_from !== 'upload') { draft.picture = e.picture; draft.picture_from = 'shot'; }
  return true;
}

/* what a reading adds to the version: the icon, the clip, the products, and the screenshot as its picture unless the
   person uploaded one */
export function takeCapture(draft: DraftRow, out: CapOut, inp: Input) {
  Object.assign(draft, { favicon: out.icon, clip: out.clip, clip_ms: out.clipMs ?? null, products: out.products, capture: 'done', page: out.page });
  if (!inp.upload && out.shot && draft.picture_from !== 'upload') { draft.picture = out.shot; draft.picture_from = 'shot'; }
}

/* a page reader's answer (from /api/capture/done): kept with the submission, then the run goes on to the checks */
export async function captureBack(id: string, worker: string, r: { ok: boolean; out?: CapOut; error?: string }): Promise<void> {
  const db = admin();
  const { data: s } = await db.from('submissions').select('id, state, cap, cap_worker, cap_tries').eq('id', id).maybeSingle();
  if (!s || s.state !== 'checking' || s.cap !== 'claimed' || s.cap_worker !== worker) return;
  /* only the capture's own columns: the run may be writing the steps and the draft at this moment */
  if (r.ok && r.out) {
    await db.from('submissions').update({ cap: 'done', cap_out: r.out, cap_lease: null }).eq('id', id).eq('state', 'checking');
    await db.rpc('capture_worker_tally', { w: worker, good: true });
    return runSubmission(id, true);
  }
  const tries = s.cap_tries as number;
  console.warn('capture failed', id, 'try', tries, 'reader', worker, String(r.error || 'no files').slice(0, 300));
  if (tries < CAP_TRIES) {
    await db.from('submissions').update({ cap: 'queued', cap_after: new Date(Date.now() + CAP_BACKOFF[Math.max(0, tries - 1)]).toISOString(), cap_lease: null }).eq('id', id).eq('state', 'checking');
    return;
  }
  await db.rpc('capture_worker_tally', { w: worker, good: false });
  await db.from('submissions').update({ cap: 'failed', cap_lease: null }).eq('id', id).eq('state', 'checking');
  return runSubmission(id, true);
}

/* ---- checks, then shown or kept for a host ---- */
async function finish(id: string, steps: Record<StepId, Step>, draft: DraftRow): Promise<'later' | void> {
  const db = admin();
  const { data: s } = await db.from('submissions').select('id, state, entry, first, city, input, steps').eq('id', id).single();
  if (!s || s.state !== 'checking') return;
  const inp = s.input as Input;
  const save = async (more: Row = {}) => { const w = await db.from('submissions').update({ steps, draft: clean(draft), updated_at: new Date().toISOString(), ...more }).eq('id', id).eq('state', 'checking'); if (w.error) console.error('submission save', id, w.error.message); };

  /* the picture when the capture gave none: the upload, the one already shown (asked to keep), or the page's share image */
  if (inp.upload) { draft.picture = inp.upload; draft.picture_from = 'upload'; }
  else if (!draft.picture) {
    const { data: e } = await db.from('entries').select('picture, picture_from').eq('id', s.entry as string).maybeSingle();
    if (inp.keep && e?.picture) { draft.picture = e.picture as string; draft.picture_from = e.picture_from as string; }
    else if (inp.demo) { const u = await shareImageUrl(s.city as string, 'sub-' + id, inp.demo); if (u) { draft.picture = u; draft.picture_from = 'share'; } }
  }

  steps.checks = { s: 'run' }; await save();
  /* GitHub is read in full for a new repository; for the same one, its push log decides (nothing pushed since the last
     check: GitHub's reasons stand, one call instead of seven) */
  const { data: shownRepo } = await db.from('entries').select('repo').eq('id', s.entry as string).maybeSingle();
  const sameRepo = !s.first && !!draft.repo && shownRepo?.repo === draft.repo;
  const ck = await checkEntry(s.entry as string, { force: !sameRepo, as: { repo: draft.repo ?? null, url: draft.url, products: draft.products || [], capture: draft.capture ?? null, flags: draft.flags || [] } });
  if (draft.page) await mergePage(s.entry as string, draft.page);
  /* GitHub could not be read: tried again shortly (the person's page or the sweep starts it), shown after three tries */
  const tries = steps.checks.n || 0;
  if (ck.ok && ck.unchecked && tries < 2) {
    steps.checks = { s: 'run', say: 'GitHub is busy, trying again', n: tries + 1 };
    await save({ lease: new Date(Date.now() + 20_000).toISOString() });
    return 'later';
  }
  const waits = !!ck.waits, unreadable = draft.capture === 'failed';
  if (waits || unreadable) {
    const note = waits ? 'The fair-play checks found something a host should look at.' : 'The page could not be read in a browser after three tries.';
    steps.checks = { s: waits ? 'warn' : 'ok', say: waits ? 'A host will take a look' : undefined };
    steps.publish = { s: 'warn', say: 'Waiting for a host' };
    /* a first entry takes the version, still held, so the hosts see what it is; an edit keeps the shown one */
    if (s.first) await db.from('entries').update({ ...entryFields(draft), updated_at: new Date().toISOString() }).eq('id', s.entry as string);
    await db.from('submissions').update({ steps, draft: clean(draft), state: 'held', note, done_at: new Date().toISOString() }).eq('id', id).eq('state', 'checking');
    forget(s.city as string);
    return;
  }
  steps.checks = { s: 'ok' };
  const p = await publish(id, steps, draft);
  /* it could not be written into the entry: kept for a host (Show it on the desk), never tried again and again with the
     sheet standing still */
  if (!p.ok && p.error !== 'That submit is no longer waiting.') {
    steps.publish = { s: 'warn', say: 'Waiting for a host' };
    await db.from('submissions').update({ steps, draft: clean(draft), state: 'held', note: 'It could not be shown by itself. Press Show it to try again.', done_at: new Date().toISOString() }).eq('id', id).eq('state', 'checking');
    forget(s.city as string);
  }
}

/* every string in a draft without half an emoji, so a write never fails on text taken from someone's page */
function clean<T>(v: T): T {
  if (typeof v === 'string') return wellFormed(v) as T;
  if (Array.isArray(v)) return v.map(clean) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) as T;
  return v;
}

const entryFields = (d: DraftRow) => clean({
  name: d.name, pitch: d.pitch ?? '', url: d.url, repo: d.repo ?? null, video: d.video ?? null, flags: d.flags || [],
  picture: d.picture ?? null, picture_from: d.picture_from ?? null, favicon: d.favicon ?? null, clip: d.clip ?? null, clip_ms: d.clip_ms ?? null,
  products: d.products || [], capture: d.capture ?? null, ...(d.capture === 'done' ? { captured_at: new Date().toISOString() } : {}),
});

/* the version into its entry, shown. A first entry gets its address from its name now, and keeps it for good */
export async function publish(id: string, steps: Record<StepId, Step> | null, draft: DraftRow | null, o: { by?: string } = {}): Promise<{ ok: boolean; error?: string }> {
  const db = admin();
  const { data: s } = await db.from('submissions').select('*').eq('id', id).single();
  if (!s || (s.state !== 'checking' && s.state !== 'held')) return { ok: false, error: 'That submit is no longer waiting.' };
  const d = draft || (s.draft as DraftRow), st = { ...(steps || (s.steps as Record<StepId, Step>)) };
  const { data: e } = await db.from('entries').select('id, slug, held_at').eq('id', s.entry as string).maybeSingle();
  if (!e) return { ok: false, error: 'The entry is gone.' };
  const row: Row = { ...entryFields(d), held_at: null, updated_at: new Date().toISOString() };
  if (String(e.slug).startsWith('new-')) row.slug = await freeSlug(s.city as string, d.name || 'project', e.id as string);
  let w = await db.from('entries').update(row).eq('id', e.id);
  for (let k = 0; w.error?.code === '23505' && k < 5; k++) { row.slug = (row.slug || e.slug) + '-' + (Math.floor(Math.random() * 900) + 100); w = await db.from('entries').update(row).eq('id', e.id); }
  if (w.error) { console.error('publish', id, w.error.message); return { ok: false, error: 'It could not be shown. Try again.' }; }
  st.publish = { s: 'ok', say: o.by ? 'Shown by a host' : undefined };
  if (st.checks.s === 'wait' || st.checks.s === 'run') st.checks = { s: 'ok' };
  await db.from('submissions').update({ steps: st, draft: clean(d), state: 'published', note: o.by ? 'Shown by ' + o.by : s.note, done_at: new Date().toISOString(), lease: null }).eq('id', id);
  forget(s.city as string);
  return { ok: true };
}

async function freeSlug(city: string, name: string, self: string): Promise<string> {
  const base = slugOf(name) || 'project';
  const { data: taken } = await admin().from('entries').select('slug').eq('city', city).neq('id', self).like('slug', base + '%');
  const set = new Set((taken || []).map((t) => t.slug)); let slug = base;
  for (let k = 2; set.has(slug); k++) slug = base + '-' + k;
  return slug;
}

/* the sweep's part: submits nobody is working on (a function cut off, a capture retry due with no reader up) */
export async function resumeStalled(limit = 40): Promise<number> {
  const db = admin(), now = new Date().toISOString();
  const { data } = await db.from('submissions').select('*').eq('state', 'checking').or('lease.is.null,lease.lt.' + now).order('pressed_at').limit(limit * 3);
  const due = (data || []).filter(stalled).slice(0, limit);
  const readers = due.length ? await workersAlive() : 0;
  /* with readers up, a queued capture is theirs */
  const mine = due.filter((s) => !(readers && (s.cap === 'queued' || s.cap === 'claimed')));
  await Promise.all(mine.map((s) => runSubmission(s.id as string).catch(() => null)));
  return mine.length;
}

/* the editor's submit waits for the outcome (an editor shows one answer per call): the run is started here, and the
   submission read until it is shown, kept for a host or refused, up to `ms`. Past that it goes on without the call */
export async function settle(id: string, ms: number): Promise<SubmissionView | null> {
  const db = admin(), end = Date.now() + ms;
  void runSubmission(id).catch(() => null);
  for (;;) {
    const { data } = await db.from('submissions').select('*').eq('id', id).maybeSingle();
    if (!data) return null;
    if (data.state !== 'checking' || Date.now() > end) return viewOf(data);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
