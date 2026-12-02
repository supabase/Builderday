import { notFound } from 'next/navigation';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CardsBench } from './bench';
import { clampCard, type CardLook } from '@/lib/card/look';

/* /dev/cards: the project share card's bench. Development only. */
export const metadata = { title: 'Share cards', robots: { index: false } };
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  let saved: Partial<CardLook> = {};
  try { saved = JSON.parse(readFileSync(join(process.cwd(), 'saved/card.config.json'), 'utf8')); } catch { /* the defaults */ }
  return <CardsBench saved={clampCard(saved)} />;
}
