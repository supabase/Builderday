/* POST /api/test/ticket: Builder Day's desk, for a host or admin: the address that opens the test run (lib/test-run.ts)
   signed in as them, on their own test places. The address carries a ticket good for five minutes. */
import { no, offline, ok } from '@/lib/server/http';
import { RUN } from '@/lib/day-data';
import { deskUser } from '@/lib/server/roles';
import { testableBy, ticketFor } from '@/lib/server/test-run';
import { siteUrl } from '@/lib/server/env';
import { BASE } from '@/lib/routes';

const TEST_RUN_DEPLOY = 'https://builderday-test.vercel.app/builderday/test';

export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  if (RUN) return no('Not here.', 404);
  const off = offline(); if (off) return off;
  const d = await deskUser();
  if ('error' in d) return no(d.error, d.status);
  const c = await testableBy(d.person);
  if (!c) return no('The test run is for hosts and admins.', 403);
  /* the test run's own address: one set for a dev server; under Builder Day's base path (production) the site's /test,
     which Builder Day hands on (next.config.ts); a deploy with no base (a branch preview) hands nothing on, so it goes
     straight to the test run's own deploy */
  const base = (process.env.TEST_RUN_URL || (BASE ? siteUrl(req) + '/test' : TEST_RUN_DEPLOY)).replace(/\/+$/, '');
  return ok({ url: base + '/try/in?t=' + encodeURIComponent(ticketFor(d.person, c)) });
}
