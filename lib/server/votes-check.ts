/* votes-check.ts: signs that an entry's public votes are stuffed, for the hosts only. A vote is flagged when it comes
   from a supabase.com account made that day, a throwaway email domain, a +tag copy of another voter's address (three or
   more), or one address that brought eight or more new voters in a minute. An entry with 10 votes or more gets the
   "votes" reason when 30% of them are flagged, or when 80% of 20 or more come from people who voted for nothing else
   in the city. Never a block: the desk shows the count without the flagged votes beside the real one. */
import { allRows } from './all-rows';
import { admin } from './supabase';

type Row = Record<string, unknown>;
export const VOTE_COLS = 'entry, person, ip, weight, created_at, people!inner(email, account_created_at), entries!inner(city)';
const THROWAWAY = ['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc'];
const DAY = 86400000;

/* flagged and total count votes; flaggedPts is what the flagged ones add to the tally (a scout's counts more) */
export type Stuffed = { flags: string[]; flagged: number; flaggedPts: number; total: number; single: number; signal: boolean };

export function stuffing(votes: Row[]): Map<string, Stuffed> {
  const out = new Map<string, Stuffed>();
  const get = (e: string) => { let s = out.get(e); if (!s) { s = { flags: [], flagged: 0, flaggedPts: 0, total: 0, single: 0, signal: false }; out.set(e, s); } return s; };
  const flag = (s: Stuffed, f: string) => { if (s.flags.indexOf(f) < 0) s.flags.push(f); };
  const byIpMin = new Map<string, Set<number>>(), byBase = new Map<string, number[]>(), perPerson = new Map<string, number>();
  votes.forEach((v, i) => {
    perPerson.set(v.person as string, (perPerson.get(v.person as string) || 0) + 1);
    const email = String((v.people as Row | null)?.email || ''), [local, dom] = email.split('@');
    if (v.ip) { const k = v.entry + '|' + v.ip + '|' + Math.floor(new Date(v.created_at as string).getTime() / 60000); const s = byIpMin.get(k) || new Set(); s.add(i); byIpMin.set(k, s); }
    if (local && local.indexOf('+') > 0) { const k = v.entry + '|' + local.split('+')[0] + '@' + dom; const l = byBase.get(k) || []; l.push(i); byBase.set(k, l); }
  });
  const bad = new Set<number>();
  votes.forEach((v, i) => {
    const s = get(v.entry as string), p = v.people as Row | null, email = String(p?.email || ''), dom = email.split('@')[1] || '';
    s.total++;
    if (perPerson.get(v.person as string) === 1) s.single++;
    const made = p?.account_created_at ? new Date(p.account_created_at as string).getTime() : NaN;
    if (Number.isFinite(made) && new Date(v.created_at as string).getTime() - made < DAY) { bad.add(i); flag(s, 'new-accounts'); }
    if (THROWAWAY.indexOf(dom) >= 0) { bad.add(i); flag(s, 'throwaway'); }
  });
  byIpMin.forEach((set, k) => { if (set.size >= 8) { set.forEach((i) => bad.add(i)); flag(get(k.split('|')[0]), 'one-address'); } });
  byBase.forEach((l, k) => { if (l.length >= 3) { l.forEach((i) => bad.add(i)); flag(get(k.split('|')[0]), 'plus-copies'); } });
  bad.forEach((i) => { const s = get(votes[i].entry as string); s.flagged++; s.flaggedPts += Number(votes[i].weight) || 1; });
  out.forEach((s) => {
    const many = s.total >= 10 && s.flagged / s.total >= 0.3, lone = s.total >= 20 && s.single / s.total >= 0.8;
    if (lone) flag(s, 'single-votes');
    s.signal = many || lone;
  });
  return out;
}

/* one place's votes, read for the stage's hold */
export async function placeStuffing(city: string): Promise<Map<string, Stuffed>> {
  const data = await allRows<Row>((a, b) => admin().from('votes').select(VOTE_COLS).eq('entries.city', city).eq('kind', 'public').order('id').range(a, b));
  return stuffing(data);
}
