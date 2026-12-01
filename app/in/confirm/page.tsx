import { pageMeta } from '@/lib/meta';
import { InCard } from '@/components/forms/in-card';
import { EVENT } from '@/lib/day-data';
import { at } from '@/lib/routes';

export const metadata = pageMeta('Sign in · ' + EVENT.name, 'Confirm your email to sign in.');

/* /in/confirm?th=…: the link in the code email lands here and waits for a press, so a mail scanner that opens the
   link first uses nothing up */
type Q = Record<string, string | string[] | undefined>;
export default async function Confirm({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams, th = String(q.th || ''), next = String(q.next || '/');
  return (
    <InCard title={th ? 'Sign in to ' + EVENT.short : 'This link is incomplete'} text={th ? 'Press Sign in to finish signing in on this device.' : 'It is missing its code. Open the newest email we sent, or sign in again from the site.'}>
      {th ? <form method="post" action={at('/api/auth/confirm')}>
        <input type="hidden" name="th" value={th} />
        <input type="hidden" name="next" value={next.startsWith('/') ? next : '/'} />
        <button className="fm-b g w-full" type="submit">Sign in</button>
      </form> : <a className="fm-b w-full" href={at('/')}>Go to {EVENT.short}</a>}
    </InCard>
  );
}
