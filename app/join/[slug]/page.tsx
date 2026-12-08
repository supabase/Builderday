import { notFound } from 'next/navigation';
import { isValidSessionSlug } from '@/lib/tour/session';
import { JoinBoard } from '@/components/tour/join';

/* /join/<session>: the Realtime slide's QR opens this on a phone in the room. The phone joins the slide's own channel
   and its finger moves a named cursor on both boards on the wall. Open to anyone, like the slide's QR. */

export const metadata = { title: 'Join the board · Builder Day', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isValidSessionSlug(slug)) notFound();
  return <JoinBoard slug={slug} />;
}
