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
import { overlay, type Locale } from "@/lib/tour/i18n/locale";
import {
  JA_CONSTANTS,
  JA_PAIRS,
  JA_ROW_CHANGES,
  JA_STACK_ROWS,
  JA_VARIANTS,
  jaCaptionsFor,
} from "./ja/stack";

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
export type TourOpener = "platform" | "vercel" | "claude" | "aws";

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

/*
 * The Vercel room. Vercel already covers the front end and the server code, so
 * those are the constants and the build counts the five services behind them.
 * Edge Functions leave the list: Vercel Functions run this audience's request
 * path, and claiming that ground at their own event is the wrong argument.
 *
 * Like the platform room, it names no vendors. Vercel's own products stay out
 * of the pile too: the point is that Supabase plugs into Vercel, and
 * listing Vercel as part of the problem would argue against the room.
 */
const VERCEL_CONSTANTS: ConstantRow[] = [
  {
    need: "Ship the front end",
    vendors: "Vercel and Next.js",
    owns: "previews, global CDN, your code unchanged",
    mark: "Vercel",
  },
  {
    need: "Run server code",
    vendors: "Vercel Functions",
    owns: "route handlers, server actions, AI SDK",
    mark: "Vercel",
  },
];

const VERCEL_ROWS: StackRow[] = [
  {
    id: "database",
    product: "database",
    need: "Store your data",
    vendors: "You need somewhere to store your data",
    owns: "pooler, migrations, a branch per preview",
    becomes: "Postgres",
    console: "Postgres console",
    consoleShape: "rows",
    expertise: "migrations and pooling",
    caption: "someone who owns migrations and connection pooling",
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

/**
 * The Claude room: Claude writes the app, so the front end is a given and the
 * build counts the same six services behind it. The turn lands one Supabase
 * project that Claude works on directly through the Supabase MCP server.
 */
const CLAUDE_CONSTANTS: ConstantRow[] = [
  {
    need: "Write the app",
    vendors: "Claude",
    owns: "the code, from prompt to pull request",
    mark: "Claude",
  },
];

/**
 * The AWS room (re:Invent). It builds like the platform room: a front end,
 * then one service at a time. AWS shows up on the turn, beside the Supabase
 * product it works with: Auth with Amazon Cognito, Edge Functions with AWS
 * Lambda kept as an option, Vector with Amazon Bedrock's embeddings. Each
 * lead says the relation, so nothing reads as running on the AWS service.
 */
const AWS_PAIRS: StackPair[] = [
  { row: "auth", lead: "works with", service: "Amazon Cognito" },
  { row: "compute", lead: "or keep", service: "AWS Lambda" },
  { row: "vector", lead: "embeddings from", service: "Amazon Bedrock" },
];

// The Edge Functions row offers AWS Lambda on the turn, so its pile text
// doesn't list Lambda's trade-offs (IAM, cold starts) as the problem.
const AWS_ROW_CHANGES: Partial<Record<StackRow["id"], Partial<StackRow>>> = {
  compute: { owns: "deploys, secrets, logs" },
};

/**
 * Supabase Compute (https://supabase.com/compute): agent sandboxes and
 * always-on services next to the database. It is in private alpha, so the
 * row carries an "alpha" badge and the talk track says so. It sits beside
 * Edge Functions as a separate service, and neither runs on AWS Lambda.
 */
const SUPABASE_COMPUTE_ROW: StackRow = {
  id: "supabase-compute",
  product: "edge-functions",
  need: "Run agents & jobs",
  vendors: "You need somewhere to run agents and long jobs",
  owns: "sandboxes, workers, schedules",
  becomes: "Compute",
  badge: "alpha",
  console: "Service logs",
  consoleShape: "logs",
  expertise: "the worker fleet",
  caption: "someone who runs the worker fleet",
};

// Compute comes last: the six the platform room counts, then the alpha.
const AWS_ROWS: StackRow[] = [
  ...STACK_ROWS.map((r) => ({ ...r, ...AWS_ROW_CHANGES[r.id] })),
  SUPABASE_COMPUTE_ROW,
];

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

/** Kiro (the Supabase power) leads in the AWS room. */
const AWS_AGENTS: AgentTool[] = [
  agent("Kiro"),
  agent("Claude"),
  agent("ChatGPT", "/tour-logos/openai.png"),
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
  vercel: variant({
    id: "vercel",
    constants: VERCEL_CONSTANTS,
    rows: VERCEL_ROWS,
    wiringLabel: "On your own",
    doneLabel: "With one Supabase project, from the Vercel Marketplace",
    projectLabel: "Your Supabase project",
    linkedTo: "Keys synced to your Vercel project",
    captions: captionsFor(
      VERCEL_ROWS,
      "A front end and server code on Vercel, and nothing behind them yet.",
      "One Supabase project, added from the Vercel Marketplace, provides all five: Postgres, Auth, Storage, Vector, and Realtime. Its keys sync into the Vercel project, and the Vercel side is unchanged."
    ),
  }),
  claude: variant({
    id: "claude",
    constants: CLAUDE_CONSTANTS,
    rows: STACK_ROWS,
    wiringLabel: "On your own",
    doneLabel: "With one Supabase project, built with Claude",
    projectLabel: "Your Supabase project",
    linkedTo: "Connected to Claude via the Supabase MCP server",
    captions: captionsFor(
      STACK_ROWS,
      "An app Claude is writing, and nothing behind it yet.",
      "One Supabase project provides all six: Postgres, Storage, Edge Functions, Auth, Vector, and Realtime. Claude reads its schema and ships changes to it through the Supabase MCP server."
    ),
  }),
  aws: variant({
    id: "aws",
    constants: [FRONTEND_ROW],
    rows: AWS_ROWS,
    wiringLabel: "On your own",
    doneLabel: "With one Supabase project, from AWS Marketplace",
    projectLabel: "Your Supabase project",
    linkedTo: "Your AWS region, your AWS bill",
    pairs: AWS_PAIRS,
    agents: AWS_AGENTS,
    captions: captionsFor(
      AWS_ROWS,
      "A front end, and nothing behind it yet.",
      "One Supabase project, from AWS Marketplace, provides all seven: Postgres, Storage, Edge Functions, Auth, Vector, Realtime, and Compute (private alpha). Backend code runs in Edge Functions or stays in AWS Lambda, Auth works with Amazon Cognito, and Vector stores embeddings from Amazon Bedrock. Your agents work on it too: Kiro, Claude, ChatGPT, and many more, through the Supabase MCP server and plugins."
    ),
  }),
};

const localized = new Map<TourOpener, StackVariant>();

/**
 * The opener's build in the presenter's language. English is STACK_VARIANTS
 * itself; Japanese overlays lib/tour/ja/stack.ts onto it (rows and pairs by
 * id, constants by their English need), keeping ids, products, product names
 * and step counts, so the build steps identically in both.
 */
export function stackVariantFor(opener: TourOpener, locale: Locale): StackVariant {
  const v = STACK_VARIANTS[opener];
  if (locale === "en") return v;
  const hit = localized.get(opener);
  if (hit) return hit;
  const changes = JA_ROW_CHANGES[opener] ?? {};
  const rows = v.rows.map((r) => ({ ...r, ...JA_STACK_ROWS[r.id], ...changes[r.id] }));
  const t = JA_VARIANTS[opener];
  const ja: StackVariant = {
    ...v,
    constants: overlay(v.constants, (c) => c.need, JA_CONSTANTS),
    rows,
    pairs: v.pairs && overlay(v.pairs, (p) => p.row, JA_PAIRS),
    wiringLabel: t.wiringLabel,
    doneLabel: t.doneLabel,
    projectLabel: t.projectLabel,
    linkedTo: v.linkedTo && (t.linkedTo ?? v.linkedTo),
    captions: jaCaptionsFor(rows, t.start, t.turn),
  };
  localized.set(opener, ja);
  return ja;
}
