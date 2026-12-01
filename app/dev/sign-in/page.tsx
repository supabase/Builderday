import { notFound } from 'next/navigation';
import '@/components/forms/forms.css';
import { FAKE_SUPABASE } from '@/lib/signin';
import { DevSignIn } from '@/components/forms/dev-sign-in';

/* /dev/sign-in: a stand-in for supabase.com's sign-in, only on a dev server with the stand-in account on
   (NEXT_PUBLIC_FAKE_SUPABASE=1). It plays the round trip the real one makes: sign in, then back to returnTo the way the
   dashboard's /dashboard/builderday page sends people. Anywhere else it is not found. */
export const metadata = { title: 'Stand-in sign-in', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!FAKE_SUPABASE || process.env.HACKDAY_FAKE_SUPABASE !== '1') notFound();
  const q = await searchParams, one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';
  return <DevSignIn returnTo={one(q.returnTo)} kind={one(q.kind) === 'up' ? 'up' : 'in'} />;
}
