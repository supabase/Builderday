// pushes after the submit remove the entry: two entries on vercel/nextjs-subscription-payments, whose real pushes on
// 2023-07-11 were at 14:00, 14:14 and 14:32 UTC. A pressed at 14:05 (two pushes after) is removed; B pressed at 14:40 is not.
//   node supabase/scripts/after-submit-test.mjs [--site http://localhost:4338]
// The site must run on the local stack with real GitHub (a GITHUB_TOKEN, no HACKDAY_FAKE_GITHUB). It moves two cities'
// clocks to that day and puts them back, and deletes the people it makes under @after.test.
import { env, rest } from './env.mjs';
const e = env(), args = process.argv.slice(2), SITE = args.includes('--site') ? args[args.indexOf('--site') + 1] : 'http://localhost:4338', D = 'after.test';
let bad = 0; const check = (t, ok, x = '') => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + t + (!ok && x ? '  · ' + String(x).slice(0, 500) : '')); };
const REPO = 'https://github.com/vercel/nextjs-subscription-payments';
const USE = ['seoul', 'singapore'];
const was = await rest(e, 'cities?id=in.(' + USE.join(',') + ')&select=id,event,build_start,build_end,vote_end');
const ev = was[0].event;
const setCity = (id, s, f) => rest(e, 'cities?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ build_start: s, build_end: f, vote_end: f }) });
const clean = () => rest(e, 'people?email=like.*%40' + D, { method: 'DELETE' });
async function entry(n, city, pressed) {
  const [p] = await rest(e, 'people', { method: 'POST', body: JSON.stringify({ email: n + '@' + D, name: 'After ' + n }) });
  const [x] = await rest(e, 'entries', { method: 'POST', body: JSON.stringify({ city, owner: p.id, event: ev, slug: 'after-' + n, name: 'After ' + n, repo: REPO, url: 'https://example.com/' + n, created_at: pressed }) });
  return x;
}
try {
  await clean();
  await setCity('seoul', '2023-07-11T13:30:00Z', '2023-07-11T15:00:00Z');
  await setCity('singapore', '2023-07-11T13:30:00Z', '2023-07-11T15:00:00Z');
  const a = await entry('a', 'seoul', '2023-07-11T14:05:00Z');
  const b = await entry('b', 'singapore', '2023-07-11T14:40:00Z');
  const k = async (id) => (await rest(e, 'entry_checks?entry=eq.' + id + '&select=*'))[0];
  for (let i = 0; i < 6 && !((await k(a.id))?.swept_at && (await k(b.id))?.swept_at); i++) console.log('     round:', JSON.stringify(await (await fetch(SITE + '/api/checks')).json()));
  const [ka, kb] = [await k(a.id), await k(b.id)];
  const [ea] = await rest(e, 'entries?id=eq.' + a.id + '&select=hidden_at'), [eb] = await rest(e, 'entries?id=eq.' + b.id + '&select=hidden_at');
  const ids = (x) => (x?.signals || []).map((s) => s.id);
  console.log('     A:', JSON.stringify((ka?.signals || []).map((s) => s.id + ' · ' + s.say)), ka?.review, ka?.review_note);
  console.log('     B:', JSON.stringify((kb?.signals || []).map((s) => s.id + ' · ' + s.say)), kb?.review);
  check('A, pushed to after its submit: after-submit', ids(ka).includes('after-submit'), JSON.stringify(ka?.signals));
  check('A is removed, with the line the builder reads', ka?.review === 'removed' && /after the submit/.test(ka?.review_note || ''), ka?.review);
  check('A is off the list', !!ea.hidden_at);
  check('B, no pushes after its submit: no after-submit', !ids(kb).includes('after-submit'), JSON.stringify(kb?.signals));
  check('B is not removed and stays on the list', kb?.review !== 'removed' && !eb.hidden_at, kb?.review);
  /* a super admin brings A back: the same pushes do not remove it again */
  await rest(e, 'entry_checks?entry=eq.' + a.id, { method: 'PATCH', body: JSON.stringify({ review: null, review_note: null, review_at: null, swept_at: null, checked_at: null, gh_etag: null }) });
  await rest(e, 'entries?id=eq.' + a.id, { method: 'PATCH', body: JSON.stringify({ hidden_at: null }) });
  for (let i = 0; i < 6 && !(await k(a.id))?.swept_at; i++) await fetch(SITE + '/api/checks');
  const ka2 = await k(a.id), [ea2] = await rest(e, 'entries?id=eq.' + a.id + '&select=hidden_at');
  check('brought back, the same pushes do not remove it again', ka2?.review !== 'removed' && !ea2.hidden_at, ka2?.review);
} finally {
  await clean();
  for (const c of was) await rest(e, 'cities?id=eq.' + c.id, { method: 'PATCH', body: JSON.stringify({ build_start: c.build_start, build_end: c.build_end, vote_end: c.vote_end }) });
}
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
