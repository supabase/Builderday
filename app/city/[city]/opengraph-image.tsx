import { EVENT, cityById } from '@/lib/day-data';
import { CITY_CARD_SIZE, cityCard, cityStart } from '@/lib/card/city-card';

/* A city's share image (lib/card/city-card): the general card turned to face the city, with its name and start. */
export const size = CITY_CARD_SIZE;
export const contentType = 'image/png';
export const alt = EVENT.name + ' in one of its cities. Hosted by Supabase.';

export default async function Image({ params }: { params: Promise<{ city: string }> }) {
  const c = cityById((await params).city);
  if (!c) return new Response('Not found', { status: 404 });
  return cityCard(c.id, c.name, await cityStart(c.id));
}
