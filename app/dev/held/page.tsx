import { notFound } from 'next/navigation';
import { Bench } from './bench';

/* /dev/held: looks for an entry held for a host, in the submit sheet and on the desk. Development only. */
export const metadata = { title: 'Held entry', robots: { index: false } };
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Bench />;
}
