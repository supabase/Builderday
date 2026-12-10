/* claim.ts: "Registered with a different email?". A signed-in person types another address of theirs (the one they
   registered with on Luma, or the one a desk added them under as host, admin or scout); that address gets a six-digit
   code; typing it moves what is under it to the signed-in account: the place on a list, and every desk role of the
   person with that address. The place keeps the address it was listed under (so Luma's sync never makes it again for
   the old address), and its check-in stays.
   Rule 7: the answer to "send a code" is the same whether or not the address is on a list, so the sheet cannot be
   used to test addresses. The codes are ours (an HMAC, nothing secret stored), not Supabase Auth's: proving an inbox
   here must not sign anyone in as that address. */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { admin } from './supabase';
import { need } from './env';
import { EVENT_ID, norm, passByListEmail, passOf, placeElsewhere, rolesOf, type Person, type Role } from './people';
import { send } from './mail';
import { nameOfCity } from './room';
import { RESEND_S } from '@/lib/forms';

const LIVE_MIN = 15, TRIES = 5, HOUR = 3600_000;
/* ip: a whole room shares the venue's one address, so it allows a room (owner, 2026-12-10: Peshawar's room hit 6 an
   hour); the inbox and the account keep their tight limits */
const LIMIT = { ip: 1000, email: 10, person: 20 };
const hash = (id: string, code: string) => createHmac('sha256', need('HACKDAY_KEY_SECRET')).update('claim:' + id + ':' + code).digest('base64url');

/* the person under an address and their desk roles (none if nobody has that address) */
async function listedPerson(email: string): Promise<{ id: string; roles: Role[] } | null> {
  const { data } = await admin().from('people').select('id').eq('email', email).maybeSingle();
  return data ? { id: data.id as string, roles: await rolesOf(data.id as string) } : null;
}
/* "host for London", "scout for every place", "admin": the roles in the code email's words */
async function roleWords(roles: Role[]): Promise<string> {
  const w = await Promise.all(roles.map(async (r) => r.role === 'super' ? 'super admin' : r.role === 'admin' ? 'admin' : r.role + ' for ' + (r.city ? await nameOfCity(r.city) : 'every place')));
  return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0] || '';
}

