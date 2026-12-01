// checks-test.mjs: the entry checks (lib/server/checks.ts) against real public repositories, and the hold around
// them: the builder's view, their note, the host's Cleared and Removed, a super admin taking one back, the editor's
// status, and the round the cron runs.
//   node supabase/scripts/checks-test.mjs [--site http://localhost:4338] [--keep]
// The site must run on the local stack with HACKDAY_FAKE_SUPABASE=1 and real GitHub (no HACKDAY_FAKE_GITHUB). It reads
// GitHub's public API (a few dozen calls), uses five cities' clocks and puts them back, and makes people under
// @checks.test that it deletes after.
import { createHmac } from 'node:crypto';
import { env, rest } from './env.mjs';

const e = env(), args = process.argv.slice(2), SITE = args.includes('--site') ? args[args.indexOf('--site') + 1] : 'http://localhost:4338';
const D = 'checks.test', min = 60000, em = (n) => n + '@' + D, iso = (t) => new Date(t).toISOString();
let bad = 0; const check = (t, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + t + (extra && !ok ? '  · ' + String(extra).slice(0, 400) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function jar() {
  const c = new Map(), cookie = () => Array.from(c, ([k, v]) => k + '=' + v).join('; ');
  const done = async (r) => {
    (r.headers.getSetCookie?.() || []).forEach((s) => { const [kv] = s.split(';'); const i = kv.indexOf('='); c.set(kv.slice(0, i), kv.slice(i + 1)); });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not json */ } return { status: r.status, body: j };
  };
  return {
    go: async (p, body) => done(await fetch(SITE + p, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { 'Content-Type': 'application/json', Cookie: cookie() }, body: body ? JSON.stringify(body) : undefined })),
    form: async (p, f) => done(await fetch(SITE + p, { method: 'POST', redirect: 'manual', headers: { Cookie: cookie() }, body: f })),
  };
}
async function bySupabase(email) {
  const j = jar(); const r = await j.go('/api/auth/supabase', { token: 'fake.' + email });
  if (r.status !== 200) throw new Error('Supabase sign-in failed for ' + email + ': ' + JSON.stringify(r) + ' (is HACKDAY_FAKE_SUPABASE=1 set on the site?)');
  return j;
}
const keyFor = (pass) => { const b = (x) => x.toString('base64url'); return b(Buffer.from(pass.id.replace(/-/g, ''), 'hex')) + b(createHmac('sha256', e.HACKDAY_KEY_SECRET).update('mcp:' + pass.id + ':' + pass.editor_version).digest().subarray(0, 18)); };
async function tool(key, name, a = {}) {
  const r = await fetch(SITE + '/api/mcp/' + key, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } }) });
  const j = await r.json(), res = j.result || {};
  return { error: !!res.isError, text: (res.content || []).map((x) => x.text).join(' ') || j.error?.message || '' };
}
const checksOf = async (entry) => (await rest(e, 'entry_checks?entry=eq.' + entry + '&select=*'))[0] || null;
async function waitChecks(entry, since = 0, ms = 90000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(1500)) { const k = await checksOf(entry); if (k?.checked_at && Date.parse(k.checked_at) > since) return k; }
  return null;
}
const ids = (k) => (k?.signals || []).map((s) => s.id).concat((k?.notes || []).map((s) => s.id));
const clean = async () => { await rest(e, 'people?email=like.*%40' + D, { method: 'DELETE' }); };

