import { EVENT, cityById } from '@/lib/day-data';
import { projectOnDay } from '@/components/day/day';
import { backendOn } from '@/lib/server/env';
import { publicCity } from '@/lib/server/snapshot';
import { CARD_SIZE, cardImage, fetchShot, type CardData } from '@/lib/card/card';
import type { CardLook } from '@/lib/card/look';
import look from '@/saved/card.config.json';

/* A project's share image: the share card (lib/card), in the look saved from /dev/cards. It carries the project's own
   screenshot when there is one, its name, maker and city. Never a place or votes: sites keep a card for days. */
export const size = CARD_SIZE;
export const contentType = 'image/png';
export const alt = 'The project’s screenshot, name and city at ' + EVENT.name;

export default async function Image({ params }: { params: Promise<{ city: string; slug: string }> }) {
  const { city, slug } = await params, c = cityById(city), s = decodeURIComponent(slug);
  const d: CardData = { name: EVENT.name, city, cityName: c ? c.name : '' };
  let picture = '', found = false;
  if (c && backendOn()) {
    /* live: the same entry and place the page's title gives (generateMetadata in page.tsx) */
    const snap = await publicCity(city), e = (snap?.entries || []).find((x) => x.slug === s);
    if (e) { found = true; d.name = e.name; d.pitch = e.pitch || ''; d.handle = e.by || undefined; picture = e.picture || ''; }
  } else if (c) {
    const { row } = projectOnDay(city, s, {}, Date.now());
    if (row) { found = true; d.name = row.p.name; d.pitch = row.p.pitch; }
  }
  /* the screenshot first (lib/card fetchShot); without it the card sets the pitch in its place */
  d.shot = picture ? await fetchShot(picture) : null;
  /* a picture that could not be read is not kept either: the next fetch tries again */
  return cardImage(d, look as Partial<CardLook>, found && (!picture || !!d.shot));
}
