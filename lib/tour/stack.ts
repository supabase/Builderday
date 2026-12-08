/**
 * "Out of the box" — the tour's opening argument, in eight beats.
 *
 * Shipping an app means standing up six separate services behind it. Each one
 * is a thing to wire, a console to live in, and a subject somebody has to stay
 * expert in. Supabase delivers all six from one project, and the front end
 * never changes.
 *
 * The framing counts SERVICES TO WIRE, not vendors, and no row names a
 * product to buy: each says what the app needs. That is deliberate: counting
 * vendors collapses the moment a prospect says "we're all-in on AWS", and a
 * row that names a competitor invites a debate about that competitor. Said as
 * a need, the list is the same whoever you buy from. Do not rewrite this as a
 * vendor or bill count.
 *
 * The expertise column counts subjects, not headcount. Six services need six
 * things kept in someone's head, whether that is six people or one person
 * wearing six hats. A claim about headcount would read as inflated to a small
 * team; a claim about expertise gets worse for them, which is the truth.
 *
 * Three things accumulate together as the presenter steps: the capability rows,
 * the console stack, and the expertise list. On the last beat all three
 * resolve at once.
 *
 * The build says none of this in words. The counting line and the beat label
 * this file used to supply are the presenter's, and they live on the notes
 * page: the graphic shows the accumulation, the presenter names it.
 */

import type { SupabaseProduct } from "@/lib/tour/demo-types";

/** Skeleton shapes that make each console read as a different product. */
export type ConsoleShape =
  | "rows" // table rows
  | "tiles" // file grid
  | "logs" // ragged log lines
  | "list" // user records
  | "histogram" // index metrics
  | "channels"; // connection dots over bars

export interface StackRow {
  id: string;
  product: SupabaseProduct;
  /** What the app needs to do, in the buyer's words. */
  need: string;
  /** What you'd have to go find, as a need. Never a competitor's name. */
  vendors: string;
  /** The part you own forever once you've wired it. */
  owns: string;
  /** The Supabase product it becomes. */
  becomes: string;
  /** The console you end up living in. */
  console: string;
  consoleShape: ConsoleShape;
  /** The thing somebody on your team has to stay expert in. */
  expertise: string;
  /** Said aloud as this row lands. */
  caption: string;
  /** A release tag shown beside the product on the turn ("alpha"). */
  badge?: string;
}

/**
 * A row present from beat 0 that never changes state: the part of the app the
 * build is not about. `mark` names a brand chip to lead the row with.
 */
export interface ConstantRow {
  need: string;
  vendors: string;
  owns: string;
  mark?: string;
  /** The mark's file, when it is not /tour-logos/<mark>.svg. */
  markSrc?: string;
  /** "tile" for a wordmark that is unreadable squeezed into a disc. */
  markVariant?: "disc" | "tile";
}

/**
 * On the turn, a service the room keeps (Amazon Cognito, say) is named beside
 * the Supabase row it works with, as running text: "{lead} {service}". The
 * lead says how they relate, so a kept service never reads as the thing the
 * Supabase product runs on.
 */
export interface StackPair {
  row: StackRow["id"];
  lead: string;
  service: string;
  /**
   * Said after the service, for a language that puts the relation last
   * (Japanese: "Amazon Cognito と連携"). English leaves it unset.
   */
  after?: string;
}

/**
 * Which opening argument the tour makes. "platform" is the general one above.
 * "vercel" is for rooms that already ship on Vercel: the front end and the
 * server code are settled, so the build counts only what sits behind them,
 * and the turn lands Supabase alongside Vercel rather than instead of it.
 */
export type TourOpener = "platform";

/** An agent tool shown under "Your agents" on the turn. */
export interface AgentTool {
  name: string;
  /** Exact file, so a raster mark never probes for an .svg and 404s. */
  src: string;
}

export interface StackVariant {
  id: TourOpener;
  constants: ConstantRow[];
  rows: StackRow[];
  /** Column label while services pile up, then after the turn. */
  wiringLabel: string;
  doneLabel: string;
  /** Header of the one console the stack collapses into. */
  projectLabel: string;
  /** Footer on that console, naming what it is connected to. */
  linkedTo?: string;
  /** Constants shown working with a Supabase row once the stack turns. */
  pairs?: StackPair[];
  /**
   * Agent tools named under "Your agents" on the turn, each one Supabase's
   * MCP docs give setup for (supabase.com/docs/guides/getting-started/mcp),
   * followed by "+ many more".
   */
  agents?: AgentTool[];
  /** Beat 0 is the constants alone; one beat per row; then the turn. */
  snapStep: number;
  steps: number;
  /** Accessible description of each beat. */
  captions: string[];
}

