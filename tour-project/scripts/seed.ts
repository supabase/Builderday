/**
 * Seeds every surface of the Platform Tour that is data rather than schema:
 * the facts row, the reference-customer logos, the retail world's customers
 * and orders, the catalog masters in the storage bucket, and the corpus the
 * vector chapter searches.
 *
 *   npm run tour:seed   (Builder Day: the tour project named by TOUR_SUPABASE_URL)
 *
 * Both were only ever written through the admin UI (api/admin/tour-facts and
 * api/admin/customer-logo), so they existed in exactly one live project and
 * nowhere in the repo. Losing that project would have lost every tour fact and
 * every logo with no way back — a gap in the "rebuild from a migration and a
 * seed script in one command" property the rest of the console has.
 *
 * Idempotent, like every seeder here: upsert the facts row, and upload each
 * logo with upsert so re-running replaces rather than duplicates.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { chunkMarkdown } from "./chunking";
import { embedChunks } from "@/lib/tour/server/embeddings";
import {
  WORLD_CAST,
  WORLD_CATALOG,
  WORLD_CATALOG_PREFIX,
  WORLD_SEEDED_OBJECTS,
  WORLD_ORDER_PLAN,
  WORLD_ORDER_REF_BASE,
  WORLD_ORDER_STATUSES,
  WORLD_OTHER_CUSTOMERS,
} from "@/lib/tour/world";

const SEED_DIR = join(import.meta.dirname, "..", "seed");
const FACTS_FILE = join(SEED_DIR, "facts.json");
const CORPUS_DIR = join(SEED_DIR, "corpus");
const LOGO_DIR = join(SEED_DIR, "branding", "customers");
const CATALOG_DIR = join(import.meta.dirname, "..", "..", "public", "tour-catalog");
const SPACE_DIR = join(import.meta.dirname, "..", "..", "public", "tour-space");

const MIME: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/* Create the user, or find and re-password an existing one (the console's scripts/seed-users.ts ensureUser). */
async function ensureUser(admin: SupabaseClient, email: string, password: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (!error && data.user) return data.user.id;
  for (let page = 1; page <= 20; page++) {
    const { data: pageData, error: listError } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (listError) throw new Error(`listUsers failed: ${listError.message}`);
    const found = pageData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (found) {
      const { error: updateError } = await admin.auth.admin.updateUserById(found.id, { password });
      if (updateError) throw new Error(`could not reset the password for ${email}: ${updateError.message}`);
      return found.id;
    }
    if (pageData.users.length < 200) break;
  }
  throw new Error(`could not create or find ${email}: ${error?.message}`);
}

/* Refuse Builder Day's own project: this seeds retail customers, orders and a corpus, which belong only in the
   tour's separate project. */
function assertTourProject(url: string): void {
  const norm = (u: string) => u.replace(/\/+$/, "").toLowerCase();
  const bd = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (bd && norm(bd) === norm(url)) {
    throw new Error("TOUR_SUPABASE_URL is Builder Day's own project. The tour needs its own: see tour-project/README.md.");
  }
  console.log(`target: ${url}`);
}

