// internal-test.mjs: the internal Builder Day (Friday 4 December) run through end to end on the local stack, on a site
// in run mode (NEXT_PUBLIC_RUN=internal, lib/day-data.ts RUN): its own event and its one place, made from the desk as a
// super admin would; its pages closed until the day pages open (the desk opens them here, then puts the gate back); a
// host checks people in and starts the clock; builders submit with the link and the repo; the checks hold every entry
// for a host; people vote (counts hidden until 60); the close stops it all; and Builder Day's own rows never move.
//   node supabase/scripts/internal-test.mjs [--site http://localhost:4339] [--keep]
// The site must run on the local stack with HACKDAY_FAKE_SUPABASE=1, NEXT_PUBLIC_RUN=internal and the test domains
// counted as the team (NEXT_PUBLIC_STAFF_DOMAINS=supabase.io,supabase.com,internal.test,hackday.test). It makes people
// under @internal.test and deletes them after (unless --keep); the event and the place stay, ready for the day.
import { env, rest } from './env.mjs';

const e = env(), args = process.argv.slice(2), SITE = args.includes('--site') ? args[args.indexOf('--site') + 1] : 'http://localhost:4339';
const D = 'internal.test', min = 60000, em = (n) => n + '@' + D, iso = (t) => new Date(t).toISOString();
const ID = 'internal', LUMA = 'evt-AUf70kxk4qK7drA', EVENT = 'internal-2026', DAY = 'builder-day-2026';
let bad = 0; const check = (t, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + t + (extra && !ok ? '  · ' + String(extra).slice(0, 400) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function jar() {
  const c = new Map(), cookie = () => Array.from(c, ([k, v]) => k + '=' + v).join('; ');
  const done = async (r) => {
    (r.headers.getSetCookie?.() || []).forEach((s) => { const [kv] = s.split(';'); const i = kv.indexOf('='); c.set(kv.slice(0, i), kv.slice(i + 1)); });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not json */ } return { status: r.status, body: j, text: t, to: r.headers.get('location') };
  };
  return {
    go: async (p, body) => done(await fetch(SITE + (p === '/' ? '' : p), { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { 'Content-Type': 'application/json', Cookie: cookie() }, body: body ? JSON.stringify(body) : undefined })),
    form: async (p, f) => done(await fetch(SITE + (p === '/' ? '' : p), { method: 'POST', redirect: 'manual', headers: { Cookie: cookie() }, body: f })),
  };
}
async function bySupabase(email) {
  const j = jar(); const r = await j.go('/api/auth/supabase', { token: 'fake.' + email });
  if (r.status !== 200) throw new Error('Supabase sign-in failed for ' + email + ': ' + JSON.stringify(r.body) + ' (is HACKDAY_FAKE_SUPABASE=1 set on the site?)');
  return j;
}
/* the people, and their stand-in sign-in accounts (a person deleted while the account stays would come back without one) */
const clean = async () => {
  await rest(e, 'people?email=like.*%40' + D, { method: 'DELETE' });
  const h = { apikey: e.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + e.SUPABASE_SERVICE_ROLE_KEY };
  const { users = [] } = await (await fetch(e.NEXT_PUBLIC_SUPABASE_URL + '/auth/v1/admin/users?per_page=1000', { headers: h })).json();
  for (const u of users.filter((u) => (u.email || '').endsWith('@' + D))) await fetch(e.NEXT_PUBLIC_SUPABASE_URL + '/auth/v1/admin/users/' + u.id, { method: 'DELETE', headers: h });
};
const setClock = (start, end) => rest(e, 'cities?id=eq.' + ID, { method: 'PATCH', body: JSON.stringify({ build_start: iso(start), build_end: iso(end), vote_end: iso(end) }) });
const submit = (j, link, repo) => { const f = new FormData(); f.set('demo', link); f.set('repo', repo); return j.form('/api/entry', f); };
/* the run's data is for the team: read as the host (a stranger is refused, checked below) */
const citySnap = async () => (await host.go('/api/city/' + ID + '/snapshot')).body;

const host = await bySupabase('owner@hackday.test');
const desk = (a) => host.go('/api/desk', a);
const [bd] = await rest(e, 'events?id=eq.' + DAY + '&select=public_at,show_at,judge_at,judge_budget,judge_weight,demo_required,pickers');
const FORMAT = bd;
const dayRows = async () => JSON.stringify([await rest(e, 'events?id=eq.' + DAY + '&select=*'), await rest(e, 'cities?event=eq.' + DAY + '&select=*&order=id'), await rest(e, 'entries?event=eq.' + DAY + '&select=id')]);
const day0 = await dayRows();
let ev0 = null;

try {
  await clean();

  // A. the event and its place, from its Luma event (made once; later runs find them)
  if (!(await rest(e, 'events?id=eq.' + EVENT + '&select=id')).length) {
    const r = await desk({ action: 'event.create', name: 'Supabase Internal Builder Day', short: 'Internal', day: '2026-12-04' });
    check('a super admin makes the event', r.body?.ok && r.body.id === EVENT, JSON.stringify(r.body));
  }
  /* Builder Day's format, so the run plays by the day's rules (its prizes stay its own) */
  await rest(e, 'events?id=eq.' + EVENT, { method: 'PATCH', body: JSON.stringify(FORMAT) });
  if (!(await rest(e, 'cities?id=eq.' + ID + '&select=id')).length) {
    const r = await desk({ action: 'place.add', event: EVENT, name: 'Internal', zone: 'UTC', start: '2026-12-04T14:00:00Z', lumaEvent: LUMA, luma: 'https://luma.com/supabase-o4ll', buildMin: 90, voteAfter: 0 });
    check('a super admin adds the place from its Luma event', r.body?.ok && r.body.id === ID, JSON.stringify(r.body));
  }
  [ev0] = await rest(e, 'events?id=eq.' + EVENT + '&select=open,opens_at');
  const [row] = await rest(e, 'cities?id=eq.' + ID + '&select=*');
  check('its planned start is Friday 14:00 UTC', row && Date.parse(row.planned_start) === Date.parse('2026-12-04T14:00:00Z'), row?.planned_start);
  const scenes = await rest(e, 'scenes?city=eq.' + ID + '&select=id');
  check('it has the stage deck', scenes.length > 0, scenes.length);

  // B. the team wall: no page for anyone signed out, no sign-in for anyone outside the team
  const anon = jar();
  for (const p of ['/', '/city/' + ID, '/desk']) {
    const r = await anon.go(p);
    check('signed out, ' + p + ' shows the team sign-in', r.status === 200 && /Supabase team only/.test(r.text), r.status);
  }
  const out1 = await jar().go('/api/auth/supabase', { token: 'fake.outsider@gmail.com' });
  check('a Supabase account outside the team cannot sign in', out1.status === 403, out1.status + ' ' + JSON.stringify(out1.body));
  const out2 = await jar().go('/api/auth/code', { email: 'outsider@gmail.com' });
  check('nor get an email code', out2.status >= 400 && /Supabase team/.test(out2.body?.error || ''), out2.status + ' ' + JSON.stringify(out2.body));
  const viewer = await bySupabase(em('viewer'));
  const inside = await viewer.go('/');
  check('a team member gets past it', inside.status === 200 && !/Supabase team only/.test(inside.text), inside.status);

  // C. the pages: the preview until they open, then the day; only this run's place
  const shut = await desk({ action: 'gate.set', open: 'closed' });
  /* the gate is served from what is kept and re-read behind it: the first ask after the keep runs out wakes the re-read */
  await sleep(5500); await viewer.go('/city/' + ID); await sleep(1500);
  const before = await viewer.go('/city/' + ID);
  check('before the day pages open, its page sends people to the preview', shut.body?.ok && before.status === 307, before.status);
  const pre = await viewer.go('/');
  check('the preview names the run and its date', pre.status === 200 && /Internal Builder Day/.test(pre.text) && /4 December/.test(pre.text), pre.status);
  const open = await desk({ action: 'gate.set', open: 'open' });
  await sleep(5500); await viewer.go('/city/' + ID); await sleep(1500);   /* kept 5 seconds, then re-read behind the first ask */
  const page = await viewer.go('/city/' + ID);
  check('once the desk opens the day pages, its page opens for anyone', open.body?.ok && page.status === 200, page.status + ' ' + page.to);
  const london = await viewer.go('/city/london');
  check('Builder Day’s cities are not pages here', london.status === 404, london.status + ' ' + london.to);
  const day = await viewer.go('/api/day/snapshot');
  check('the day snapshot is this run’s one place', day.status === 200 && (day.body?.cities || []).map((c) => c.city?.id).join() === ID, JSON.stringify((day.body?.cities || []).map((c) => c.city?.id)));
  const home = await viewer.go('/');
  check('the day home draws', home.status === 200, home.status);

  // D. the door: a host lists and checks people in; one is listed only
  const names = ['ana', 'bo', 'chi', 'dev'];
  for (const n of names) { const r = await desk({ action: 'guest.add', city: ID, email: em(n), name: n[0].toUpperCase() + n.slice(1), checkIn: true }); if (!r.body?.ok) check('check in ' + n, false, JSON.stringify(r.body)); }
  const late = await desk({ action: 'guest.add', city: ID, email: em('late'), name: 'Late' });
  check('a host checks four builders in and lists a fifth', late.body?.ok, JSON.stringify(late.body));
  const js = Object.fromEntries(await Promise.all(names.concat('late').map(async (n) => [n, await bySupabase(em(n))])));
  const me = await js.ana.go('/api/me');
  check('a builder’s account knows their place and that the day is open for them', me.body?.pass?.city === ID && me.body?.open === true, JSON.stringify({ pass: me.body?.pass?.city, open: me.body?.open }));

  // E. before the clock: no submits
  const early = await submit(js.ana, 'https://supabase.com/blog', 'https://github.com/vercel/nextjs-subscription-payments');
  check('submitting before the host starts is refused', early.status >= 400, JSON.stringify(early.body));

  // F. the host starts building; the builders submit with two fields
  const go = await desk({ action: 'clock.start', city: ID });
  check('the host starts building', go.body?.ok, JSON.stringify(go.body));
  /* the repositories here are years old; the clock is moved to just before the one used, so the submit's own block on old
     repositories lets it through (the checks still read it as it is) */
  const SP = 'https://github.com/vercel/nextjs-subscription-payments';
  const spMade = Date.parse((await (await fetch('https://api.github.com/repos/vercel/nextjs-subscription-payments', { headers: e.GITHUB_TOKEN ? { authorization: 'Bearer ' + e.GITHUB_TOKEN } : {} })).json()).created_at);
  await setClock(spMade - min, Date.now() + 60 * min);
  const links = { ana: 'https://supabase.com/blog', bo: 'https://supabase.com/docs', chi: 'https://supabase.com/pricing', dev: 'https://supabase.com/database' };
  const sub = {};
  for (const n of names) { sub[n] = await submit(js[n], links[n], SP); }
  check('four builders submit with the link and the repo', names.every((n) => sub[n].status === 200 && sub[n].body?.entry), JSON.stringify(names.map((n) => sub[n].status + ' ' + (sub[n].body?.error || ''))));
  check('each name comes from the page', names.every((n) => sub[n].body?.entry?.name && !/^(Ana|Bo|Chi|Dev)$/.test(sub[n].body.entry.name)), JSON.stringify(names.map((n) => sub[n].body?.entry?.name)));
  const refused = await submit(js.late, 'https://supabase.com/storage', SP);
  check('someone listed but not checked in cannot submit', refused.status >= 400, JSON.stringify(refused.body));

  // G. the checks: the same repository four times, so every entry waits for a host
  let waits = [];
  for (let t0 = Date.now(); Date.now() - t0 < 120000; await sleep(2000)) {
    waits = await rest(e, 'entry_checks?select=entry,score,signals,entries!inner(city)&entries.city=eq.' + ID);
    if (waits.length === 4) break;
  }
  check('the checks read all four', waits.length === 4, waits.length);
  check('the shared repository flags them for a host', waits.every((k) => (k.signals || []).some((s) => s.id === 'same') && k.score >= 0.3), JSON.stringify(waits.map((k) => k.score)));

  // H. voting from the start, counts hidden until minute 60
  await setClock(Date.now() - 30 * min, Date.now() + 60 * min);
  const entries = await rest(e, 'entries?city=eq.' + ID + '&select=id,no,name,owner&order=no');
  const voters = await Promise.all(['v1', 'v2', 'v3', 'v4', 'v5'].map((n) => bySupabase(em(n))));
  const top = entries[0], second = entries[1];
  const vs = await Promise.all(voters.map((j, k) => j.go('/api/vote', { city: ID, entry: (k < 3 ? top : second).no, on: true })));
  check('signed-in people vote at minute 30', vs.every((r) => r.status === 200), JSON.stringify(vs.map((r) => r.status + ' ' + (r.body?.error || ''))));
  const own = await js.bo.go('/api/vote', { city: ID, entry: top.no, on: true });
  check('a builder votes for another entry', own.status === 200, JSON.stringify(own.body));
  const stranger = await jar().go('/api/city/' + ID + '/snapshot');
  check('the run’s data is closed to someone not signed in', stranger.status === 401, stranger.status);
  const hid = await citySnap();
  const shownVotes = (s) => (s?.entries || []).reduce((n, x) => n + (x.votes || 0), 0);
  check('at minute 30 the public counts are hidden', shownVotes(hid) === 0, JSON.stringify((hid?.entries || []).map((x) => x.votes)));
  await setClock(Date.now() - 61 * min, Date.now() + 29 * min);
  await sleep(2500);   /* the server keeps a snapshot for 2 seconds */
  const shown = await citySnap();
  check('from minute 60 the counts show', shownVotes(shown) === 6, JSON.stringify((shown?.entries || []).map((x) => [x.no, x.votes])));

  // I. the desk: everything to check, and a host clears them
  const dk = await host.go('/api/desk?city=' + ID + '&tab=entries');
  const list = dk.body?.entries || dk.body?.city?.entries || [];
  if (list.length) check('the desk lists the four entries to check', list.filter((x) => x.check && x.check.standing === 'check' || x.check?.standing === 'likely').length === 4, JSON.stringify(list.map((x) => x.check?.standing)));
  for (const x of entries) { const r = await desk({ action: 'entry.clear', city: ID, no: x.no, note: 'Seen in the room.' }); if (!r.body?.ok) check('clear #' + x.no, false, JSON.stringify(r.body)); }
  const after = await rest(e, 'entry_checks?select=review,entries!inner(city)&entries.city=eq.' + ID);
  check('a host clears all four', after.length === 4 && after.every((k) => k.review === 'cleared'), JSON.stringify(after.map((k) => k.review)));

  // J. the close: no more votes or submits; the ranking stands
  await setClock(Date.now() - 91 * min, Date.now() - min);
  const lateVote = await voters[3].go('/api/vote', { city: ID, entry: top.no, on: true });
  check('after the close a vote is refused', lateVote.status >= 400, JSON.stringify(lateVote.body));
  const lateSub = await submit(js.chi, 'https://supabase.com/realtime', SP);
  check('after the close a submit is refused', lateSub.status >= 400, JSON.stringify(lateSub.body));
  const fin = await citySnap();
  const rank = (fin?.entries || []).slice().sort((a, b) => b.votes - a.votes);
  check('the winner is the entry with the most votes', rank[0]?.no === top.no && rank[0]?.votes === 4, JSON.stringify(rank.map((x) => [x.no, x.votes])));

  // K. Builder Day untouched
  check('Builder Day’s event, cities and entries never moved', (await dayRows()) === day0);
} catch (x) { check('the run finished', false, x.stack || x); }
finally {
  if (ev0) await desk({ action: 'gate.set', open: ev0.open });   /* the gate as it was */
  if (args.includes('--keep')) console.log('kept: people @' + D + ', place ' + ID);
  else {
    await clean();
    await rest(e, 'cities?id=eq.' + ID, { method: 'PATCH', body: JSON.stringify({ build_start: null, build_end: null, vote_end: null }) });
  }
}
console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