const FRONTEND_ROW: ConstantRow = {
  need: "Render a front end",
  vendors: "Your own code",
  owns: "React, Next.js or any framework",
};

export const STACK_ROWS: StackRow[] = [
  {
    id: "database",
    product: "database",
    need: "Store your data",
    vendors: "You need somewhere to store your data",
    owns: "instance, pooler, migrations",
    becomes: "Postgres",
    console: "Postgres console",
    consoleShape: "rows",
    expertise: "migrations and failover",
    caption: "someone who owns migrations and failover",
  },
  {
    id: "auth",
    product: "auth",
    need: "Authenticate users",
    vendors: "You need a way to sign users in",
    owns: "token checks, mapping users to rows",
    becomes: "Auth",
    console: "User directory",
    consoleShape: "list",
    expertise: "tokens and sessions",
    caption: "someone who owns tokens and sessions",
  },
  {
    id: "storage",
    product: "storage",
    need: "Store files & media",
    vendors: "You need somewhere to store and serve your files",
    owns: "bucket, CORS, presigned URLs",
    becomes: "Storage",
    console: "Bucket browser",
    consoleShape: "tiles",
    expertise: "the bucket policy",
    caption: "someone who knows the bucket policy",
  },
  {
    id: "compute",
    product: "edge-functions",
    need: "Run backend logic",
    vendors: "You need somewhere to run backend code",
    owns: "deploys, IAM, cold starts",
    becomes: "Edge Functions",
    console: "Function logs",
    consoleShape: "logs",
    expertise: "the deploy path",
    caption: "someone on the deploy path",
  },
  {
    id: "vector",
    product: "vector",
    need: "Search embeddings",
    vendors: "You need somewhere to store and search embeddings",
    owns: "an index, plus a sync job from your DB",
    becomes: "Vector",
    console: "Index metrics",
    consoleShape: "histogram",
    expertise: "the reindex job",
    caption: "someone who babysits the reindex job",
  },
  {
    id: "realtime",
    product: "realtime",
    need: "Send live updates",
    vendors: "You need a way to push live updates",
    owns: "channels, fan-out, replay",
    becomes: "Realtime",
    console: "Channel monitor",
    consoleShape: "channels",
    expertise: "dropped connections",
    caption: "someone on call for dropped connections",
  },
];

function captionsFor(rows: StackRow[], start: string, turn: string): string[] {
  return [
    start,
    ...rows.map(
      (r, i) =>
        `${i + 1} service${i ? "s" : ""} wired: ${r.need.toLowerCase()}. That needs ${r.caption}.`
    ),
    turn,
  ];
}

function variant(
  v: Omit<StackVariant, "snapStep" | "steps">
): StackVariant {
  return { ...v, snapStep: v.rows.length + 1, steps: v.rows.length + 2 };
}

const agent = (name: string, src = `/tour-logos/${name.toLowerCase()}.svg`): AgentTool => ({
  name,
  src,
});

/** The five a general room knows best. */
const PLATFORM_AGENTS: AgentTool[] = [
  agent("Claude"),
  agent("ChatGPT", "/tour-logos/openai.png"),
  agent("Cursor"),
  agent("GitHub Copilot", "/tour-logos/github.svg"),
  agent("Gemini"),
];

export const STACK_VARIANTS: Record<TourOpener, StackVariant> = {
  platform: variant({
    id: "platform",
    constants: [FRONTEND_ROW],
    rows: STACK_ROWS,
    wiringLabel: "On your own",
    doneLabel: "With one Supabase project",
    projectLabel: "Your Supabase project",
    agents: PLATFORM_AGENTS,
    captions: captionsFor(
      STACK_ROWS,
      "A front end, and nothing behind it yet.",
      "One Supabase project provides all six: Postgres, Storage, Edge Functions, Auth, Vector, and Realtime. One console, one team, and the front end is unchanged. Your agents work on it too: Claude, ChatGPT, Cursor, GitHub Copilot, Gemini, and many more, through the Supabase MCP server and plugins."
    ),
  }),
};

/** The opener's build. */
export function stackVariantFor(opener: TourOpener): StackVariant {
  return STACK_VARIANTS[opener];
}
