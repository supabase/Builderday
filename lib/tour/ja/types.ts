/**
 * Shapes of the tour's Japanese tables. Each table overlays English records
 * by a stable id (chapter slug, beat key, card id, node id, step title), so
 * the English modules stay the source and nothing here changes behaviour.
 */
import type { RunOfShowBeat } from "@/lib/tour/demo-types";

export type ChapterJa = { title: string; lede: string; badge?: string; status?: string };

export type BeatJa = Pick<RunOfShowBeat, "title" | "show" | "close">;

export type DiagramJa = {
  /**
   * Every short string a diagram draws (node labels and sublabels, edge and
   * zone labels, per-step node text, gate callouts), English to Japanese.
   * Keyed by text, not node id: a room relabels a node under the same id
   * ("Your app on AWS"), and an untranslated label should stay English.
   */
  text: Record<string, string>;
  /** Keyed by the step's English title. */
  steps: Record<string, { title: string; narration: string }>;
};

/** The default room, and a room's own versions of what it says differently. */
export type ByRoom<T> = { default: Record<string, T>; aws: Record<string, T> };
