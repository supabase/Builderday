/* gate.ts (server): the gate from the event's row (lib/gate.ts has the sum). Read often (every gated page), so the row is
   kept for a few seconds; a press at the desk forgets it at once on this server. */
import { admin } from './supabase';
import { backendOn, superAdmins } from './env';
import { EVENT_ID, personByAuth, rolesOf } from './people';
import { CITY_IDS } from '@/lib/day-data';
import { defaultOpensAt, gateAt, type Gate, type Override } from '@/lib/gate';

const KEEP_MS = 5000;
let kept: { at: number; opensAt: number; override: Override } | null = null;

export function forgetGate() { kept = null; }
/* this server already holds an answer (so dayGate does not wait on the database) */
export const gateKnown = (): boolean => !!kept;

/* fresh: read the row now (the desk, so a press shows at once whichever server answers next) */
export async function dayGate(now = Date.now(), fresh = false): Promise<Gate> {
  if (!backendOn()) return gateAt(now, defaultOpensAt());
  /* a kept answer that has gone stale is used as it is and read again behind it: a read from far away costs more than half
     a second, and every gated page waits on this. The set opening time is worked out from the clock each time, so only a
     desk switch can take a few seconds to reach a server. */
  if (!fresh && kept && now - kept.at > KEEP_MS) { void readGate(now); return gateAt(now, kept.opensAt, kept.override); }
  if (fresh || !kept) await readGate(now);
  return gateAt(now, kept!.opensAt, kept!.override);
}

let reading: Promise<void> | null = null;
function readGate(now: number): Promise<void> {
  if (reading) return reading;
  reading = (async () => {
    try {
      const db = admin();
      const [{ data: ev }, { data: cities }] = await Promise.all([
        db.from('events').select('opens_at, open').eq('id', EVENT_ID).maybeSingle(),
        db.from('cities').select('planned_start').eq('event', EVENT_ID),
      ]);
      const starts = (cities || []).map((c) => Date.parse(c.planned_start as string)).filter((n) => !isNaN(n));
      kept = { at: Date.now(), opensAt: ev?.opens_at ? Date.parse(ev.opens_at as string) : defaultOpensAt(starts), override: ((ev?.open as Override) || 'auto') };
    } catch {
      /* the database does not answer: the last answer it gave, or the config's sum, kept for a while so every request
         does not wait on it again */
      kept = kept ? { ...kept, at: now } : { at: now, opensAt: defaultOpensAt(), override: 'auto' };
    }
  })().finally(() => { reading = null; });
  return reading;
}

/* where a person lands after a link or a code: their city's page once the day pages are open; before then the
   preview page (served at /), with the wheel on their city (rule 1: no link from us points at a page that is closed) */
export async function landing(city: string | null, now = Date.now()): Promise<string> {
  const g = await dayGate(now);
  const i = city ? CITY_IDS.indexOf(city) : -1;
  if (g.open) return city && i >= 0 ? '/city/' + city : '/';
  return i >= 0 ? '/?city=' + i : '/';
}

/* may this signed-in person see the day pages before they open? A host, a judge or a super admin may. */
/* kept a minute per person in this server, so a builder clicking around before the day does not wait on two reads a page */
const early = new Map<string, { at: number; yes: boolean }>();
export async function seesEarly(authId: string, email: string): Promise<boolean> {
  const k = early.get(authId); if (k && Date.now() - k.at < 60_000) return k.yes;
  const yes = await (async () => {
    /* a linked person only: the email alone could be anyone's Auth sign-up */
    const p = await personByAuth(authId);
    if (!p) return false;
    if (superAdmins().indexOf(email.toLowerCase()) >= 0) return true;
    return (await rolesOf(p.id)).length > 0;
  })();
  if (early.size > 5000) early.clear();
  early.set(authId, { at: Date.now(), yes });
  return yes;
}
