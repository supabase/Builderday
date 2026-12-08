/**
 * Platform-tour content. Ten chapters: an opening build that frames the
 * problem, then eight anchored by a live proof.
 *
 * Only `title` reaches the screen. The `lede` and `points` are the
 * presenter's script and render on /notes/platform-tour — the room watches
 * the proof and listens, rather than reading a wall of copy behind it. Every
 * line here is still spoken-word quality: it must survive being said aloud
 * to a CTO. No presenter mechanics leak in.
 */
import { STACK_VARIANTS, type TourOpener } from "./stack";
import { AWS_SKIPPED_CHAPTERS } from "./aws-room";
import { VERCEL_SKIPPED_CHAPTERS } from "./rooms";
import type { TourChapter } from "./types";
import type { Locale } from "@/lib/tour/i18n/locale";
import { localizeChapters } from "./localize";

export const TOUR_CHAPTERS: TourChapter[] = [
  {
    slug: "whats-supabase",
    title: "Every app needs a handful of things behind it",
    // Counts services to wire rather than vendors, and names no product to
    // buy, so the argument survives "we're all-in on AWS".
    lede: "Six services to wire up, each with its own console and someone who has to know it.",
    proof: "stack-build",
    stack: "platform",
    steps: STACK_VARIANTS.platform.steps,
    explainId: "tour-stack",
  },
  {
    slug: "database",
    title: "Your database is the API",
    lede: "One CREATE TABLE. Count what exists the moment it lands.",
    product: "database",
    proof: "table",
    explainId: "tour-table",
  },
  {
    slug: "auth",
    title: "Identity is a row away",
    lede: "Two customers, one policy. Sign in as the other one and watch the rows follow the token.",
    product: "auth",
    proof: "auth-jwt",
    explainId: "tour-jwt",
  },
  {
    slug: "auth-rows",
    title: "Same table, different rows",
    lede: "Three people select from one notes table. The policy decides what each gets back.",
    product: "auth",
    proof: "auth-select",
    explainId: "tour-jwt",
  },
  {
    slug: "storage",
    title: "Files under the same rules",
    lede: "Drop a file in and watch two things happen: a signed URL renders it back, and a new row appears in storage.objects.",
    product: "storage",
    proof: "storage",
    explainId: "tour-storage",
  },
  {
    slug: "functions",
    title: "Your integration tier, next to the data",
    lede: "The browser can't hold your API keys or your CRM credentials. This function can: secrets stay server-side, and the result lands in Postgres.",
    product: "edge-functions",
    proof: "functions",
    explainId: "tour-enrich",
  },
  {
    slug: "realtime",
    title: "Two people, one state",
    lede: "Both panes hold a live websocket to the same channel. Drag an order in Dana's pane; it moves in Mira's before your cursor settles.",
    product: "realtime",
    proof: "realtime",
    steps: 2,
    explainId: "tour-presence",
  },
  {
    slug: "vector",
    title: "Search that understands meaning",
    lede: "Read the query aloud, then read the winning result. They share no words — that is the whole demonstration.",
    product: "vector",
    proof: "vector",
    explainId: "tour-vector",
  },
  {
    slug: "platform",
    title: "This presentation is a Supabase app",
    lede: "Everything you've watched for the last twenty minutes has been running on the platform it describes.",
    proof: "studio",
    explainId: "tour-studio",
  },
  {
    slug: "composition",
    title: "Six products, one database",
    lede: "Let's assemble everything you've seen into a single request.",
    proof: "diagram",
    explainId: "tour-composition",
  },
  {
    slug: "opener",
    title: "Supabase by the numbers",
    lede: "Weekend projects and public companies run on the same open-source core.",
    proof: "stats",
    explainId: "tour-stats",
  },
  {
    slug: "customers",
    title: "Who builds on Supabase",
    lede: "Weekend projects and public companies run on the same open-source core.",
    proof: "customers",
    explainId: "tour-stats",
  },
];

/**
 * The opener for a room that already ships on Vercel. Same slug as the
 * platform opener, so a ?chapters= link built from the notes picker works in
 * either room; only the argument differs (see VERCEL_ROWS in ./stack).
 */