async function main(): Promise<void> {
  const url = requireEnv("TOUR_SUPABASE_URL");
  assertTourProject(url);

  const admin = createSupabaseClient(url, requireEnv("TOUR_SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Tour facts. Single row, id 'default' — the shape api/admin/tour-facts
  //    writes and api/tour/stats reads.
  const facts = JSON.parse(readFileSync(FACTS_FILE, "utf8")) as unknown;
  const { error: factsError } = await admin
    .schema("tour")
    .from("content")
    .upsert({ id: "default", facts }, { onConflict: "id" });
  if (factsError) {
    throw new Error(`tour.content upsert failed: ${factsError.message}`);
  }
  console.log("seeded tour.content (id=default)");

  // 2. Reference-customer logos into the public branding bucket. BrandChip
  //    probes svg → png → webp from the base path, so the extension on disk is
  //    the extension that must land in storage.
  const files = readdirSync(LOGO_DIR).filter((f) => MIME[extname(f)]);
  let uploaded = 0;
  for (const file of files) {
    const contentType = MIME[extname(file)];
    const { error } = await admin.storage
      .from("branding")
      .upload(`customers/${file}`, readFileSync(join(LOGO_DIR, file)), {
        contentType,
        upsert: true,
      });
    if (error) {
      throw new Error(`logo upload failed for ${file}: ${error.message}`);
    }
    uploaded += 1;
  }
  console.log(`seeded ${uploaded} customer logos into the branding bucket`);

  // 3. The retail world's customers. Every order below belongs to a real
  //    auth user, because the Auth chapter's whole claim is that identity is
  //    a row away — a fake customer_id would make the join a fiction.
  const personaPassword = requireEnv("TOUR_PERSONA_PASSWORD");
  const customerIds = new Map<string, string>();
  for (const person of [...WORLD_CAST, ...WORLD_OTHER_CUSTOMERS]) {
    const id = await ensureUser(admin, person.email, personaPassword);
    customerIds.set(person.email, id);
  }
  console.log(`ensured ${customerIds.size} retail customers`);

  // 3b. The second Auth slide's notes. Its migration adds them only for people who already exist, so a project
  //     migrated before this seed made the people has none: add them here, once.
  const NOTES: [string, string][] = [
    ["Book the venue", "dana"], ["Order coffee", "dana"], ["Print badges", "dana"],
    ["Test the wifi", "mira"], ["Charge the mics", "mira"],
    ["Draft the run of show", "theo"], ["Payroll for March", "rosa"],
  ];
  const { count: noteCount, error: noteCountError } = await admin
    .schema("tour").from("team_notes").select("id", { count: "exact", head: true });
  if (noteCountError) throw new Error(`team_notes count failed: ${noteCountError.message}`);
  if (!noteCount) {
    const owner = (who: string) => {
      const id = customerIds.get(`${who}@kestrel.explain.internal`);
      if (!id) throw new Error(`no person ${who} for the team notes`);
      return id;
    };
    const { error: notesError } = await admin.schema("tour").from("team_notes")
      .insert(NOTES.map(([title, who]) => ({ title, owner: owner(who) })));
    if (notesError) throw new Error(`team_notes insert failed: ${notesError.message}`);
    console.log(`seeded ${NOTES.length} team notes`);
  }

  // 4. Orders. Deleted and rebuilt rather than upserted: the counts the room
  //    reads (Dana's four, Mira's nine, sixty-one in the table) are the point,
  //    and an accumulating seed would drift them on every re-run.
  await admin.schema("tour").from("orders").delete().neq("id", 0);
  const orderRows: Record<string, unknown>[] = [];
  let n = 0;
  for (const plan of WORLD_ORDER_PLAN) {
    const customerId = customerIds.get(plan.email);
    if (!customerId) throw new Error(`no customer id for ${plan.email}`);
    for (let i = 0; i < plan.count; i++) {
      const product = WORLD_CATALOG[n % WORLD_CATALOG.length];
      orderRows.push({
        order_ref: `A-${WORLD_ORDER_REF_BASE + n}`,
        customer_id: customerId,
        sku: product.sku,
        product: product.name,
        image: product.image,
        status: WORLD_ORDER_STATUSES[n % WORLD_ORDER_STATUSES.length],
        total_cents: 4900 + ((n * 1300) % 21000),
        // Deterministic, descending into the past — no Math.random, so two
        // instances seeded from this script show the same board.
        placed_at: new Date(Date.UTC(2026, 7, 24) - n * 3_600_000).toISOString(),
      });
      n += 1;
    }
  }
  const { error: ordersError } = await admin
    .schema("tour")
    .from("orders")
    .insert(orderRows);
  if (ordersError) {
    throw new Error(`orders insert failed: ${ordersError.message}`);
  }
  console.log(`seeded ${orderRows.length} orders across ${WORLD_ORDER_PLAN.length} customers`);

  // 5. Catalog masters. Every tour session copies these into its own bucket
  //    folder, so the Storage chapter opens on a bucket that already has
  //    objects in it and the dropped file is visibly the newest row.
  let catalogUploaded = 0;
  for (const product of WORLD_CATALOG) {
    const bytes = readFileSync(join(CATALOG_DIR, product.image));
    const { error } = await admin.storage
      .from("ingest")
      .upload(`${WORLD_CATALOG_PREFIX}/${product.image}`, bytes, {
        contentType: MIME[extname(product.image)] ?? "image/svg+xml",
        upsert: true,
      });
    if (error) {
      throw new Error(`catalog upload failed for ${product.image}: ${error.message}`);
    }
    catalogUploaded += 1;
  }
  // The Storage chapter's own pictures (NASA photographs), which every session copies into its bucket folder.
  for (const { image } of WORLD_SEEDED_OBJECTS) {
    const { error } = await admin.storage
      .from("ingest")
      .upload(`${WORLD_CATALOG_PREFIX}/${image}`, readFileSync(join(SPACE_DIR, image)), {
        contentType: MIME[extname(image)] ?? "image/jpeg",
        upsert: true,
      });
    if (error) throw new Error(`space picture upload failed for ${image}: ${error.message}`);
    catalogUploaded += 1;
  }
  console.log(`seeded ${catalogUploaded} catalog masters into ${WORLD_CATALOG_PREFIX}/`);

  // 6. The vector chapter's corpus — the retail world's product knowledge.
  //    It used to be material about Supabase itself, which broke the world in
  //    the one chapter before the tour asks the room to believe the platform
  //    claim. Delete and reinsert per document so re-running is deterministic
  //    rather than accumulating chunks (rows cascade from tour.documents).
  const docs = readdirSync(CORPUS_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort();

  // Reconcile first: drop any document whose markdown no longer exists.
  // Deleting per-slug below only cleans up files that are still on disk, so a
  // renamed or removed document survives every future re-seed — which is how
  // the Supabase-era corpus outlived its own replacement and kept answering
  // the retail chapter's query. Chunks cascade from documents.
  const liveSlugs = docs.map((f) => f.replace(/\.md$/, ""));
  const { data: existing } = await admin
    .schema("tour")
    .from("documents")
    .select("slug");
  const stale = (existing ?? [])
    .map((r) => (r as { slug: string }).slug)
    .filter((slug) => !liveSlugs.includes(slug));
  if (stale.length > 0) {
    const { error: staleError } = await admin
      .schema("tour")
      .from("documents")
      .delete()
      .in("slug", stale);
    if (staleError) {
      throw new Error(`stale document cleanup failed: ${staleError.message}`);
    }
    console.log(`  - removed ${stale.length} stale document(s): ${stale.join(", ")}`);
  }

  let chunkTotal = 0;
  for (const file of docs) {
    const raw = readFileSync(join(CORPUS_DIR, file), "utf8");
    const title = raw.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? file;
    const slug = file.replace(/\.md$/, "");

    await admin.schema("tour").from("documents").delete().eq("slug", slug);
    const { data: doc, error: docError } = await admin
      .schema("tour")
      .from("documents")
      .insert({ title, slug })
      .select("id")
      .single();
    if (docError || !doc) {
      throw new Error(`document insert failed for ${file}: ${docError?.message}`);
    }

    const chunks = chunkMarkdown(raw);
    // Without a gateway key the chunks still land, so full-text search works
    // and the beat degrades to keyword-only rather than to nothing.
    const embeddings = process.env.AI_GATEWAY_API_KEY
      ? await embedChunks(chunks)
      : chunks.map(() => null);

    const { error: chunkError } = await admin
      .schema("tour")
      .from("chunks")
      .insert(
        chunks.map((content, i) => ({
          document_id: doc.id,
          chunk_index: i,
          content,
          embedding: embeddings[i] ? JSON.stringify(embeddings[i]) : null,
        }))
      );
    if (chunkError) {
      throw new Error(`chunk insert failed for ${file}: ${chunkError.message}`);
    }
    chunkTotal += chunks.length;
    console.log(`  + ${file} — ${chunks.length} chunks`);
  }
  console.log(
    `seeded ${docs.length} corpus documents, ${chunkTotal} chunks (embeddings ${
      process.env.AI_GATEWAY_API_KEY ? "on" : "off"
    })`
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
