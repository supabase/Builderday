// role-claim-test.mjs: a host, an admin and a judge added on the desk under one email (say a Gmail address) who sign in
// with a Supabase account on another email, then add the first email with "Registered with another email?". Their
// roles, and a place listed under that email, must follow the code to the account; the link in the role email must
// open the desk for them after that. Also: the claim refuses an email that is in use, and a person who signs in under
// the listed email itself keeps working as before.
// Signs in with the stand-in Supabase account (the site runs with HACKDAY_FAKE_SUPABASE=1). Local stack only.
//   SITE=http://localhost:4337 node supabase/scripts/role-claim-test.mjs
import { env, rest } from './env.mjs';

const e = env(), SITE = process.env.SITE || 'http://localhost:4320', EV = 'builder-day-2026';
const RUNID = Date.now().toString(36);
let bad = 0, n = 0;
const check = (what, okay, extra = '') => { n++; if (!okay) bad++; console.log((okay ? 'ok   ' : 'FAIL ') + what + (okay || !extra ? '' : '  ' + extra)); };

function jar() {
  const c = new Map();
  return {
    async go(path, init = {}) {
      const r = await fetch(SITE + path, { ...init, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(init.headers || {}), Cookie: Array.from(c, ([k, v]) => k + '=' + v).join('; ') } });
      (r.headers.getSetCookie?.() || []).forEach((s) => { const [kv] = s.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0|expires=Thu, 01 Jan 1970/i.test(s) || v === '') c.delete(k); else c.set(k, v); });
      const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not json */ }
      return { status: r.status, body: j, text: t, location: r.headers.get('location') };
    },
  };
}
async function signIn(email) {
  const j = jar(), r = await j.go('/api/auth/supabase', { method: 'POST', body: JSON.stringify({ token: 'fake.' + email }) });
  if (r.status !== 200) throw new Error('Supabase sign-in for ' + email + ': ' + JSON.stringify(r.body));
  return j;
}
/* the last email of a template to an address, from the outbox (the codes are stored there for the dev mail) */
async function lastMail(to, template) {
  const rows = await rest(e, 'outbox?to_email=eq.' + encodeURIComponent(to) + '&template=eq.' + template + '&order=created_at.desc&limit=1&select=data');
  return rows[0]?.data || null;
}
/* the claim allows 6 codes an hour from one address, and every request here comes from this machine: clear this
   script's own claims (all on *.test addresses) before each one */
const clearClaims = () => rest(e, 'claims?list_email=like.*.test', { method: 'DELETE' });
async function claim(j, email) {
  await clearClaims();
  const s = await j.go('/api/auth/claim', { method: 'POST', body: JSON.stringify({ email }) });
  if (s.status !== 200) return { step: 'send', ...s };
  const m = await lastMail(email, 'claim');
  if (!m?.code) return { step: 'mail', status: 0, body: { error: 'no claim email went to ' + email } };
  const v = await j.go('/api/auth/claim/verify', { method: 'POST', body: JSON.stringify({ email, code: m.code }) });
  return { step: 'verify', ...v };
}
const deskState = (j, q = '') => j.go('/api/desk/state' + q);

const sup = await signIn('dion@hackday.test');
const people = [
  { kind: 'host', list: `host.${RUNID}@gmail.test`, work: `host.${RUNID}@work.test`, city: 'london' },
  { kind: 'admin', list: `admin.${RUNID}@gmail.test`, work: `admin.${RUNID}@work.test`, city: null },
  { kind: 'judge', list: `judge.${RUNID}@gmail.test`, work: `judge.${RUNID}@work.test`, city: 'london' },
];

for (const p of people) {
  console.log('\n— ' + p.kind + ' added as ' + p.list + ', signs in as ' + p.work);
  const add = await sup.go('/api/desk', { method: 'POST', body: JSON.stringify({ action: 'role.add', event: EV, email: p.list, role: p.kind, roleCity: p.city, name: p.kind + ' ' + RUNID }) });
  check('super admin adds the ' + p.kind, add.status === 200, JSON.stringify(add.body));
  const mail = await lastMail(p.list, 'role');
  check('role email goes to the listed email', !!mail?.link, JSON.stringify(mail));
  const link = mail?.link ? new URL(mail.link) : null;

  const w = await signIn(p.work);
  const before = await deskState(w, link ? link.search : '');
  check('before the claim, the desk refuses the work account (as expected)', before.status === 403, before.status + ' ' + JSON.stringify(before.body));

  const c = await claim(w, p.list);
  check('the claim of ' + p.list + ' goes through', c.status === 200, c.step + ' ' + c.status + ' ' + JSON.stringify(c.body));

  /* the link in the role email: /desk?event=…&city=… opens the desk page; its data comes from /api/desk/state */
  const page = link ? await w.go(link.pathname.replace(/^\/builderday/, '') + link.search) : { status: 0 };
  check('the role email link answers (desk page)', page.status === 200, 'status ' + page.status + (page.location ? ' -> ' + page.location : ''));
  const after = await deskState(w, link ? link.search : '');
  check('after the claim, the desk opens for the work account', after.status === 200, after.status + ' ' + JSON.stringify(after.body)?.slice(0, 200));
  if (after.status === 200) {
    const roles = after.body.me?.roles || [];
    const has = roles.some((r) => r.role === p.kind && r.event === EV && (r.city || null) === p.city);
    check('the desk shows the ' + p.kind + ' role' + (p.city ? ' for ' + p.city : ''), has, JSON.stringify(roles));
    if (p.city) check('the link lands on ' + p.city, after.body.city === p.city, 'city ' + after.body.city);
  }
  const me = await w.go('/api/me');
  check('/api/me lists the role on the work account', (me.body?.roles || []).some((r) => r.role === p.kind), JSON.stringify(me.body?.roles));

  /* the listed email signing in by itself afterwards gets nothing twice: the role is on one account only */
  const g = await signIn(p.list);
  const gs = await deskState(g);
  check('the listed email signing in alone has no role left (it moved)', gs.status === 403, 'status ' + gs.status);
}

