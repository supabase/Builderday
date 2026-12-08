/**
 * The tour's fictional world, in one place.
 *
 * The platform tour is `packAware: false` — it tells Supabase's story, not a
 * vertical's, so there is no pack to drive its cast, files, or corpus. Those
 * used to live as literals scattered across `proofs.tsx`, which is how the
 * world drifted: three chapters shared a freight-logistics setting while the
 * vector chapter searched Supabase's own documentation. A room notices.
 *
 * Everything the audience can name — the retailer, the people, the products,
 * the files, the ops notes, the tuned search query — is declared here. A
 * second world (freight, say) is a second module plus a `DemoSetting`, not a
 * refactor. We deliberately ship one: each extra world costs a corpus to
 * re-embed per instance, images to author, and a rehearsal, and the
 * unrehearsed world is the one that breaks on stage.
 *
 * Why retail. Two chapters have payoffs that are pictures rather than prose —
 * Storage renders an uploaded object back through a signed URL, and Vector
 * ranks results — and retail is the only setting where those are inherently
 * legible from the back of a room. It also yields the strongest possible
 * semantic-search query: intent-shaped, one line, zero keyword overlap.
 */

import type { Locale } from "@/lib/tour/i18n/locale";
import {
  JA_BRAND_WHAT,
  JA_CAST_TITLES,
  JA_OPS_NOTE_GLOSSES,
  JA_ORDER_STATUS,
  JA_PRODUCT_BLURBS,
  JA_VECTOR_QUERY_GLOSS,
} from "./ja/world";

export interface WorldCastMember {
  key: string;
  email: string;
  displayName: string;
  title: string;
}

export interface WorldProduct {
  sku: string;
  name: string;
  /** Filename in supabase/seed/tour/catalog and in the session bucket. */
  image: string;
  blurb: string;
}

export interface WorldDesktopFile {
  name: string;
  label: string;
  /** Seeded position on the desktop surface, in percent. */
  x: number;
  y: number;
}

export const WORLD_BRAND = {
  name: "Kestrel Supply Co.",
  what: "outdoor gear, direct to customer",
} as const;

/**
 * The tour's cast. Dana and Mira were already the Realtime chapter's
 * hardcoded pane names; promoting them here lets the Auth chapter flip
 * between the same two people, so the room tracks two names across the tour
 * instead of meeting four strangers.
 *
 * Two peers, deliberately — not a shopper and a manager. Peers keep one
 * policy (`customer_id = auth.uid()`), so the flip proves identity scoping
 * and nothing else. A role branch is `enterprise-security`'s beat, and
 * putting it here would argue two things in a two-minute chapter.
 *
 * Separate from `lib/personas.ts`: Alice the Compliance Admin and Bob the
 * Field Agent belong to the pack-aware demos and have no business in a
 * shopping cart.
 */
export const WORLD_CAST: WorldCastMember[] = [
  {
    key: "dana",
    email: "dana@kestrel.explain.internal",
    displayName: "Dana Whitfield",
    title: "customer in Portland, OR",
  },
  {
    key: "mira",
    email: "mira@kestrel.explain.internal",
    displayName: "Mira Sandoval",
    title: "customer in Boulder, CO",
  },
];

export function getCastMember(key: string): WorldCastMember | undefined {
  return WORLD_CAST.find((c) => c.key === key);
}

/**
 * The catalog. Seeded into the tour's storage bucket, referenced by
 * `tour.orders`, and described by the corpus the vector chapter searches —
 * one set of products behind three chapters, so a name on screen in one
 * chapter is recognisable in the next.
 */
