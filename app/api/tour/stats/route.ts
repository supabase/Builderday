import { NextResponse } from "next/server";
import { createAdminClient, tourOn } from "@/lib/tour/server/supabase";
import { listCustomerLogos } from "@/lib/tour/opener-data";
import type { TourFacts, TourStats } from "@/lib/tour/types";

export const dynamic = "force-dynamic";

/**
 * Tour opener: live counts from THIS project plus the presenter-editable
 * facts row (tour.content). Service client — head-only exact counts.
 */

/* The numbers are open to anyone (the slide reads them, and a phone in the room may too), so one answer is kept for
   30 seconds, here and at the CDN: a burst of calls costs the tour project one read, not one each. */
const KEEP_MS = 30_000;
let kept: { at: number; body: unknown } | null = null;
const cacheHeaders = { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" };

export async function GET() {
  if (!tourOn()) return NextResponse.json({ error: "The platform tour project is not configured on this server." }, { status: 404 });
  if (kept && Date.now() - kept.at < KEEP_MS) return NextResponse.json(kept.body, { headers: cacheHeaders });
  const admin = await createAdminClient();

  // Bounded storage-object count: top-level prefixes of the ingest bucket,
  // then one page of files per prefix. Cheap, and honest at demo scale.
  const countStorageObjects = async () => {
    try {
      const { data: top } = await admin.storage.from("ingest").list("", {
        limit: 50,
      });
      let files = 0;
      for (const entry of top ?? []) {
        if (entry.id) {
          files += 1; // a file at the root
          continue;
        }
        const { data: inner } = await admin.storage
          .from("ingest")
          .list(entry.name, { limit: 100 });
        files += (inner ?? []).filter((f) => f.id).length;
      }
      return files;
    } catch {
      return 0;
    }
  };

  const countOf = async (schema: string | null, table: string) => {
    const from = schema ? admin.schema(schema).from(table) : admin.from(table);
    const { count, error } = await from.select("*", {
      count: "exact",
      head: true,
    });
    if (error) throw new Error(`count ${table} failed: ${error.message}`);
    return count ?? 0;
  };

  // Auth user total: page through listUsers and filter out anonymous
  // sessions (guests from the /join QR aren't "users" for this stat).
  // Falls back to counting public.profiles if the API errors on page 1.
  const countUsers = async () => {
    const perPage = 200;
    let page = 1;
    let total = 0;
    for (;;) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error || !data) {
        if (page === 1) return countOf(null, "profiles");
        break;
      }
      const users = data.users ?? [];
      total += users.filter((u) => !u.is_anonymous).length;
      if (users.length < perPage) break;
      page += 1;
    }
    return total;
  };

  // The opener's logos ride along for offline recordings and old clients; the
  // page now server-renders them (lib/tour/opener-data.ts). Started before the
  // counts so it never adds to their wait.
  const logosPending = listCustomerLogos(admin);

  try {
  // <explain:tour-stats-api>
  // Live counts straight from this project: the presentation reads its
  // own database over the same APIs it demos.
    const [users, sessions, enrichments, notes, storageObjects, factsRow] =
      await Promise.all([
        countUsers(),
        countOf("tour", "sessions"),
        countOf("tour", "enrichments"),
        countOf("tour", "notes_fallback"),
        countStorageObjects(),
        admin
          .schema("tour")
          .from("content")
          .select("facts")
          .eq("id", "default")
          .maybeSingle(),
      ]);

    const stats: TourStats = {
      users,
      sessions,
      enrichments,
      notes,
      storageObjects,
    };
    const facts = (factsRow.data?.facts as TourFacts | undefined) ?? null;
  // </explain:tour-stats-api>
    const logos = await logosPending;
    kept = { at: Date.now(), body: { stats, facts, logos } };
    return NextResponse.json(kept.body, { headers: cacheHeaders });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
