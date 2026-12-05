import { notFound, redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import '@/components/test-run/test-run.css';
import { CITIES, EVENT, RUN } from '@/lib/day-data';
import { placeState, placesOf, readMe } from '@/lib/server/test-run';
import { AS_COOKIE, readAs } from '@/lib/test-run';
import { Console } from '@/components/test-run/console';

/* /try: the test run's console (lib/test-run.ts). Who you are acting as, the clock, sample projects, reset, and the
   pages to open. Only in the test run's deploy; only for a tester who came in through /try/in. */
export const metadata = { title: 'Test run · ' + EVENT.short, robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

type Q = Record<string, string | string[] | undefined>;
export default async function TryPage({ searchParams }: { searchParams: Promise<Q> }) {
  if (RUN !== 'test') notFound();
  const me = await readMe();
  if (!me) redirect('/try/in');
  const places = placesOf(me);
  const q = await searchParams, asNow = readAs((await cookies()).get(AS_COOKIE)?.value);
  const want = typeof q.city === 'string' ? q.city : asNow?.city;
  const city = want && places.includes(want) ? want : places[0];
  const state = await placeState(me, city);
  return (
    <Console
      me={{ name: me.n || me.e, email: me.e }}
      places={places.map((id) => ({ id, name: CITIES.find((c) => c.id === id)?.name || id }))}
      city={city}
      as={asNow && asNow.city === city ? asNow.as : asNow ? asNow.as : 'me'}
      asCity={asNow?.city || city}
      state={state}
    />
  );
}