export const WORLD_CATALOG: WorldProduct[] = [
  {
    sku: "KS-1042",
    name: "Trail Flask 750ml",
    image: "trail-flask-750.svg",
    blurb: "Double-wall vacuum flask, 24-hour thermal retention.",
  },
  {
    sku: "KS-2210",
    name: "Ridgeline Shell",
    image: "ridgeline-shell.svg",
    blurb: "Three-layer waterproof shell, fully seam-sealed.",
  },
  {
    sku: "KS-3308",
    name: "Summit Pack 40L",
    image: "summit-pack-40l.svg",
    blurb: "Forty-litre alpine pack with a floating lid.",
  },
  {
    sku: "KS-4165",
    name: "Basecamp Lantern",
    image: "basecamp-lantern.svg",
    blurb: "Rechargeable 600-lumen lantern, 40-hour runtime.",
  },
  {
    sku: "KS-5501",
    name: "Switchback Runners",
    image: "switchback-runners.svg",
    blurb: "Aggressive-lug trail runners for loose ground.",
  },
  {
    sku: "KS-6720",
    name: "Alpenglow Bag −7°",
    image: "alpenglow-bag.svg",
    blurb: "Down sleeping bag rated to minus seven Celsius.",
  },
  // Appended, never inserted: order refs cycle this list in seed order, so
  // splicing anything above here would silently relabel the board tiles.
  //
  // These three exist for the vector chapter. With six products, a top-3 over
  // the whole catalog had to return two unrelated items — a sleeping bag came
  // second for a query about keeping a drink cool, which reads as a search
  // that does not understand the domain. The fix is depth in the neighbourhood
  // the query lands in, not a cleverer query: a real catalog has many things
  // near each other, and the ranking is only legible when the runners-up are
  // plausible.
  {
    sku: "KS-1108",
    name: "Camp Mug 350ml",
    image: "camp-mug-350.svg",
    blurb: "Vacuum-insulated mug with a spill-resistant lid.",
  },
  {
    sku: "KS-1215",
    name: "Stillwater Cooler 12L",
    image: "stillwater-cooler-12l.svg",
    blurb: "Soft-sided cooler, 36-hour ice retention.",
  },
  {
    sku: "KS-1330",
    name: "Trailhead Sleeve",
    image: "trailhead-sleeve.svg",
    blurb: "Insulated carrier sized to the 750ml flask.",
  },
];

/** The Storage chapter's pictures: NASA photographs (public domain, images.nasa.gov), in public/tour-space/.
 *  Builder Day's own choice over the console's drawn product shots; the rest of the tour keeps the retail catalog. */
export const WORLD_SPACE_DIR = "/tour-space";

/** The three pictures seeded into every session's bucket folder (from tour/catalog/, where tour:seed puts them). */
export const WORLD_SEEDED_OBJECTS: { image: string }[] = [
  { image: "blue-marble.jpg" }, // Apollo 17, as17-148-22727
  { image: "saturn.jpg" }, // Cassini, PIA08329
  { image: "pillars-of-creation.jpg" }, // Hubble, GSFC_20171208_Archive_e000842
];

/**
 * The desktop files the presenter drags into the bucket — new product shots
 * that are not in the catalog folder yet, so dropping one genuinely adds a
 * row the `storage.objects` panel did not already have.
 */
export const WORLD_DESKTOP_FILES: WorldDesktopFile[] = [
  { name: "earthrise.jpg", label: "earthrise", x: 6, y: 14 }, // Apollo 8, as08-14-2383
  { name: "moonwalk.jpg", label: "moonwalk", x: 24, y: 52 }, // Apollo 11, as11-40-5903
  { name: "crab-nebula.jpg", label: "crab-nebula", x: 40, y: 8 }, // Hubble, PIA03606
];

/**
 * The Edge Functions chapter's input. Customer-service messages, because the
 * integration tier's real job is routing unstructured text into systems of
 * record — and because every retailer in the room has this queue.
 */
export const WORLD_OPS_NOTES = [
  '"Order KS-1042 arrived with a dented lid. Customer wants a replacement before the 14th, not a refund."',
  '"Sizing question on the Ridgeline Shell — between a medium and a large, and the size guide is ambiguous."',
  '"Wholesale enquiry: 400 units of the Summit Pack for a university outdoor programme, delivered in two drops."',
];

/**
 * The Realtime chapter's board: orders moving across fulfilment lanes.
 * Labels only — the tiles are drawn, not imported.
 */
export const WORLD_BOARD_TILES = [
  { id: "A-2000", product: "Trail Flask", status: "picking", x: 12, y: 22 },
  { id: "A-2001", product: "Ridgeline Shell", status: "packed", x: 34, y: 56 },
  { id: "A-2002", product: "Summit Pack", status: "shipped", x: 66, y: 18 },
];

/**
 * Seeded order refs run A-2000 upward, products cycle the catalog, and status
 * cycles picking / packed / shipped — so the three board tiles above name
 * rows that genuinely exist in tour.orders rather than decorating the pane
 * with invented ones.
 */
export const WORLD_ORDER_REF_BASE = 2000;
export const WORLD_ORDER_STATUSES = ["picking", "packed", "shipped"] as const;

