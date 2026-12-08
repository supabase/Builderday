/* The platform tour as slides on the wall: one `chapter` scene per tour chapter (lib/tour/content.ts), straight after
   the deck's own "Platform tour" scene. This is the one place the deck (lib/stage/deck.ts) asks about the tour.
   Pure. */
import { TOUR_CHAPTERS } from './content';
import { TOUR_DIAGRAM } from './diagram';
import type { TourChapter } from './types';

export const chapterOf = (slug?: string): TourChapter | undefined => TOUR_CHAPTERS.find((c) => c.slug === slug);

/* how many presses a chapter takes: its own steps, or the closing diagram's */
export function stepsOfChapter(slug?: string): number {
  const c = chapterOf(slug);
  if (!c) return 1;
  if (c.proof === 'diagram') return TOUR_DIAGRAM.steps.length;
  return Math.max(1, c.steps ?? 1);
}

/* the chapter scenes a new deck gets: the title on the desk, the lede as the host's note */
export const TOUR_SLIDES: { title: string; notes: string; chapter: string }[] = TOUR_CHAPTERS.map((c) => ({
  title: 'Tour: ' + c.title,
  notes: c.lede + (c.steps && c.steps > 1 ? ' One press per step.' : ''),
  chapter: c.slug,
}));
