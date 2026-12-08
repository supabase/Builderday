/**
 * What's Supabase, non-technical — the three-minute cut of the tour's opening
 * argument, for rooms of vibe coders and managers.
 *
 * Same argument as ./stack (an app needs a handful of services behind it;
 * Supabase is one project), told from the screen inward instead of the
 * architecture outward. The example is an internal feedback inbox because
 * every one of the six jobs shows up on a screen people already recognize,
 * without stretching: sign-in, a list of records, an attached screenshot, a
 * search box, a teammate picking something up, and an AI summary posted to
 * the team chat.
 *
 * Plain words on screen, the product name as a small chip beside them. Nothing
 * here names a vendor to replace, for the same reason ./stack does not.
 */

import type { SupabaseProduct } from "@/lib/tour/demo-types";
import type { TourOpener } from "./stack";
import type { Locale } from "@/lib/tour/i18n/locale";
import {
  JA_PLAIN_AWS_BEATS,
  JA_PLAIN_AWS_JOBS,
  JA_PLAIN_JOBS,
  JA_PLAIN_NOTES,
  JA_PLAIN_TITLES,
  JA_PLAIN_TOOL,
} from "./ja/plain";

/** One part of the app, and the job behind it. Order is reveal order. */
export interface PlainJob {
  /** Matches the hotspot in the app mock. */
  id: "auth" | "database" | "storage" | "vector" | "realtime" | "functions";
  product: SupabaseProduct;
  /** The product name on the chip. */
  productName: string;
  /** The job, in the room's words. */
  job: string;
  /** The example from the app on screen. */
  example: string;
  /** Before the merge: the separate service you would otherwise run. */
  service: string;
  /** What that separate service leaves someone to look after. */
  upkeep: string;
}

const PLAIN_JOBS: PlainJob[] = [
  {
    id: "auth",
    product: "auth",
    productName: "Auth",
    job: "Know who's signed in",
    example: "Company Google login or SSO",
    service: "Sign-in service",
    upkeep: "Login settings to manage",
  },
  {
    id: "database",
    product: "database",
    productName: "Database",
    job: "Remember everything",
    example: "Every message, status and owner",
    service: "Database",
    upkeep: "Backups to schedule",
  },
  {
    id: "storage",
    product: "storage",
    productName: "Storage",
    job: "Keep the files",
    example: "Screenshots, PDFs, recordings",
    service: "File storage",
    upkeep: "File permissions to set",
  },
  {
    id: "vector",
    product: "vector",
    productName: "Vector",
    job: "Search by meaning",
    example: "“People stuck paying” finds the bug",
    service: "Search index",
    upkeep: "A copy of your data to sync",
  },
  {
    id: "realtime",
    product: "realtime",
    productName: "Realtime",
    job: "Update live for everyone",
    example: "Mira takes it; Dana sees it at once",
    service: "Live updates server",
    upkeep: "Connections to keep alive",
  },
  {
    id: "functions",
    product: "edge-functions",
    productName: "Edge Functions",
    job: "Run code on the server",
    example: "Post an AI summary to chat",
    service: "Back-end server",
    upkeep: "Deploys and secret keys",
  },
];

export type PlainScene = "app" | "pile" | "tool";

export interface PlainStep {
  scene: PlainScene;
  /** In "app": how many jobs are revealed. In "pile": 1 once merged. */
  sub: number;
  title: string;
}

const BEHIND = "Every part of it needs something behind it";

const PLAIN_STEPS: PlainStep[] = [
  { scene: "app", sub: 0, title: "This is the part people see" },
  ...PLAIN_JOBS.map((_, i) => ({ scene: "app" as const, sub: i + 1, title: BEHIND })),
  { scene: "pile", sub: 0, title: "Usually that's six separate services to set up" },
  { scene: "pile", sub: 1, title: "With Supabase it's one project" },
  { scene: "tool", sub: 0, title: "An AI tool builds the feature on Supabase" },
];

/** The AI-tool screen. */
export interface PlainTool {
  name: string;
  /** Exact file, so a raster mark never probes for an .svg and 404s. */
  src: string;
}