export type ClaimSent = { ok: true; wait: number } | { ok: false; error: string; status: number; wait?: number };
export async function claimStart(p: Person, email: string, ip: string | null): Promise<ClaimSent> {
  const db = admin(), e = norm(email), since = new Date(Date.now() - HOUR).toISOString();
  if (e === norm(p.email)) return { ok: false, status: 400, error: 'That is the email you are signed in with. Type the one you registered with on Luma.' };
  const [mine, there, listed] = await Promise.all([passOf(p.id), passByListEmail(e), listedPerson(e)]);
  const roles = listed && listed.id !== p.id ? listed.roles : [];
  if (mine && there && mine.id === there.id && !roles.length) return { ok: false, status: 400, error: 'That place is already yours.' };

  const count = async (col: string, v: string) => (await db.from('claims').select('id', { count: 'exact', head: true }).eq(col, v).gte('created_at', since)).count || 0;
  const [byIp, byEmail, byPerson, { data: last }] = await Promise.all([ip ? count('ip', ip) : 0, count('list_email', e), count('person', p.id),
    db.from('claims').select('created_at').eq('person', p.id).eq('list_email', e).order('created_at', { ascending: false }).limit(1)]);
  if (byIp >= LIMIT.ip || byEmail >= LIMIT.email || byPerson >= LIMIT.person) return { ok: false, status: 429, error: 'That is a lot of codes in an hour. Try again later, or ask your host to add you.' };
  if (last && last.length) {
    const wait = Math.ceil((Date.parse(last[0].created_at) + RESEND_S * 1000 - Date.now()) / 1000);
    if (wait > 0) return { ok: false, status: 429, wait, error: 'We just sent a code. Send a new one in ' + wait + ' s.' };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const { data: row, error } = await db.from('claims').insert({ person: p.id, list_email: e, pass: there?.id || null, code_hash: 'x', ip }).select('id').single();
  if (error || !row) return { ok: false, status: 500, error: 'The code was not made. Try again in a moment.' };
  /* only an address with something to move gets a code; the others keep the placeholder hash, which no code matches */
  const place = there && there.id !== mine?.id ? there : null;
  if (place || roles.length) {
    await db.from('claims').update({ code_hash: hash(row.id, code) }).eq('id', row.id);
    await send(e, 'claim', { code, city: place ? await nameOfCity(place.city) : undefined, roles: roles.length ? await roleWords(roles) : undefined, account: p.email }, place?.city || roles.find((r) => r.city)?.city || null);
  }
  await db.from('log').insert({ who: p.id, what: 'claim code asked', data: { listed: !!there, roles: roles.length } });
  return { ok: true, wait: RESEND_S };
}

export type Claimed = { ok: true; city: string | null; cityName: string | null; replaced: string | null; roles: string | null } | { ok: false; error: string; status: number; field?: 'code' | 'email' };
export async function claimVerify(p: Person, email: string, code: string): Promise<Claimed> {
  const db = admin(), e = norm(email);
  if (!/^\d{6}$/.test(String(code || ''))) return { ok: false, status: 400, field: 'code', error: 'Enter all six digits from the email.' };
  const since = new Date(Date.now() - LIVE_MIN * 60000).toISOString();
  const { data: rows } = await db.from('claims').select('id, pass, code_hash, tries, created_at').eq('person', p.id).eq('list_email', e).is('used_at', null).gte('created_at', since).order('created_at', { ascending: false }).limit(1);
  const c = rows?.[0];
  if (!c) return { ok: false, status: 410, field: 'code', error: 'That code has run out. Send a new one.' };
  if (c.tries >= TRIES) return { ok: false, status: 429, field: 'code', error: 'Five wrong codes. Send a new one.' };
  /* the try is counted before the code is read, and only if nobody else counted one since this read: guesses sent at the
     same moment cannot all be tried against the same count */
  const counted = await db.from('claims').update({ tries: c.tries + 1 }).eq('id', c.id).eq('tries', c.tries).select('id');
  if (!counted.data?.length) return { ok: false, status: 429, field: 'code', error: 'One try at a time. Try again.' };
  const want = Buffer.from(hash(c.id, String(code))), got = Buffer.from(c.code_hash);
  const right = c.code_hash !== 'x' && want.length === got.length && timingSafeEqual(want, got);
  if (!right) {
    return { ok: false, status: 400, field: 'code', error: c.tries + 1 >= TRIES ? 'That code does not match, and that was the fifth try. Send a new one.' : 'That code does not match. Check the email and try again.' };
  }

  const [found, held, listed] = await Promise.all([passByListEmail(e), passOf(p.id), listedPerson(e)]);
  if (c.pass && (!found || found.id !== c.pass)) return { ok: false, status: 409, error: 'That place is no longer on the list. Ask your host.' };
  const place = c.pass && found && found.person !== p.id ? found : null;
  const roles = listed && listed.id !== p.id ? listed.roles : [];
  if (!place && !roles.length) return { ok: false, status: 409, error: 'There is nothing under that email any more. Ask your host.' };
  /* in use: the account under that email has an entry, has voted or has scored; then nothing moves */
  const users = Array.from(new Set([place?.person, roles.length ? listed!.id : null].filter(Boolean))) as string[];
  for (const u of users) {
    const [{ count: entries }, { count: votes }, { count: scores }] = await Promise.all([
      db.from('entries').select('id', { count: 'exact', head: true }).eq('owner', u),
      db.from('votes').select('id', { count: 'exact', head: true }).eq('person', u),
      db.from('scores').select('entry', { count: 'exact', head: true }).eq('scout', u),
    ]);
    if ((entries || 0) > 0 || (votes || 0) > 0 || (scores || 0) > 0) return { ok: false, status: 409, error: 'That email is already in use on its own account. Ask your host.' };
  }

  let replaced: string | null = null;
  if (place) {
    if (held && held.id !== place.id) {
      replaced = await nameOfCity(held.city);
      await db.from('passes').delete().eq('id', held.id);
    }
    const { error } = await db.from('passes').update({ person: p.id, claimed_at: new Date().toISOString() }).eq('id', place.id).eq('event', EVENT_ID);
    if (error) return { ok: false, status: 500, error: 'The place did not move. Try again in a moment.' };
  }
  let words: string | null = null;
  if (roles.length) {
    words = await roleWords(roles);
    /* a role this account already has goes; the rest move (one role per person, kind and place) */
    const have = new Set((await rolesOf(p.id)).map((r) => r.role + ':' + (r.event || '') + ':' + (r.city || '*')));
    const dup = roles.filter((r) => have.has(r.role + ':' + (r.event || '') + ':' + (r.city || '*'))).map((r) => r.id);
    const move = roles.filter((r) => dup.indexOf(r.id) < 0).map((r) => r.id);
    if (dup.length) await db.from('roles').delete().in('id', dup);
    if (move.length) {
      const { error } = await db.from('roles').update({ person: p.id }).in('id', move);
      if (error) return { ok: false, status: 500, error: 'The roles did not move. Try again in a moment.' };
    }
  }
  await db.from('claims').update({ used_at: new Date().toISOString() }).eq('id', c.id);
  await db.from('log').insert({ who: p.id, what: 'claimed what was under another email', city: place?.city || null, target: place?.person || listed?.id || null, data: { replaced, roles: roles.map((r) => r.role + (r.city ? ':' + r.city : '')) } });
  return { ok: true, city: place?.city || null, cityName: place ? await nameOfCity(place.city) : null, replaced, roles: words };
}

/* The other way: signed in with the address a place is listed under, while another account of theirs holds it (it was
   claimed there). Signing in with that address proves the inbox, as the code did, so no code is sent. Refused when that
   account has an entry in the event: the place stays with the project. The check-in moves with the place. */
export async function takeBack(p: Person): Promise<Claimed> {
  const db = admin();
  const [there, held] = await Promise.all([placeElsewhere(p), passOf(p.id)]);
  if (held) return { ok: false, status: 409, error: 'This account has a place already.' };
  if (!there) return { ok: false, status: 409, error: 'There is no place under your email on another account.' };
  if (there.built) return { ok: false, status: 409, error: 'Your project is on the other account, so the place stays there. Sign in with that account.' };
  const { data, error } = await db.from('passes').update({ person: p.id, claimed_at: null }).eq('id', there.pass.id).eq('person', there.pass.person).select('id');
  if (error || !data?.length) return { ok: false, status: 500, error: 'The place did not move. Try again in a moment.' };
  await db.from('log').insert({ who: p.id, what: 'moved their place back to the address it is listed under', city: there.pass.city, target: there.pass.person });
  return { ok: true, city: there.pass.city, cityName: await nameOfCity(there.pass.city), replaced: null, roles: null };
}