console.log('\n— a judge with a place under the same Gmail address: both move');
{
  const list = `both.${RUNID}@gmail.test`, work = `both.${RUNID}@work.test`;
  const ga = await sup.go('/api/desk', { method: 'POST', body: JSON.stringify({ action: 'guest.add', city: 'london', email: list, name: 'Both ' + RUNID }) });
  check('host adds a place for ' + list, ga.status === 200, JSON.stringify(ga.body));
  const ra = await sup.go('/api/desk', { method: 'POST', body: JSON.stringify({ action: 'role.add', event: EV, email: list, role: 'judge', roleCity: 'london' }) });
  check('and a judge role', ra.status === 200, JSON.stringify(ra.body));
  const w = await signIn(work);
  const c = await claim(w, list);
  check('claim goes through', c.status === 200, c.step + ' ' + c.status + ' ' + JSON.stringify(c.body));
  const me = await w.go('/api/me');
  check('the place moved', me.body?.pass?.city === 'london', JSON.stringify(me.body?.pass));
  check('the judge role moved', (me.body?.roles || []).some((r) => r.role === 'judge' && r.city === 'london'), JSON.stringify(me.body?.roles));
}

console.log('\n— the listed email already used by its own account (votes): the claim refuses and nothing moves');
{
  const list = `used.${RUNID}@gmail.test`, work = `used.${RUNID}@work.test`;
  await sup.go('/api/desk', { method: 'POST', body: JSON.stringify({ action: 'role.add', event: EV, email: list, role: 'judge', roleCity: 'london' }) });
  await signIn(list);   // links an Auth user to the listed person
  const [lp] = await rest(e, 'people?email=eq.' + encodeURIComponent(list) + '&select=id');
  const [en] = await rest(e, 'entries?city=eq.london&select=id&limit=1');
  if (en) await rest(e, 'votes', { method: 'POST', body: JSON.stringify({ person: lp.id, entry: en.id, n: 1, kind: 'judge' }) }).catch((x) => console.log('     (could not seed a vote: ' + x.message.slice(0, 120) + ')'));
  const w = await signIn(work);
  const c = await claim(w, list);
  const voted = en ? (await rest(e, 'votes?person=eq.' + lp.id + '&select=id')).length > 0 : false;
  if (voted) {
    check('claim refused while the listed account has votes', c.status === 409, c.status + ' ' + JSON.stringify(c.body));
    const rl = await rest(e, 'roles?person=eq.' + lp.id + '&select=id');
    check('the role stayed on the listed account', rl.length === 1, JSON.stringify(rl));
  } else console.log('skip (no entry in london to vote for)');
}

console.log('\n— an email with nothing on it: same answer to "send a code", and no code works');
{
  const w = await signIn(`nobody.${RUNID}@work.test`);
  await clearClaims();
  const s = await w.go('/api/auth/claim', { method: 'POST', body: JSON.stringify({ email: `nobody.${RUNID}@gmail.test` }) });
  check('send answers the same (200)', s.status === 200, s.status + ' ' + JSON.stringify(s.body));
  const m = await lastMail(`nobody.${RUNID}@gmail.test`, 'claim');
  check('no email went out', !m, JSON.stringify(m));
  const v = await w.go('/api/auth/claim/verify', { method: 'POST', body: JSON.stringify({ email: `nobody.${RUNID}@gmail.test`, code: '123456' }) });
  check('a guessed code fails', v.status === 400, v.status + ' ' + JSON.stringify(v.body));
}

console.log('\n' + (bad ? bad + ' of ' + n + ' failed.' : 'All ' + n + ' passed.'));
process.exit(bad ? 1 : 0);
