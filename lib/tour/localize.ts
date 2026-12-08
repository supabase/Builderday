/**
 * The tour in a presenter's language. English is the source; a Japanese
 * table overlays it by id. A record a room changed (the AWS opener, say)
 * takes that room's translation; a record the room left as the platform
 * wrote it takes the default room's. A record neither table covers stays
 * English rather than borrowing another room's words.
 */
import type { DemoManifestEntry, Diagram } from "@/lib/tour/demo-types";
import type { Locale } from "@/lib/tour/i18n/locale";
import type { TourOpener } from "./stack";
import type { TourChapter } from "./types";
import type { ByRoom, DiagramJa } from "./ja/types";
import { JA_CHAPTERS } from "./ja/chapters";
import {
  JA_BEATS,
  JA_CHECKPOINTS,
  JA_COMPOSITION,
  JA_EXPLAIN,
  JA_OBJECTIONS,
} from "./ja/manifest";

function fromRoom<T>(
  table: ByRoom<T>,
  opener: TourOpener,
  id: string,
  unchanged: boolean
): T | undefined {
  if (opener === "aws" && table.aws[id]) return table.aws[id];
  return unchanged ? table.default[id] : undefined;
}

export function localizeChapters(
  chapters: TourChapter[],
  base: readonly TourChapter[],
  opener: TourOpener,
  locale: Locale
): TourChapter[] {
  if (locale === "en") return chapters;
  return chapters.map((c) => {
    const t = fromRoom(JA_CHAPTERS, opener, c.slug, base.includes(c));
    return t ? { ...c, ...t } : c;
  });
}

export function localizeDiagram(diagram: Diagram, t: DiagramJa): Diagram {
  const tr = <S extends string | undefined>(v: S): S => (v && t.text[v] ? t.text[v] : v) as S;
  return {
    ...diagram,
    nodes: diagram.nodes.map((n) => ({ ...n, label: tr(n.label), sublabel: tr(n.sublabel) })),
    edges: diagram.edges.map((e) => ({ ...e, label: tr(e.label) })),
    groups: diagram.groups?.map((g) => ({ ...g, label: tr(g.label) })),
    steps: diagram.steps.map((s) => {
      const st = t.steps[s.title];
      return {
        ...s,
        ...(st ? { title: st.title, narration: st.narration } : {}),
        gateCallout: tr(s.gateCallout),
        nodeText: s.nodeText
          ? Object.fromEntries(
              Object.entries(s.nodeText).map(([id, v]) => [
                id,
                { label: tr(v.label), sublabel: tr(v.sublabel) },
              ])
            )
          : undefined,
      };
    }),
  };
}

/** `room` is the English room manifest; `base` the platform manifest it came from. */
export function localizeTourManifest(
  room: DemoManifestEntry,
  base: DemoManifestEntry,
  opener: TourOpener,
  locale: Locale
): DemoManifestEntry {
  if (locale === "en") return room;
  return {
    ...room,
    runOfShow: room.runOfShow.map((b) => {
      const t = b.key ? fromRoom(JA_BEATS, opener, b.key, base.runOfShow.includes(b)) : undefined;
      return t ? { ...b, ...t } : b;
    }),
    explainCards: room.explainCards.map((c) => ({ ...c, ...JA_EXPLAIN[c.id] })),
    objectionHandlers: room.objectionHandlers.map((o) => JA_OBJECTIONS[o.objection] ?? o),
    checkpoints: room.checkpoints.map((c) => ({ ...c, ...JA_CHECKPOINTS[c.key] })),
    diagram: localizeDiagram(room.diagram, JA_COMPOSITION),
  };
}
