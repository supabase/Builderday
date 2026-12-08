/**
 * The Multigres chapter's failover, as diagram data for the shared React Flow
 * renderer. Every line here is a published claim from the private alpha post
 * (supabase.com/blog/multigres-private-alpha): three nodes across zones,
 * automatic promotion "within seconds", requests held during failover, one
 * connection string. Nothing about sharding is drawn: it is in development and
 * Supabase has not published how it works (demo-taste §23).
 */
import type { Diagram } from "@/lib/tour/demo-types";
import type { Locale } from "@/lib/tour/i18n/locale";
import { localizeDiagram } from "./localize";
import { JA_MULTIGRES } from "./ja/multigres";

export const MULTIGRES_DIAGRAM: Diagram = {
  viewBox: { w: 1100, h: 540 },
  groups: [
    { id: "zone-a", label: "zone a", x: 0, y: 340, w: 320, h: 192 },
    { id: "zone-b", label: "zone b", x: 390, y: 340, w: 320, h: 192 },
    { id: "zone-c", label: "zone c", x: 780, y: 340, w: 320, h: 192 },
  ],
  nodes: [
    { id: "app", label: "Your app", sublabel: "one Postgres connection string", x: 390, y: 0, w: 320 },
    { id: "gw", label: "Multigres gateway", sublabel: "pooling built in", x: 430, y: 190, w: 240 },
    { id: "pg-a", label: "Primary", sublabel: "Postgres", product: "database", x: 55, y: 380, w: 210 },
    { id: "pg-b", label: "Replica", sublabel: "Postgres", product: "database", x: 445, y: 380, w: 210 },
    { id: "pg-c", label: "Replica", sublabel: "Postgres", product: "database", x: 835, y: 380, w: 210 },
  ],
  edges: [
    { id: "app-gw", from: "app", to: "gw" },
    { id: "gw-a", from: "gw", to: "pg-a", fromSide: "bottom", toSide: "top" },
    { id: "gw-b", from: "gw", to: "pg-b", fromSide: "bottom", toSide: "top" },
    { id: "gw-c", from: "gw", to: "pg-c", fromSide: "bottom", toSide: "top" },
    { id: "rep-ab", from: "pg-a", to: "pg-b", label: "replication", style: "replication" },
    { id: "rep-bc", from: "pg-b", to: "pg-c", label: "replication", style: "replication" },
    { id: "rep-ac", from: "pg-a", to: "pg-c", fromSide: "bottom", toSide: "bottom", style: "replication" },
  ],
  steps: [
    {
      title: "Three nodes across zones",
      narration:
        "Each project runs three Postgres nodes across availability zones in one region. The primary takes writes.",
      activeNodes: ["app", "gw", "pg-a"],
      activeEdges: ["app-gw", "gw-a", "rep-ab", "rep-ac"],
    },
    {
      title: "Zone a goes down",
      narration: "The primary's zone goes down, and the gateway can hold requests while a replica takes over.",
      activeNodes: ["app", "gw"],
      activeEdges: ["app-gw"],
      downNodes: ["pg-a"],
      cutEdges: ["gw-a"],
      downGroups: ["zone-a"],
      heldAt: "gw",
      nodeText: { gw: { sublabel: "holding requests" } },
    },
    {
      title: "A replica takes over",
      narration:
        "A replica in zone b is promoted automatically within seconds. The app keeps the same connection string, with no code changes.",
      activeNodes: ["app", "gw", "pg-b"],
      activeEdges: ["app-gw", "gw-b", "rep-bc"],
      downNodes: ["pg-a"],
      cutEdges: ["gw-a"],
      downGroups: ["zone-a"],
      nodeText: { "pg-a": { label: "Former primary" }, "pg-b": { label: "Primary", sublabel: "promoted" } },
    },
  ],
};

const MULTIGRES_DIAGRAM_JA = localizeDiagram(MULTIGRES_DIAGRAM, JA_MULTIGRES);

/** The failover diagram in a presenter's language; same nodes, edges and steps. */
export function multigresDiagramFor(locale: Locale): Diagram {
  return locale === "ja" ? MULTIGRES_DIAGRAM_JA : MULTIGRES_DIAGRAM;
}
