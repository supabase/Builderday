/**
 * Platform-tour contracts. Chapters are data; the tour engine renders them
 * full-screen with arrow-key stepping. Every live proof is session-scoped
 * (see /api/tour/*): parallel presenters never collide, and reset cleans up.
 */
import type { SupabaseProduct } from "@/lib/tour/demo-types";
import type { TourOpener } from "./stack";

export type TourProof =
  | "stack-build" // what you assemble without Supabase, then the collapse
  | "stats" // opener: live counts from this project + editable facts row
  | "customers" // the logo wall: static marks from public/tour-logos
  | "table" // create session table -> REST, types, change feed, access check
  | "auth-jwt" // decode the current session's JWT claims
  | "auth-select" // people select from one notes table; the rows each gets back light up
  | "storage" // upload -> signed URL renders
  | "functions" // invoke enrich-note, show model result + secret + rail
  | "realtime" // presence + broadcast trail on a session channel
  | "vector" // semantic search over the active pack corpus
  | "studio" // lift the hood on THIS project
  | "compute" // Supabase Compute (private alpha): what it runs, no live call
  | "multigres" // Multigres (private alpha): scripted failover diagram, no live call
  | "diagram"; // composition finale (architecture-view engine)

export interface TourChapter {
  slug: string;
  title: string;
  /**
   * Presenter copy, not audience copy. The tour screen shows the title and
   * the live proof only, so the presenter says the lede instead of the room
   * reading it.
   */
  lede: string;
  product?: SupabaseProduct;
  /** The badge's text when it is not the product's own name ("Compute"). */
  badge?: string;
  /** A release status shown beside the badge ("private alpha"). */
  status?: string;
  proof: TourProof | null;
  /**
   * Sub-steps this chapter's proof advances through before → leaves it.
   * Lets one chapter build itself under the presenter's own arrow key
   * instead of splitting a single idea across several slides.
   */
  steps?: number;
  /** Which opening argument a stack-build chapter makes. */
  stack?: TourOpener;
  /** Explain-card id anchoring this chapter's proof region. */
  explainId?: string;
}

export interface TourFacts {
  developers: string;
  stars: string;
  headline: string;
  customers: string[];
  updated_at?: string;
}

/**
 * What the "Who builds on Supabase" opener draws: the facts row and each
 * reference customer's logo URL, keyed by brand slug.
 *
 * The tour page loads it on the server (lib/tour/opener-data.ts) so the
 * chapter paints complete the moment it opens. It used to come only from
 * /api/tour/stats, fetched on arrival, which also pages every auth user and
 * walks the ingest bucket for the closing chapter's counts: the opener waited
 * on all of that to show two numbers and a logo row.
 */
export interface OpenerData {
  facts: TourFacts | null;
  logos: Record<string, string>;
}

/**
 * Live counts for the tour's "the tables behind this presentation" beat.
 *
 * These are the TOUR instance's own tables. They used to be the RAG demo's
 * (documents, chunks, packs, conversations), which made sense when one project
 * held every demo and is nonsense per-instance: a tour instance has no corpus.
 * Counting another project's tables would also have been a lie in a beat whose
 * whole point is that the presentation reads its own database.
 */
export interface TourStats {
  users: number;
  sessions: number;
  enrichments: number;
  notes: number;
  storageObjects: number;
}
