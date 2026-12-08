/**
 * The tour as a given room sees it. The platform room is the manifest as
 * written. The Vercel room makes a narrower argument: Vercel already runs the
 * front end and the server code, so the tour skips Edge Functions entirely and
 * its finale draws Vercel Functions where Edge Functions would be. Covering a
 * product in the closing diagram that the tour never showed would undo the
 * opener's point.
 *
 * Chapters live in ./content (tourChapters); this file adapts the manifest
 * pieces that render outside the deck: the architecture diagram, the run of
 * show on the notes page, and the explain tour.
 */
import type {
  DemoManifestEntry,
  Diagram,
  RunOfShowBeat,
} from "@/lib/tour/demo-types";
import type { TourOpener } from "./stack";
import type { Locale } from "@/lib/tour/i18n/locale";
import { awsManifest } from "./aws-room";
import { localizeTourManifest } from "./localize";

/** Chapter slugs the Vercel room leaves out. */
export const VERCEL_SKIPPED_CHAPTERS = ["functions"];

const OPENERS: readonly TourOpener[] = ["platform", "vercel", "claude", "aws"];
const isOpener = (v: string | null | undefined): v is TourOpener =>
  OPENERS.includes(v as TourOpener);

/** Resolve the room from the ?opener= override, then the stored setting. */
export function resolveOpener(
  param: string | null | undefined,
  setting: string | undefined
): TourOpener {
  if (isOpener(param)) return param;
  return isOpener(setting) ? setting : "platform";
}

const VERCEL_OPENER_BEAT: RunOfShowBeat = {
  key: "whats-supabase",
  title: "Out of the box — five services behind Vercel, or one project",
  minutes: 2,
  show: "The two Vercel rows are there from the start and never change. One press per service: each lands a row on the left, a console on the right, and a subject somebody now has to stay expert in. Say the count aloud. On the last press the five collapse into one Supabase project from the Vercel Marketplace; point at the footer, where its keys sync into the Vercel project.",
  close: {
    engineer: "Install it from the Vercel dashboard and the keys are already in your environment. Preview deployments get their own database branch.",
    architect: "Vercel runs the app; one Supabase project holds the data, the identities, the files, and the events under one security model.",
    exec: "One more line on the Vercel invoice instead of five more vendors to contract, run, and staff.",
  },
};

const VERCEL_COMPOSITION_BEAT: RunOfShowBeat = {
  key: "composition",
  title: "Composition — one request, Vercel to Postgres",
  minutes: 3,
  show: "Open the composition diagram and arrow through the steps, letting each piece light up as it enters the story. Land on the Vercel Functions step: server code calls the same API as the signed-in user. Hold on the final frame and deliver the line: Vercel in front, one database behind it.",
  close: {
    engineer: "Server Components and route handlers use the same SDK and the same session as the browser. No second auth layer to write.",
    architect: "Postgres is the center of gravity behind Vercel: every product composes through it, under one security model.",
    exec: "The integration work behind your Vercel app shipped with the platform. That's the line item you don't fund.",
  },
};

function vercelDiagram(diagram: Diagram): Diagram {
  return {
    ...diagram,
    nodes: diagram.nodes.map((n) => {
      if (n.id === "client")
        return { ...n, label: "Next.js on Vercel", sublabel: "one SDK, one set of keys" };
      if (n.id === "edgefn")
        return {
          id: "vercel",
          label: "Vercel Functions",
          sublabel: "server components · route handlers",
          x: n.x,
          y: n.y,
          w: n.w,
        };
      return n;
    }),
    edges: diagram.edges.map((e) =>
      e.id === "samedb"
        ? { id: "ssr", from: "vercel", to: "postgres", label: "as the signed-in user" }
        : e
    ),
    steps: diagram.steps.map((s) => {
      if (s.activeNodes.includes("edgefn") && s.activeNodes.length === 2) {
        return {
          title: "Server code, same rules",
          narration:
            "Server Components and route handlers on Vercel call the same API with the user's session, so row-level security holds on the server exactly as it does in the browser.",
          activeNodes: ["vercel", "postgres"],
          activeEdges: ["ssr"],
        };
      }
      const swapNode = (id: string) => (id === "edgefn" ? "vercel" : id);
      const swapEdge = (id: string) => (id === "samedb" ? "ssr" : id);
      const last = s === diagram.steps[diagram.steps.length - 1];
      return {
        ...s,
        ...(last
          ? {
              title: "Vercel in front, one database behind it",
              narration:
                "This is the whole tour on one screen. Vercel serves the app and runs its server code. Behind it, Postgres is the center of gravity, and every Supabase product composes through it.",
            }
          : {}),
        activeNodes: s.activeNodes.map(swapNode),
        activeEdges: s.activeEdges.map(swapEdge),
      };
    }),
  };
}

/**
 * The manifest entry for a room. Beats are matched by title prefix, so
 * reordering the platform run of show does not silently break this.
 */
export function tourManifestFor(
  demo: DemoManifestEntry,
  opener: TourOpener,
  locale: Locale = "en"
): DemoManifestEntry {
  return localizeTourManifest(roomManifest(demo, opener), demo, opener, locale);
}

function roomManifest(demo: DemoManifestEntry, opener: TourOpener): DemoManifestEntry {
  if (opener === "aws") return awsManifest(demo);
  if (opener !== "vercel") return demo;

  const keep = demo.runOfShow.map(
    (b) => !b.title.startsWith("Edge Functions")
  );
  // visionBeats index into runOfShow, so they shift with the removed beat.
  const newIndex = keep.map((_, i) => keep.slice(0, i).filter(Boolean).length);
  const runOfShow = demo.runOfShow
    .filter((_, i) => keep[i])
    .map((b) => {
      if (b.title.startsWith("Out of the box")) return VERCEL_OPENER_BEAT;
      if (b.title.startsWith("Composition")) return VERCEL_COMPOSITION_BEAT;
      return b;
    });

  return {
    ...demo,
    runOfShow,
    visionBeats: demo.visionBeats.filter((i) => keep[i]).map((i) => newIndex[i]),
    explainTour: demo.explainTour.filter((id) => id !== "tour-enrich"),
    diagram: vercelDiagram(demo.diagram),
  };
}

/**
 * The talk-track room (public.talk_tracks.room) a tour opener reads from.
 * Japanese words are rooms of their own ("default.ja", "aws.ja"), so a
 * Japanese line is edited in practice mode like any other and never
 * overwrites the English one.
 */
export function roomFor(opener: TourOpener, locale: Locale = "en"): string {
  const room = opener === "platform" ? "default" : opener;
  return locale === "en" ? room : `${room}.${locale}`;
}

/** The shared room a room falls back to: "default", or "default.ja" for a Japanese room. */
export function defaultRoomOf(room: string): string {
  const dot = room.indexOf(".");
  return dot < 0 ? "default" : `default${room.slice(dot)}`;
}
