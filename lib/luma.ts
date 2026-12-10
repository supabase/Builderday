import { BASE } from './routes';
import { withTestIds } from '@/lib/test-run';
/* luma.ts: where to register. Each city has its own Luma event; the address is the event's public page. */
const EVENT_PAGE: Record<string, string> = withTestIds({
  'seoul': 'supabase-builder-day-seoul',
  'singapore': 'supabase-builder-day-singapore',
  'peshawar': 'supabase-builder-day-peshawar',
  'nouakchott': 'supabase-builder-day-nouakchott',
  'london': 'supabase-builder-day-london',
  'rosario': 'supabase-builder-day-rosario',
  'santiago': 'supabase-builder-day-santiago',
  'manta': 'supabase-builder-day-manta',
  'new-york': 'supabase-builder-day-new-york-city',
  'toronto': 'supabase-builder-day-toronto',
  'san-salvador': 'supabase-builder-day-san-salvador',
  'austin': 'supabase-builder-day-austin',
  'mexico-city': 'supabase-builder-day-mexico-city',
  'san-francisco': 'supabase-builder-day-san-francisco',
});
const LUMA = 'https://luma.com/';
/* true: the pages show Register links to the Luma events */
export const LUMA_LIVE = true;
/* a city's Luma event; with no city (or one without an event), the list of cities on the home page to pick from */
export const lumaHref = (city?: string) => (LUMA_LIVE && city && EVENT_PAGE[city] ? LUMA + EVENT_PAGE[city] : (BASE || '/') + '#cities');
/* ---------------- the guest list ----------------
   A city's guests, as the sync reads them from its Luma event (lib/server/luma.ts), and the list the desk imports. */
/* checkedInAt: when Luma's door checked them in (their first ticket scanned), if it has */
export type Guest = { email: string; name: string | null; id?: string | null; registeredAt?: string | null; checkedInAt?: string | null };
export type Parsed = { guests: Guest[]; bad: string[]; skipped: number; repeats: number };
