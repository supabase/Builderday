import 'server-only';
import { headers } from 'next/headers';
import { backendOn } from '@/lib/server/env';
import { stageRights } from '@/lib/stage/server';
import { tourOn } from './supabase';

/* Who may run the tour's live chapters: a host of the city whose wall shows them (the same check that lets a laptop
   drive the wall). The wall sends its city in the x-tour-city header (components/tour/client.ts). On a dev server
   with no backend, anyone may, as the wall's seeded day there is driven by anyone. Server only. */

export type PresenterGuard = { ok: true; userId: null; booth: false } | { ok: false; status: 401 | 403 | 503; message: string };

export async function requirePresenter(request?: Request): Promise<PresenterGuard> {
  if (!tourOn()) return { ok: false, status: 503, message: 'The platform tour project is not configured on this server.' };
  if (!backendOn() && process.env.NODE_ENV !== 'production') return { ok: true, userId: null, booth: false };
  /* a beacon (cleanup on leaving) carries no headers: its city rides in the address */
  const city = (await headers()).get('x-tour-city') ?? (request ? new URL(request.url).searchParams.get('city') : null) ?? '';
  if (!/^[a-z0-9-]{1,64}$/.test(city)) return { ok: false, status: 401, message: 'Open the tour from a city wall.' };
  const who = await stageRights(city);
  return who.drive ? { ok: true, userId: null, booth: false } : { ok: false, status: 403, message: who.why || 'Only a host of this city can run the tour.' };
}
