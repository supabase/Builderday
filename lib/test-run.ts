/* test-run.ts: the test run, a copy of Builder Day for hosts and admins to try every part of the day before it comes:
   sign in as a builder, a voter or a scout, start and move the clock, open the desk, the stage and the remote.
   It is its own deploy of this code (lib/day-data.ts RUN = 'test'), on the same database under its own event, with one
   test place for each city (test-london for London). Nothing in it reaches Builder Day's pages, and it sends no email
   but sign-in codes. Pure: shared by the browser and the server. */

export const TEST_EVENT = 'test-2026';
export const TEST_PREFIX = 'test-';
/* the test place of a city, and the city of a test place */
export const testId = (city: string) => TEST_PREFIX + city;
export const realId = (id: string) => (id.startsWith(TEST_PREFIX) ? id.slice(TEST_PREFIX.length) : id);
export const isTestId = (id: string | null | undefined) => !!id && id.startsWith(TEST_PREFIX);

/* the made-up people of the test run (a builder, a voter, a scout, and the sample builders and voters) have addresses on
   a domain that receives no mail */
export const PERSONA_DOMAIN = 'persona.test';
export const isPersona = (email: string | null | undefined) => String(email || '').toLowerCase().endsWith('@' + PERSONA_DOMAIN);

/* who a tester can be in the test run */
export type AsWho = 'me' | 'builder' | 'voter' | 'scout' | 'none';
export const AS_LABEL: Record<AsWho, string> = { me: 'You (host and admin)', builder: 'Builder', voter: 'Voter', scout: 'Scout', none: 'No account' };
/* the cookie the browser reads for the test run's bar (who you are acting as, and in which place); never a secret */
export const AS_COOKIE = 'hd_test_as';
export const readAs = (v: string | undefined | null): { as: AsWho; city: string } | null => {
  const [as, city] = String(v || '').split(':');
  return as && city && as in AS_LABEL ? { as: as as AsWho, city } : null;
};

/* the minutes the clock can be moved to from the console */
export const JUMPS: { m: number; say: string }[] = [
  { m: 0, say: 'Start' },
  { m: 30, say: '30 min' },
  { m: 45, say: '45 min' },
  { m: 59, say: '59 min' },
  { m: 60, say: '60: counts show, scouts in' },
  { m: 85, say: '85 min' },
  { m: 90, say: 'Close' },
];

/* a map keyed by city id, with each city's test place given the same value (in the test run's deploy only) */
export function withTestIds<T>(m: Record<string, T>): Record<string, T> {
  if (process.env.NEXT_PUBLIC_RUN !== 'test') return m;
  const out = { ...m };
  for (const k of Object.keys(m)) out[TEST_PREFIX + k] = m[k];
  return out;
}

/* the console tells the test run's other tabs in this browser what changed, so they show it at once instead of at their
   next read: 'data' (the clock, projects, votes, a reset: read the numbers again) or 'who' (signed in as someone else:
   reload). Pages listen for the window event REFRESH_EVENT, sent by the test bar (components/test-run/test-bar.tsx). */
export const TEST_CHANNEL = 'hd-test-run';
export const REFRESH_EVENT = 'hd:test-refresh';
export type TestNews = { kind: 'data' | 'who'; city: string };
export function tellTabs(n: TestNews) {
  try { const c = new BroadcastChannel(TEST_CHANNEL); c.postMessage(n); c.close(); } catch { /* an old browser: the pages read again on their own */ }
}
