import { NextResponse } from "next/server";
import { createClient } from "@/lib/tour/server/supabase";
import { requirePresenter } from "@/lib/tour/server/guard";
import { embedQuery } from "@/lib/tour/server/embeddings";
import { WORLD_CATALOG } from "@/lib/tour/world";

/**
 * The Vector chapter's live proof: one semantic query over the tour's own
 * corpus — the retail world's product knowledge.
 *
 * This used to call rag.hybrid_search, which meant the tour demonstrated the
 * RAG demo's corpus. That only worked while one project held every demo; a tour
 * instance has no rag schema.
 *
 * Its replacement searched material about Supabase itself, which was worse than
 * merely off-world: the chapter immediately after this one asks the room to
 * believe that the presentation IS a Supabase app, and a corpus of Supabase
 * documentation makes the semantic-search beat read as a canned self-demo
 * right before that ask. It now searches the same catalog the storage, auth,
 * and realtime chapters have been showing.
 *
 * SECURITY INVOKER on the RPC, and the client is the caller's session, so RLS
 * applies here exactly as it does in the flagship demo.
 */
export async function POST(req: Request) {
  const { query }: { query: string } = await req.json();
  if (!query?.trim()) {
    return NextResponse.json({ error: "query required" }, { status: 400 });
  }

  // A host of the wall's city, as every tour route checks. (The console asked for the presenter's own session on
  // the instance; here the client is the service role, which has no user.)
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }
  if (!process.env.AI_GATEWAY_API_KEY) {
    return NextResponse.json(
      { error: "AI_GATEWAY_API_KEY is not set on this server, so the query cannot be embedded." },
      { status: 503 }
    );
  }

  const client = await createClient();
  const embedding = await embedQuery(query);

  // <explain:tour-vector>
  // Semantic and keyword retrieval in one SQL function, fused with reciprocal
  // rank fusion — the same shape the RAG demo uses, over this instance's own
  // corpus. No pack to scope to: an instance has exactly one.
  const started = performance.now();
  // Ask for more than we show, so near-duplicates can be dropped rather than
  // padded around. Several chunks of one document are all "about" the same
  // product, and three rows carrying the same title reads as a search with
  // nothing to say.
  const { data, error } = await client.schema("tour").rpc("hybrid_search", {
    query_text: query,
    query_embedding: JSON.stringify(embedding),
    match_count: 9,
  });
  const latencyMs = Math.round(performance.now() - started);
  // </explain:tour-vector>

  if (error) {
    return NextResponse.json(
      { error: `hybrid_search failed: ${error.message}` },
      { status: 500 }
    );
  }

  const rows = (data ?? []) as {
    doc_title: string;
    content: string;
    score: number;
    similarity: number | null;
  }[];

  // The catalog entry a chunk is about, resolved from the SKU the chunk
  // itself names. Nothing is inferred: if the matched text does not mention a
  // product, the result renders without one rather than guessing.
  const productFor = (content: string) =>
    WORLD_CATALOG.find((p) => content.includes(p.sku)) ?? null;

  // One row per product (or per document, when a chunk names no product),
  // best rank wins. Rows arrive in RRF order, so first-seen is best-seen.
  const seen = new Set<string>();
  const results = [];
  for (const r of rows) {
    const product = productFor(r.content);
    const key = product?.sku ?? r.doc_title;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      doc: r.doc_title,
      // RRF decides the order; similarity is what the room can read. The raw
      // fusion score was on screen before and told nobody anything — with a
      // corpus this size every value landed within a rounding error of every
      // other, which reads as "the search cannot tell these apart".
      similarity: r.similarity === null ? null : Math.round(r.similarity * 100),
      preview: r.content.slice(0, 180).replace(/\s+/g, " "),
      product: product
        ? { sku: product.sku, name: product.name, image: product.image }
        : null,
    });
    if (results.length === 3) break;
  }

  return NextResponse.json({ latencyMs, results }, { headers: { "x-tour-call": "POST /rest/v1/rpc/hybrid_search", "x-tour-rows": String(results.length) } });
}