const VERCEL_OPENER: TourChapter = {
  slug: "whats-supabase",
  title: "The backend for your Vercel app",
  lede: "Vercel runs the front end and the server code. Behind them sit five more services to wire, or one Supabase project.",
  proof: "stack-build",
  stack: "vercel",
  steps: STACK_VARIANTS.vercel.steps,
  explainId: "tour-stack",
};

/** The Vercel room's finale: the same diagram, with Vercel drawn in. */
const VERCEL_COMPOSITION: Partial<TourChapter> = {
  title: "Vercel in front, one database behind it",
  lede: "Let's assemble everything you've seen into a single request, from the app on Vercel down to Postgres.",
};

/**
 * The opener for the AWS room (re:Invent). Same slug and the same journey as
 * the platform opener: a front end, then the services behind it, one at a
 * time. AWS is named on the turn, beside the product it works with (see
 * AWS_PAIRS in ./stack).
 */
const AWS_OPENER: TourChapter = {
  slug: "whats-supabase",
  title: "Every app needs a handful of things behind it",
  lede: "Seven services to wire up, each with its own console and someone who has to know it.",
  proof: "stack-build",
  stack: "aws",
  steps: STACK_VARIANTS.aws.steps,
  explainId: "tour-stack",
};

/** The AWS room's finale: the same diagram, with Cognito and Lambda drawn in. */
const AWS_COMPOSITION: Partial<TourChapter> = {
  title: "Your app on AWS, one database behind it",
  lede: "Let's assemble everything you've seen into a single request, from your app on AWS down to Postgres.",
};

/**
 * The AWS room's Compute chapter, after Vector: Supabase Compute is in
 * private alpha (https://supabase.com/compute), so the chapter says so in its
 * badge and runs nothing live.
 */
const AWS_COMPUTE: TourChapter = {
  slug: "compute",
  title: "Agents and services, next to your data",
  lede: "Supabase Compute is in private alpha. It runs agent sandboxes and always-on services on one runtime, in the same region as your database.",
  product: "edge-functions",
  badge: "Compute",
  status: "private alpha",
  proof: "compute",
};

/**
 * The AWS room's Multigres chapter, after Compute. Multigres high availability
 * is in private alpha (supabase.com/blog/multigres-private-alpha); the proof
 * is a scripted failover the presenter steps through, not a live project, and
 * sharding is named as in development without being drawn (demo-taste §23).
 */
const AWS_MULTIGRES: TourChapter = {
  slug: "multigres",
  title: "Your database stays up when a zone goes down",
  lede: "Multigres is an open source operating system for Postgres, built by the team behind Vitess. Its high availability is in private alpha today.",
  product: "database",
  badge: "Multigres",
  status: "private alpha",
  proof: "multigres",
  steps: 3,
};

/**
 * The chapter list for a room. The Vercel room swaps the opener, drops Edge
 * Functions (Vercel Functions run that audience's server code, so the tour
 * does not argue for a second compute tier), and retitles the finale.
 */
export function tourChapters(opener: TourOpener, locale: Locale = "en"): TourChapter[] {
  return localizeChapters(roomChapters(opener), TOUR_CHAPTERS, opener, locale);
}

function roomChapters(opener: TourOpener): TourChapter[] {
  if (opener === "claude")
    return TOUR_CHAPTERS.map((c) =>
      c.slug === "whats-supabase"
        ? { ...c, stack: "claude", steps: STACK_VARIANTS.claude.steps }
        : c
    );
  if (opener === "aws")
    return TOUR_CHAPTERS.flatMap((c) => {
      // Booth visitors never sign in to the dashboard, so the chapter that
      // opens Studio on this project stays out (owner, 2026-11-30).
      if (AWS_SKIPPED_CHAPTERS.includes(c.slug)) return [];
      if (c.slug === AWS_OPENER.slug) return [AWS_OPENER];
      if (c.slug === "composition") return [{ ...c, ...AWS_COMPOSITION }];
      if (c.slug === "vector") return [c, AWS_COMPUTE, AWS_MULTIGRES];
      return [c];
    });
  if (opener !== "vercel") return TOUR_CHAPTERS;
  return TOUR_CHAPTERS.filter(
    (c) => !VERCEL_SKIPPED_CHAPTERS.includes(c.slug)
  ).map((c) => {
    if (c.slug === VERCEL_OPENER.slug) return VERCEL_OPENER;
    if (c.slug === "composition") return { ...c, ...VERCEL_COMPOSITION };
    return c;
  });
}
