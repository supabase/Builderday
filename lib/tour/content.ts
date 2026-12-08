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
import { STACK_VARIANTS } from "./stack";
import type { TourChapter } from "./types";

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
