/* the head every page shares: the same text in og and twitter as in the title, the large card on X, and the general
   Builder Day card (app/preview/opengraph-image) for a page without its own. A page with its own image file (a
   project's share card) passes that image here, with a version in its address (images named here take the file's
   place): X keeps an image by its address, so a card redrawn once the screenshot is in needs a new one. */
import type { Metadata } from 'next';
import { EVENT } from '@/lib/day-data';
import { SITE_URL } from '@/lib/site';

export const GENERAL_CARD = { url: SITE_URL + '/preview/opengraph-image', width: 1200, height: 630, alt: EVENT.name + ', hosted by Supabase' };

export type Card = { url: string; width: number; height: number; alt: string; type?: string };
export function pageMeta(title: string, description: string, card: Card = GENERAL_CARD): Metadata {
  const images = [{ type: 'image/png', ...card }];
  return {
    title,
    description,
    openGraph: { type: 'website', siteName: EVENT.name, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}
