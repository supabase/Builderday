/* How many page readers the day wants now: twenty-four for each place that is building, or whose doors (its Luma start) opened
   less than two hours ago and whose host has not started the clock yet, so they are up before the first press; ninety-six at
   most. Measured 2026-12-09: ten per place kept press to done at 16 s (p95 30 s) with 1,062 builders in four places.
   The same day the clip became sharper (1280 px, 60 frames a second, 450 px a second, up to 20 s): a page costs about
   2.3 times the CPU (19 CPU-seconds against 8, four pages at once), so 24 a place keep the same pace, 96 at most.
   Pure, for the cron (app/api/capture/keep). */
export type PlaceTimes = { id: string; planned_start: string | null; build_start: string | null; vote_end: string | null };
export const PER_PLACE = 24, MAX_READERS = 96;
export function placeOn(p: PlaceTimes, now: number): boolean {
  if (p.build_start) return Date.parse(p.build_start) <= now + 10 * 60_000 && (!p.vote_end || Date.parse(p.vote_end) > now);
  const doors = p.planned_start ? Date.parse(p.planned_start) : NaN;
  return isFinite(doors) && now >= doors - 10 * 60_000 && now <= doors + 2 * 3600_000;
}
export function readersWanted(places: PlaceTimes[], now: number): number {
  return Math.min(MAX_READERS, PER_PLACE * places.filter((p) => placeOn(p, now)).length);
}
