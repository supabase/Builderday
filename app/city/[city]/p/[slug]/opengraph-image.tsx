import { EVENT, cityById } from '@/lib/day-data';
import { projectOnDay } from '@/components/day/day';
import { backendOn } from '@/lib/server/env';
import { publicCity } from '@/lib/server/snapshot';
import { rankOrder } from '@/lib/event/snapshot';
import { CARD_SIZE, cardImage, fetchShot, type CardData } from '@/lib/card/card';
import type { CardLook } from '@/lib/card/look';
import look from '@/saved/card.config.json';

/* A project's share image: the share card (lib/card), in the look saved from /dev/cards. It carries the project's own
   screenshot when there is one, its name, maker and city, and, once the city's voting has closed, its place and votes
   (sites cache a card, so nothing live goes on it). */
export const size = CARD_SIZE;
export const contentType = 'image/png';
export const alt = 'The project’s screenshot, name and city at ' + EVENT.name;

export default async function Image({ params }: { params: Promise<{ city: string; slug: string }> }) {
  const { city, slug } = await params, c = cityById(city), s = decodeURIComponent(slug);
  const d: CardData = { name: EVENT.name, city, cityName: c ? c.name : '' };
  let picture = '';
  if (c && backendOn()) {
    /* live: the same entry and place the page's title gives (generateMetadata in page.tsx) */
    const snap = await publicCity(city), ranked = (snap?.entries || []).slice().sort(rankOrder), k = ranked.findIndex((e) => e.slug === s);
    if (snap && k >= 0) {
      const e = ranked[k], now = Date.now(), t = snap.city;
      d.name = e.name; d.pitch = e.pitch || ''; d.handle = e.by || undefined; picture = e.picture || '';
      /* the place only once the city's voting has closed: the final order, never a moment of it */
      if (t.voteEnd && now >= t.voteEnd && !snap.hidden) { d.place = k + 1; d.of = ranked.length; d.votes = e.votes; if (k < EVENT.finalists) d.status = 'In the final'; }
    }
  } else if (c) {
    const { W, row, listed } = projectOnDay(city, s, {}, Date.now());
    if (row) {
      d.name = row.p.name; d.pitch = row.p.pitch;
      if (listed && W.state === 'done') { d.place = row.rank; d.of = W.ranked.length; d.votes = row.v; if (row.rank <= EVENT.finalists) d.status = 'In the final'; }
    }
  }
  /* the screenshot is fetched first (five seconds, PNG or JPEG only); without it the card sets the pitch in its place */
  d.shot = picture ? await fetchShot(picture) : null;
  return cardImage(d, look as Partial<CardLook>);
}
