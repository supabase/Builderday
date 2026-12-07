/* The event a wall belongs to, as a small plain object the server hands the wall and the remote. Builder Day's walls
   keep reading EVENT and PRIZES from the code (`bd` is true and every scene takes its old branch); a place of another
   event reads its own name, format and prizes from here. Pure. */

import { EVENT, HAS_FINAL } from '@/lib/day-data';
import { PRIZES } from '@/lib/prizes';
import { BUILDER_DAY, type Decide, type Format, type Scouting } from '@/lib/event/format';

export type WallEvent = {
  id: string; bd: boolean; name: string; short: string;
  decide: Decide; scouting: Scouting; finalOn: boolean; finalists: number; pickers: string;
  prize: string; placePrize: string;
  /* how many places the event has (a final needs more than one) */
  places: number;
};

export const BD_WALL: WallEvent = {
  id: EVENT.id, bd: true, name: EVENT.name, short: EVENT.short,
  decide: BUILDER_DAY.decide, scouting: BUILDER_DAY.scouting, finalOn: HAS_FINAL, finalists: EVENT.finalists, pickers: EVENT.pickers,
  /* a run-through (one place, no prizes) has neither */
  prize: HAS_FINAL ? PRIZES.global.what ?? '' : '', placePrize: HAS_FINAL ? PRIZES.city.what ?? '' : '', places: 10,
};

/* the wall's event from the event's record; Builder Day's record gives Builder Day's wall as it has always been */
export function wallEvent(e: { id: string; name: string; short: string; f: Format } | null, places: number): WallEvent {
  if (!e || e.id === EVENT.id) return BD_WALL;
  return {
    id: e.id, bd: false, name: e.name, short: e.short,
    decide: e.f.decide, scouting: e.f.scouting, finalOn: e.f.finalOn, finalists: e.f.finalists, pickers: e.f.pickers,
    prize: e.f.prize, placePrize: e.f.placePrize, places,
  };
}

/* a final across places: on, and more than one place to draw from */
export const hasFinal = (e: WallEvent) => e.bd ? HAS_FINAL : e.finalOn && e.places > 1;
/* a public vote: everywhere but where scouts decide alone */
export const hasVote = (e: WallEvent) => e.decide !== 'scouts';

/* what the wall's ranking counts at a phase:
   - votes: every vote (Builder Day, and a votes-only event, where scouts have none);
   - public: the people's choice only (scouts pick the winner apart);
   - scout: the scouts' votes, only once everything has closed (a scouted event that votes with a budget);
   - none: no numbers and no order (a scouted event while it runs, or one that scores: scores never reach the wall). */
export type RankBy = 'votes' | 'public' | 'scout' | 'none';
export function rankBy(e: Pick<WallEvent, 'decide' | 'scouting'>, done: boolean): RankBy {
  if (e.decide === 'apart') return 'public';
  if (e.decide === 'scouts') return done && e.scouting === 'budget' ? 'scout' : 'none';
  return 'votes';
}