/**
 * The vector chapter's default query, hand-tuned so it shares no keyword with
 * the document that should win. The corpus says "double-wall vacuum" and
 * "thermal retention"; the query says "keep drinks cold on a hike". Nothing
 * overlaps, so a correct result cannot be explained by keyword matching and
 * the room does not have to take the presenter's word for it.
 *
 * This is craft, not configuration — which is the main reason the tour ships
 * one world rather than a switch.
 */
export const WORLD_VECTOR_QUERY = "something to keep drinks cold on a hike";

/**
 * The rest of the customer base. They never appear by name on screen — they
 * exist so the Auth chapter's denominator is a real count of rows that really
 * belong to somebody else, rather than a number typed into the UI.
 */
export const WORLD_OTHER_CUSTOMERS: WorldCastMember[] = [
  { key: "arlo", email: "arlo@kestrel.explain.internal", displayName: "Arlo Beckett", title: "Customer" },
  { key: "nina", email: "nina@kestrel.explain.internal", displayName: "Nina Okafor", title: "Customer" },
  { key: "theo", email: "theo@kestrel.explain.internal", displayName: "Theo Lindqvist", title: "Customer" },
  { key: "rosa", email: "rosa@kestrel.explain.internal", displayName: "Rosa Villalobos", title: "Customer" },
];

/**
 * How the seeded orders are distributed. Dana's four and Mira's nine are the
 * two numbers the room actually reads, so they are fixed here rather than
 * left to a random split — the flip has to change the count visibly, and four
 * to nine reads at a glance where four to five would not.
 */
export const WORLD_ORDER_PLAN: { email: string; count: number }[] = [
  { email: WORLD_CAST[0].email, count: 4 },
  { email: WORLD_CAST[1].email, count: 9 },
  { email: WORLD_OTHER_CUSTOMERS[0].email, count: 14 },
  { email: WORLD_OTHER_CUSTOMERS[1].email, count: 12 },
  { email: WORLD_OTHER_CUSTOMERS[2].email, count: 13 },
  { email: WORLD_OTHER_CUSTOMERS[3].email, count: 9 },
];

export const WORLD_ORDER_TOTAL = WORLD_ORDER_PLAN.reduce((n, p) => n + p.count, 0);

/** Where the catalog masters live in the private bucket before a session copies them. */
export const WORLD_CATALOG_PREFIX = "tour/catalog";

/**
 * The world as one locale displays it. Only on-screen text changes: every
 * value the database stores or matches (emails, SKUs, file names, product
 * names, status values) stays English, so a lookup falls back to what it was
 * given. The glosses are null in English, where there is nothing to gloss.
 */
export interface WorldDisplay {
  brandWhat: string;
  castTitle: (key: string, fallback: string) => string;
  productBlurb: (sku: string) => string | undefined;
  orderStatus: (status: string) => string;
  /** A translation shown beside `WORLD_OPS_NOTES[i]`, which is still what gets sent. */
  opsNoteGloss: (index: number) => string | null;
  /** A translation shown beside `WORLD_VECTOR_QUERY`, which is still what gets searched. */
  vectorQueryGloss: string | null;
}

const WORLD_DISPLAY_EN: WorldDisplay = {
  brandWhat: WORLD_BRAND.what,
  castTitle: (_key, fallback) => fallback,
  productBlurb: (sku) => WORLD_CATALOG.find((p) => p.sku === sku)?.blurb,
  orderStatus: (status) => status,
  opsNoteGloss: () => null,
  vectorQueryGloss: null,
};

const WORLD_DISPLAY_JA: WorldDisplay = {
  brandWhat: JA_BRAND_WHAT,
  castTitle: (key, fallback) => JA_CAST_TITLES[key] ?? fallback,
  productBlurb: (sku) => JA_PRODUCT_BLURBS[sku] ?? WORLD_DISPLAY_EN.productBlurb(sku),
  orderStatus: (status) => JA_ORDER_STATUS[status] ?? status,
  opsNoteGloss: (index) => JA_OPS_NOTE_GLOSSES[index] ?? null,
  vectorQueryGloss: JA_VECTOR_QUERY_GLOSS,
};

export function worldFor(locale: Locale): WorldDisplay {
  return locale === "ja" ? WORLD_DISPLAY_JA : WORLD_DISPLAY_EN;
}
