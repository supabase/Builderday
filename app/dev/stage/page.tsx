import { notFound } from 'next/navigation';
import { serverNow } from '@/lib/stage/lab';
import { StageBench } from './bench';

/* /dev/stage: Broadcast and Keynote side by side on one driver, every scene and step, with the clock. ?show=broadcast
   (or keynote, tube) shows one wall at the page's width. Development only. */
export const metadata = { title: 'Stage looks', robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { show } = await searchParams;
  return <StageBench first={serverNow()} show={show} />;
}