/* the cities used, and their clocks to put back */
const USE = ['seoul', 'singapore', 'peshawar', 'nouakchott', 'rosario'];
const was = await rest(e, 'cities?id=in.(' + USE.join(',') + ')&select=id,event,build_start,build_end,vote_end,submissions_paused');
const [ev0] = await rest(e, 'events?id=eq.' + was[0].event + '&select=id,open');
const setCity = (id, start, end) => rest(e, 'cities?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ build_start: iso(start), build_end: iso(end), vote_end: iso(end), submissions_paused: false }) });
const person = async (n, city) => { const [p] = await rest(e, 'people', { method: 'POST', body: JSON.stringify({ email: em(n), name: 'Checks ' + n }) }); const [pass] = await rest(e, 'passes', { method: 'POST', body: JSON.stringify({ person: p.id, city, source: 'host', checked_in_at: iso(Date.now()), checked_in_how: 'host' }) }); return { p, pass }; };
/* an entry put in directly (the submit's own block on old repositories would refuse most of these) */
const entry = async (n, city, repo, url, more = {}) => { const { p } = await person(n, city); const [x] = await rest(e, 'entries', { method: 'POST', body: JSON.stringify({ city, owner: p.id, event: ev0.id, slug: 'chk-' + n, name: 'Checks ' + n, repo, url, ...more }) }); return x; };

try {
  await clean();
  await rest(e, 'events?id=eq.' + ev0.id, { method: 'PATCH', body: JSON.stringify({ open: 'open' }) });

  // A. real repositories, read by the round after each city's close (the sweep reads everything)
  const SP = 'https://github.com/vercel/nextjs-subscription-payments';
  /* the builder's path uses a repository our token can read (the supabase organisation refuses long-lived tokens) */
  const spMade = Date.parse((await (await fetch('https://api.github.com/repos/vercel/nextjs-subscription-payments', { headers: e.GITHUB_TOKEN ? { authorization: 'Bearer ' + e.GITHUB_TOKEN } : {} })).json()).created_at);
  await setCity('singapore', Date.parse('2016-10-25T15:50:00Z'), Date.parse('2016-10-25T17:20:00Z'));
  await setCity('peshawar', Date.parse('2020-11-01T00:00:00Z'), Date.parse('2020-11-01T01:30:00Z'));
  await setCity('rosario', Date.parse('2024-06-01T00:00:00Z'), Date.parse('2024-06-01T01:30:00Z'));
  const fork = await entry('fork', 'singapore', 'https://github.com/jpadilla/next.js', 'https://example.com/next');
  const dep = await entry('dep', 'peshawar', SP, 'https://someone-else-entirely.vercel.app');
  const arc = await entry('arc', 'rosario', 'https://github.com/sindresorhus/is', 'https://supabase.com/launch-week', { capture: 'done', products: [] });
  const round = await jar().go('/api/checks');
  check('the round runs (no CRON_SECRET locally)', round.status === 200 && round.body?.swept >= 3, JSON.stringify(round));
  const [kf, kd, ka] = await Promise.all([checksOf(fork.id), checksOf(dep.id), checksOf(arc.id)]);
  console.log('     fork:', JSON.stringify((kf?.signals || []).concat(kf?.notes || []).map((s) => s.id + ' ' + s.w + ' · ' + s.say)));
  console.log('     deploys:', JSON.stringify((kd?.signals || []).concat(kd?.notes || []).map((s) => s.id + ' ' + s.w + ' · ' + s.say)));
  console.log('     archived:', JSON.stringify((ka?.signals || []).concat(ka?.notes || []).map((s) => s.id + ' ' + s.w + ' · ' + s.say)));
  check('a fork of a repository made before the start: fork-old', ids(kf).includes('fork-old'), JSON.stringify(kf?.signals));
  check('a fork: its parent’s old commits are not counted as the builder’s', !ids(kf).includes('old-commits'), JSON.stringify(kf?.signals));
  check('pushes after the close: late-push', ids(kd).includes('late-push'), JSON.stringify(kd?.signals));
  check('a vercel.app link the repository never deployed to: elsewhere', ids(kd).includes('elsewhere'), JSON.stringify(kd?.signals));
  check('the repository uses Supabase: no Supabase reason', !ids(kd).some((x) => /no-supabase/.test(x)), JSON.stringify(kd?.signals));
  check('the Wayback Machine has the address from before the day: archived', ids(ka).includes('archived'), JSON.stringify(ka?.signals));
  check('no Supabase on the page and none in the repository: no-supabase', ids(ka).includes('no-supabase'), JSON.stringify(ka?.signals));
  check('the scores add up as 1 − Π(1 − w)', [kf, kd, ka].every((k) => Math.abs(k.score - (1 - k.signals.reduce((p, s) => p * (1 - s.w), 1))) < 1e-6));
  check('swept once after the close', [kf, kd, ka].every((k) => k.swept_at));
  const round2 = await jar().go('/api/checks');
  check('a closed city is swept once only', round2.body?.swept === 0, JSON.stringify(round2.body));

  // B. the whole path for a builder: submit with two fields, the checks, the note, the host's decision
  await setCity('seoul', spMade - 60 * 1000, Date.now() + 60 * min);
  await setCity('nouakchott', spMade - 60 * 1000, Date.now() + 60 * min);
  const b1 = await person('b1', 'seoul'), b2 = await person('b2', 'nouakchott');
  const j1 = await bySupabase(em('b1')), j2 = await bySupabase(em('b2'));
  const f1 = new FormData(); f1.set('demo', 'https://supabase.com/builderday'); f1.set('repo', SP);
  const t1 = Date.now(), s1 = await j1.form('/api/entry', f1);
  check('submit takes the preview link and the repo alone', s1.status === 200 && !!s1.body?.entry, JSON.stringify(s1));
  check('the name comes from the page’s title', !!s1.body?.entry?.name && s1.body.entry.name !== 'Checks b1', JSON.stringify(s1.body?.entry?.name));
  const k1 = await waitChecks(s1.body.entry.id, t1);
  check('the checks run after the submit', !!k1, 'no entry_checks row');
  console.log('     builder:', JSON.stringify((k1?.signals || []).concat(k1?.notes || []).map((s) => s.id + ' ' + s.w + ' · ' + s.say)), 'score', k1?.score?.toFixed(2));
  const f2 = new FormData(); f2.set('demo', 'https://supabase.com/blog'); f2.set('repo', SP);
  const t2 = Date.now(), s2 = await j2.form('/api/entry', f2);
  check('a second builder submits the same repository', s2.status === 200, JSON.stringify(s2));
  const k2 = await waitChecks(s2.body.entry.id, t2);
  check('the same repository: "same" on the second entry', ids(k2).includes('same'), JSON.stringify(k2?.signals));
  const k1b = await waitChecks(s1.body.entry.id, t2);
  check('… and on the first (looked at again)', ids(k1b).includes('same'), JSON.stringify(k1b?.signals));
  check('same alone puts an entry over 0.3', k2.score >= 0.3, k2.score);

  const me2 = await j2.go('/api/me');
  check('the builder sees a host will come by, with the reason in words', me2.body?.entry?.check?.standing === 'check' && me2.body.entry.check.reasons.some((r) => /same repository/.test(r)), JSON.stringify(me2.body?.entry?.check));
  check('the builder never sees the score', !JSON.stringify(me2.body?.entry?.check || {}).match(/score|0\.\d/), JSON.stringify(me2.body?.entry?.check));
  const n2 = await j2.go('/api/entry/note', { note: 'My friend and I paired; this is my repo.' });
  check('the builder’s note reaches the hosts', n2.status === 200 && (await checksOf(s2.body.entry.id)).builder_note === 'My friend and I paired; this is my repo.', JSON.stringify(n2));

  const key2 = keyFor(b2.pass);
  const st2 = await tool(key2, 'status');
  check('the editor’s status says a host will come by', /A host will come by/.test(st2.text), st2.text);

  const host = await bySupabase('owner@hackday.test');
  const ds = await host.go('/api/desk/state?city=nouakchott&tab=entries');
  const de = ds.body?.entries?.find((x) => x.no === s2.body.entry.no);
  check('the desk shows the entry to check, its reasons, steps and the builder’s note', de?.check && ['check', 'likely'].includes(de.check.standing) && de.check.steps.length > 1 && de.check.builderNote, JSON.stringify(de?.check)?.slice(0, 300));
  check('the room steps never ask to explain the code', !de.check.steps.some((s) => /explain/i.test(s)));
  const ds1 = await host.go('/api/desk/state?city=nouakchott&tab=today');
  check('Today has the entries too, for its count', ds1.body?.entries?.some((x) => x.check), '');

  const r0 = await host.go('/api/desk', { action: 'entry.remove', city: 'nouakchott', no: s2.body.entry.no });
  check('Removed needs a reason the builder reads', r0.status === 400, JSON.stringify(r0));
  const c1 = await host.go('/api/desk', { action: 'entry.clear', city: 'seoul', no: s1.body.entry.no, note: 'Chat history from the start.' });
  check('Cleared', c1.status === 200, JSON.stringify(c1));
  const me1 = await j1.go('/api/me');
  check('the builder reads that a host cleared it', me1.body?.entry?.check?.standing === 'cleared', JSON.stringify(me1.body?.entry?.check));
  const again = await host.go('/api/desk', { action: 'entry.check', city: 'seoul', no: s1.body.entry.no });
  check('Check again keeps a clearing whose reasons have not changed', again.status === 200 && (await checksOf(s1.body.entry.id)).review === 'cleared', JSON.stringify(again));
  const r1 = await host.go('/api/desk', { action: 'entry.remove', city: 'nouakchott', no: s2.body.entry.no, note: 'Not their repository.' });
  check('Removed', r1.status === 200, JSON.stringify(r1));
  const hid = (await rest(e, 'entries?id=eq.' + s2.body.entry.id + '&select=hidden_at'))[0];
  check('… hides the entry', !!hid.hidden_at);
  const me2b = await j2.go('/api/me');
  check('the builder reads it was removed, and why', me2b.body?.entry?.check?.standing === 'removed' && me2b.body.entry.check.removedWhy === 'Not their repository.', JSON.stringify(me2b.body?.entry?.check));
  const st2b = await tool(key2, 'status');
  check('the editor says it was removed, and why', /removed your entry: Not their repository/.test(st2b.text), st2b.text);
  const log = await rest(e, 'log?what=in.(clear%20entry,remove%20entry)&target=in.(' + s1.body.entry.id + ',' + s2.body.entry.id + ')&select=what');
  check('both decisions are in the log', log.length === 2, JSON.stringify(log));
  const back = await host.go('/api/desk', { action: 'entry.reopen', city: 'nouakchott', no: s2.body.entry.no });
  const k2c = await checksOf(s2.body.entry.id), hid2 = (await rest(e, 'entries?id=eq.' + s2.body.entry.id + '&select=hidden_at'))[0];
  check('a super admin takes a removal back: shown, and waiting on a host again', back.status === 200 && !k2c.review && !hid2.hidden_at, JSON.stringify(back));

  const f3 = new FormData(); f3.set('demo', 'https://supabase.com/builderday'); f3.set('repo', SP); f3.set('name', 'My own name'); f3.set('pitch', 'Typed by me'); f3.set('keep', '1');
  const s3 = await j1.form('/api/entry', f3);
  check('the builder can type over the name and pitch', s3.body?.entry?.name === 'My own name' && s3.body.entry.pitch === 'Typed by me', JSON.stringify(s3.body?.entry));
  const f4 = new FormData(); f4.set('demo', 'https://supabase.com/builderday'); f4.set('repo', SP); f4.set('page', '1'); f4.set('keep', '1');
  const s4 = await j1.form('/api/entry', f4);
  check('Read the page again takes the name and pitch from the page once more', s4.body?.entry?.name === s1.body.entry.name, JSON.stringify(s4.body?.entry?.name));
  const t5 = await tool(keyFor(b1.pass), 'submit', { repo: SP, link: 'https://supabase.com/builderday' });
  check('the editor submits with the repo and the link alone', !t5.error && /is updated|You are in/.test(t5.text), t5.text);
} finally {
  await sleep(4000);   /* the checks of the last submits finish after their answers */
  /* --keep: leave the people, entries and clocks as they are, to look at the desk and the sheets by hand */
  if (args.includes('--keep')) { console.log('kept: people @' + D + ', cities ' + USE.join(', ')); process.exit(bad ? 1 : 0); }
  await clean();
  for (const c of was) await rest(e, 'cities?id=eq.' + c.id, { method: 'PATCH', body: JSON.stringify({ build_start: c.build_start, build_end: c.build_end, vote_end: c.vote_end, submissions_paused: c.submissions_paused }) });
  await rest(e, 'events?id=eq.' + ev0.id, { method: 'PATCH', body: JSON.stringify({ open: ev0.open }) });
}
console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
