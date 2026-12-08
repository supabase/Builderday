import { notFound } from 'next/navigation';
import '@/components/forms/forms.css';
import { FAKE_SUPABASE, STAND_IN } from '@/lib/signin';
import { DevSignIn } from '@/components/forms/dev-sign-in';

/* /dev/sign-in: a stand-in for supabase.com's sign-in, on a dev server and a preview (lib/signin.ts): the stand-in
   project's Auth (STAND_IN, set only where next.config.ts allows it), or the typed stand-in on a dev server. Anywhere
   else, production and the runs included, it is not found. */
export const metadata = { title: 'Stand-in sign-in', robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const typed = FAKE_SUPABASE && process.env.HACKDAY_FAKE_SUPABASE === '1';
  if (!STAND_IN && !typed) notFound();
  const q = await searchParams, one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';
  return <DevSignIn returnTo={one(q.returnTo)} kind={one(q.kind) === 'up' ? 'up' : 'in'} standIn={!!STAND_IN} />;
}