const tool = (name: string, src = `/logos/${name.toLowerCase()}.svg`): PlainTool => ({
  name,
  src,
});

/**
 * The field, not a shortlist (owner, 2026-11-18): every AI tool a room is
 * likely to be using, so nobody's tool is missing from "these all connect".
 */
const PLAIN_TOOLS: PlainTool[] = [
  tool("Lovable"),
  tool("Bolt"),
  tool("v0"),
  tool("Cursor"),
  tool("Claude"),
  tool("OpenAI", "/logos/openai.png"),
  tool("Gemini"),
  tool("Grok"),
  tool("Devin"),
];
const PLAIN_PROMPT =
  "When an urgent message comes in, summarize it and post it to the team chat.";
const PLAIN_REPLY =
  "Done. Urgent messages now get a short summary in the team chat.";
export interface PlainAdded {
  product: SupabaseProduct;
  title: string;
  detail: string;
}

const PLAIN_ADDED: PlainAdded[] = [
  {
    product: "database",
    title: "An urgent flag on every message",
    detail: "Stored next to the status and owner",
  },
  {
    product: "edge-functions",
    title: "A summary posted to the team chat",
    detail: "Runs on the server, so the AI key stays private",
  },
];

/** Already in the project before the prompt, and still holding after it. */
const PLAIN_RULE = {
  title: "Only the support team can read customer emails",
  detail: "The database enforces it, whatever a screen asks",
};

/**
 * Presenter beats, shown on /notes/platform-tour. One claim each, said over
 * the screen; nothing here is printed for the room.
 */
export interface PlainNote {
  at: string;
  label: string;
  beats: string[];
}

const PLAIN_NOTES: PlainNote[] = [
  {
    at: "0:00",
    label: "The app",
    beats: [
      "This is the inbox a team uses for customer feedback.",
      "Someone could build this screen in an afternoon with Lovable or Cursor.",
      "The screen is the easy part. Everything that makes it work sits behind it.",
    ],
  },
  {
    at: "0:20",
    label: "The jobs behind it (one press each: point at the screen, then say the job)",
    beats: [
      "Dana signed in with her work Google account. Supabase Auth is what knows who she is.",
      "Every message, its status and its owner live in a Postgres database.",
      "The screenshot a customer attached is a file. It lives in Storage.",
      "She searched “people stuck paying” and got the checkout bug. No words in common; it matches on meaning.",
      "Mira takes the bug, and Dana's screen shows it without a refresh.",
      "The AI summary and the team-chat post run on the server, so no secret keys sit in the browser.",
    ],
  },
  {
    at: "1:40",
    label: "Six services, then one project (press once to merge)",
    beats: [
      "Usually each of those is a separate service someone has to set up and keep running.",
      "With Supabase all six sit in one project, so there's a single dashboard to check when something breaks.",
    ],
  },
  {
    at: "2:20",
    label: "Where the AI tool fits",
    beats: [
      "Describe the feature to an AI tool and it builds on the project.",
      "Lovable, Bolt and v0 connect from inside each tool. Cursor, Claude, OpenAI, Gemini, Grok and Devin connect through the Supabase MCP server.",
      "The rule about customer emails lives in the database, so a screen the AI got wrong still can't show them to the wrong person.",
      "Any piece of this, I can show you running in the full tour.",
    ],
  },
];

/** Everything the plain-words cut shows, for one room. */
export interface PlainVariant {
  jobs: PlainJob[];
  steps: PlainStep[];
  tools: PlainTool[];
  prompt: string;
  reply: string;
  added: PlainAdded[];
  rule: { title: string; detail: string };
  notes: PlainNote[];
}

const PLATFORM_PLAIN: PlainVariant = {
  jobs: PLAIN_JOBS,
  steps: PLAIN_STEPS,
  tools: PLAIN_TOOLS,
  prompt: PLAIN_PROMPT,
  reply: PLAIN_REPLY,
  added: PLAIN_ADDED,
  rule: PLAIN_RULE,
  notes: PLAIN_NOTES,
};

