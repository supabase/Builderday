import { notFound } from 'next/navigation';
import { SheetsBench } from './bench';

/* /dev/sheets: every sheet drawn open, with the stub's knobs. Development only. */
export const metadata = { title: 'Sheets', robots: { index: false } };
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SheetsBench />;
}
