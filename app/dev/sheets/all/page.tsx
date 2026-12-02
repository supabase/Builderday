import { notFound } from 'next/navigation';
import { Gallery } from './gallery';

/* /dev/sheets/all: every sheet in every state, drawn by the real components with test data. Development only. */
export const metadata = { title: 'Every sheet', robots: { index: false } };
type Q = Record<string, string | string[] | undefined>;
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const q = await searchParams, kind = String(q.kind || 'project');
  return <Gallery kind={kind} look={q.look ? String(q.look) : undefined} />;
}
