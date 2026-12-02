import Link from 'next/link';
import { pageMeta } from '@/lib/meta';
import { InCard } from '@/components/forms/in-card';
import { EVENT } from '@/lib/day-data';
import { STAFF_ONLY } from '@/lib/signin';

export const metadata = pageMeta('Sign in · ' + EVENT.name, 'Sign in to ' + EVENT.name + ' with your Supabase account.');

/* /in?e=…: where an old link, or a sign-in that did not work, lands, with what to do instead */
const TEXT: Record<string, string> = {
  offline: 'Signing in is not open on this site yet.',
  supabase: EVENT.short + ' signs you in with your Supabase account now, so this link is no longer needed.',
  used: 'That link has been used or has run out.',
  failed: 'Signing in did not go through. Try again in a moment.',
  staff: STAFF_ONLY,
};
type Q = Record<string, string | string[] | undefined>;
export default async function In({ searchParams }: { searchParams: Promise<Q> }) {
  const e = String((await searchParams).e || '');
  const old = e === 'supabase';
  /* only known codes print: the page never shows words that came in on the address */
  const text = TEXT[e] ?? 'The sign-in did not finish, or its link has expired.';
  return (
    <InCard title={old ? 'Sign in with Supabase' : 'That did not sign you in'} text={text}>
      <p className="m-0 text-sm text-ink-2 text-pretty">Go to {EVENT.short} and press Sign in at the top of the page. Already signed in on supabase.com? Then you are signed in there too.</p>
      <Link className="fm-b w-full" href="/">Go to {EVENT.short}</Link>
    </InCard>
  );
}
