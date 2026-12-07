/* POST /api/try: the test run's console (app/try). { do, city, ... }: be someone (as), move the clock (at, or null for the
   doors), check the test builder in or out (on), add sample projects (n), reset the place, or read it (state). Only for
   the tester the signed cookie names (lib/server/test-run.ts readMe), only on their own test places. */
import { body, no, offline, ok, str } from '@/lib/server/http';
import { RUN } from '@/lib/day-data';
import { be, builderProject, checkInBuilder, fill, placeState, readMe, reset, setClock } from '@/lib/server/test-run';
import { AS_LABEL, type AsWho } from '@/lib/test-run';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function POST(req: Request) {
  if (RUN !== 'test') return no('Not found', 404);
  const off = offline(); if (off) return off;
  const me = await readMe();
  if (!me) return no('Open the test run from the desk again.', 401);
  const b = await body(req); if (!b) return no('Try that again.');
  const city = str(b.city, 80), what = str(b.do, 20);
  try {
    if (what === 'be') {
      const as = str(b.as, 20) as AsWho;
      if (!(as in AS_LABEL)) return no('Pick who to be.');
      const r = await be(me, as, city);
      if (!r.ok) return no(r.error, 502);
    } else if (what === 'clock') {
      const at = b.at == null ? null : Math.max(0, Math.min(90, Math.round(Number(b.at))));
      if (at != null && !Number.isFinite(at)) return no('Pick a minute.');
      await setClock(me, city, at);
    } else if (what === 'checkin') await checkInBuilder(me, city, b.on === true);
    else if (what === 'fill') await fill(me, city, Math.max(1, Math.min(17, Math.round(Number(b.n) || 8))));
    else if (what === 'project') await builderProject(me, city, b.fault === true);
    else if (what === 'reset') await reset(me, city);
    else if (what !== 'state') return no('Unknown control.');
    return ok({ state: await placeState(me, city) });
  } catch (e) {
    return no(e instanceof Error ? e.message : 'That did not work. Try again.', 400);
  }
}
