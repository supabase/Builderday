/**
 * The demo manifest is the single registration point for everything a demo
 * needs: launcher card, run-of-show, explain tour, architecture diagram,
 * presenter notes, and checkpoints. Adding a demo = a route + one entry here.
 */

export type SupabaseProduct =
  | "database"
  | "auth"
  | "realtime"
  | "edge-functions"
  | "storage"
  | "vector";

export type DemoVisibility = "default" | "hidden" | "archived";

export interface ExplainCard {
  /** Matches the id passed to <Explain id="..."> in the demo's UI. */
  id: string;
  /**
   * Spotlight a different region than `id` — lets several tour steps
   * narrate the same on-screen anchor (e.g. the database door once as
   * Dana, again as Mira for the isolation contrast). Defaults to `id`.
   */
  anchor?: string;
  product: SupabaseProduct;
  title: string;
  /** One line: what Supabase feature powers this region. */
  summary: string;
  /**
   * Key of a tagged source region (see scripts/extract-snippets.ts). Snippets
   * are extracted from real code at build time — never hand-copied.
   */
  snippetKey?: string;
  docsUrl?: string;
  /** Studio path override for L / the bar link (e.g. "/advisors/security"). */
  studioPath?: string;
  /** Optional live element rendered under the card (e.g. last-query stats). */
  live?: "retrieval-stats";
}

export interface DiagramNode {
  id: string;
  label: string;
  sublabel?: string;
  product?: SupabaseProduct;
  x: number;
  y: number;
  w?: number;
  h?: number;
  /** Renders the RLS gate glyph on this node. */
  gate?: boolean;
}

/** A side of a node card, for steering an edge when the default routing is not the picture you want. */
export type DiagramSide = "left" | "right" | "top" | "bottom";

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  /** Leave `from` by this side. Defaults to the side facing `to`. */
  fromSide?: DiagramSide;
  /** Arrive at `to` on this side. Defaults to the side facing `from`. */
  toSide?: DiagramSide;
  /** "replication" draws the wire dashed (data copied, not requests sent). */
  style?: "replication";
}

export interface DiagramStep {
  title: string;
  narration: string;
  activeNodes: string[];
  activeEdges: string[];
  /** Extra callout shown next to the gate glyph on this step. */
  gateCallout?: string;
  snippetKey?: string;
  /** Nodes that have failed on this step: red, faded, "unreachable". */
  downNodes?: string[];
  /** Wires broken on this step: red and dashed. */
  cutEdges?: string[];
  /** Per-step label/sublabel overrides, keyed by node id. */
  nodeText?: Record<string, { label?: string; sublabel?: string }>;
  /** Node beside which requests queue while nothing can serve them. */
  heldAt?: string;
  /** Background groups (zones) that are down on this step. */
  downGroups?: string[];
}

/** A labelled band drawn behind nodes, e.g. an availability zone. */
export interface DiagramGroup {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Diagram {
  viewBox: { w: number; h: number };
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  steps: DiagramStep[];
  groups?: DiagramGroup[];
}

export interface RunOfShowBeat {
  /**
   * Stable id for the talk track: talk-track rows and room overrides key on it,
   * so reordering beats never re-points a talk track. Required for a demo in
   * TALK_TRACK_DEMOS (lib/prep/demos.ts).
   */
  key?: string;
  title: string;
  minutes: number;
  /**
   * Opening Tell — say before touching the software. A list renders as
   * bullets: key points to glance at live instead of a script to read.
   * Omitted for demos whose words live in `talk_tracks` (the platform tour).
   */
  tell?: string | string[];
  /** What to actually do on screen. A list renders as numbered steps. */
  show: string | string[];
  /** Closing benefit lines, calibrated per stakeholder. */
  close: { engineer: string; architect: string; exec: string };
  /** Recovery move if this beat fails. */
  recovery?: string;
  optional?: boolean;
}

export interface ObjectionHandler {
  objection: string;
  response: string;
}

/** One choice in a per-demo setting (e.g. an IdP provider). */
export interface DemoSettingOption {
  value: string;
  label: string;
  /** Small mono hint rendered under/beside the label (e.g. "SAML 2.0"). */
  hint?: string;
}

/**
 * A presenter-tunable, demo-specific setting — rendered in the M menu and
 * persisted in console.settings (key `demo.<slug>.<key>`), so it survives
 * reloads: set it while prepping for a meeting and it sticks.
 */
export interface DemoSetting {
  key: string;
  label: string;
  options: DemoSettingOption[];
  defaultValue: string;
  /**
   * Only ever a presenter's own pick: no room default on /admin, and a stored
   * room value is ignored. Language is one: it follows the person presenting,
   * not the instance.
   */
  presenterOnly?: boolean;
  /** Options are plain words, not brands: no logo chip in the M menu. */
  plainOptions?: boolean;
}

export interface DemoManifestEntry {
  slug: string;
  title: string;
  description: string;
  route: string;
  products: SupabaseProduct[];
  visibility: DemoVisibility;
  /**
   * false = the demo runs a fixed fictional world (own schema, own cast)
   * and ignores the active pack entirely — no pack chip, no pack branding.
   * Defaults to true (pack-driven corpus, questions, and branding).
   */
  packAware?: boolean;
  /** Presenter-tunable settings for this demo, shown in the M menu. */
  settings?: DemoSetting[];
  /** Schema the Studio "lift the hood" link opens in the table editor. */
  studioSchema?: string;
  /**
   * A standalone, self-looping visual of this demo for an event projector
   * (no presenter chrome). Opened from the presenter bar's More menu.
   */
  stageRoute?: string;
  /**
   * A private prep page on this demo's address (e.g. the tour's facts
   * editor), linked from the presenter bar's More menu. Never shown in
   * meetings.
   */
  prepRoute?: string;
  /** Beats included in the ~10-minute Vision variant (indexes into runOfShow). */
  visionBeats: number[];
  runOfShow: RunOfShowBeat[];
  explainTour: string[]; // ordered ExplainCard ids
  explainCards: ExplainCard[];
  diagram: Diagram;
  objectionHandlers: ObjectionHandler[];
  /** Presenter-bar hotkeys and what they restore. */
  checkpoints: { key: string; name: string; description: string }[];
}
