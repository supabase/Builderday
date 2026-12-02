/* The stage without a backend: a city's times and stage row as the seeded day starts them, for a wall that only this
   browser drives. Times are laid around `now`, so a held clock gives the same picture every time. Pure. */

import { CITIES, CITY_IDS } from '@/lib/day-data';
import type { CityLive, StageRow } from './types';

const M = 60000;

export function labCity(id: string, now: number): CityLive {
  const c = CITIES[Math.max(0, CITY_IDS.indexOf(id))];
  return {
    id: c.id, planned_start: now + 40 * M, build_min: 90, vote_after: 30, build_start: null, build_end: null, vote_end: null,
    room_code: null, submissions_paused: false, voting_paused: false, listed: 142, here: 61,
  };
}
export const labRow = (city: string, scene: string, step = 0): StageRow => ({ city, scene, step, timer: {}, chart_on: false, blank: false, updated_at: 0, updated_by: null });

/* the server's time when a page is asked for (the wall's first second, so the server and the browser agree) */
export const serverNow = () => Date.now();