/**
 * The AWS cut (re:Invent): the same inbox and the same six jobs, except the
 * two the room already runs on AWS. Sign-in goes through Amazon Cognito and
 * the summary comes from Amazon Bedrock; Supabase does the job alongside
 * them. Kiro, AWS's own tool, leads the tools row.
 */
const AWS_JOB_CHANGES: Partial<Record<PlainJob["id"], Partial<PlainJob>>> = {
  auth: { example: "Work login through Amazon Cognito" },
  functions: { example: "Post a Bedrock summary" },
};

const AWS_BEAT_CHANGES: Record<string, string> = {
  "Dana signed in with her work Google account. Supabase Auth is what knows who she is.":
    "Dana signed in with her work login through Amazon Cognito. Supabase reads that token to decide what she can see.",
  "The AI summary and the team-chat post run on the server, so no secret keys sit in the browser.":
    "The summary comes from Amazon Bedrock, called on the server, so no AWS key sits in the browser.",
  "Lovable, Bolt and v0 connect from inside each tool. Cursor, Claude, OpenAI, Gemini, Grok and Devin connect through the Supabase MCP server.":
    "Kiro connects through the Supabase power. Lovable, Bolt and v0 connect from inside each tool; the rest, through the Supabase MCP server.",
};

const AWS_PLAIN: PlainVariant = {
  ...PLATFORM_PLAIN,
  jobs: PLAIN_JOBS.map((j) => ({ ...j, ...AWS_JOB_CHANGES[j.id] })),
  steps: PLAIN_STEPS.map((s) =>
    s.scene === "pile" && s.sub === 1
      ? { ...s, title: "With Supabase it's one project, on AWS" }
      : s
  ),
  tools: [tool("Kiro"), ...PLAIN_TOOLS],
  added: PLAIN_ADDED.map((a) =>
    a.product === "edge-functions"
      ? { ...a, detail: "Runs on the server, so the Amazon Bedrock key stays private" }
      : a
  ),
  notes: PLAIN_NOTES.map((n) => ({
    ...n,
    beats: n.beats.map((b) => AWS_BEAT_CHANGES[b] ?? b),
  })),
};

export const PLAIN_VARIANTS = { platform: PLATFORM_PLAIN, aws: AWS_PLAIN };

/** The AWS room has its own cut; every other room tells the platform one. */
export function plainVariantFor(opener: TourOpener, locale: Locale = "en"): PlainVariant {
  const v = opener === "aws" ? AWS_PLAIN : PLATFORM_PLAIN;
  if (locale === "en") return v;
  return (JA_CACHE[opener === "aws" ? "aws" : "platform"] ??= toJapanese(v, opener === "aws"));
}

const JA_CACHE: Partial<Record<"platform" | "aws", PlainVariant>> = {};

/** The cut in Japanese (lib/tour/ja/plain.ts); jobs by id, lines by their English. */
function toJapanese(v: PlainVariant, aws: boolean): PlainVariant {
  return {
    ...v,
    jobs: v.jobs.map((j) => ({
      ...j,
      ...JA_PLAIN_JOBS[j.id],
      ...(aws ? JA_PLAIN_AWS_JOBS[j.id] : null),
    })),
    steps: v.steps.map((s) => ({ ...s, title: JA_PLAIN_TITLES[s.title] ?? s.title })),
    prompt: JA_PLAIN_TOOL.prompt,
    reply: JA_PLAIN_TOOL.reply,
    added: v.added.map((a) => {
      const t = JA_PLAIN_TOOL.added[a.product];
      if (!t) return a;
      const detail =
        aws && a.product === "edge-functions" ? JA_PLAIN_TOOL.awsFunctionsDetail : t.detail;
      return { ...a, title: t.title, detail };
    }),
    rule: JA_PLAIN_TOOL.rule,
    notes: v.notes.map((n) => {
      const t = JA_PLAIN_NOTES[n.at];
      if (!t) return n;
      return {
        ...n,
        label: t.label,
        beats: n.beats.map((b, i) => JA_PLAIN_AWS_BEATS[b] ?? t.beats[i] ?? b),
      };
    }),
  };
}
