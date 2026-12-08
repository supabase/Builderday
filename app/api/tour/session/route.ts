import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/tour/server/supabase";
import { createAdminClient } from "@/lib/tour/server/supabase";
import { requirePresenter } from "@/lib/tour/server/guard";
import { generateSessionSlug, SESSION_SLUG_PATTERN } from "@/lib/tour/session";
import { removeStoragePrefix } from "@/lib/tour/storage";
import { WORLD_CATALOG_PREFIX, WORLD_SEEDED_OBJECTS } from "@/lib/tour/world";

/**
 * Tour session registry. Presenter-only.
 *
 * POST            → mint an 8-char slug, register it in tour.sessions, and
 *                   copy the catalog masters into the session's bucket folder
 *                   so the Storage chapter opens on a bucket that already has
 *                   objects in it.
 * DELETE { slug } → tear the session down (rpc tour.cleanup_session).
 *
 * Everything runs through the presenter's cookie session client — RLS and the
 * SECURITY DEFINER presenter checks in the tour functions are the enforcement,
 * not just this guard.
 */

export async function POST() {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  const supabase = await createClient();

  // Retry on the (astronomically unlikely) unique-slug collision.
  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = generateSessionSlug();
    const { error } = await supabase
      .schema("tour")
      .from("sessions")
      .insert({ slug, created_by: null });
    if (!error) {
      // Self-healing sweep: the normal cleanup fires from a pagehide
      // beacon, which a closed lid or killed tab never sends. Every new
      // session first expires stale registrations (dropping their
      // tables), then purges any tour/ storage folder that no longer
      // belongs to a live session. Best-effort by design.
      try {
        await supabase
          .schema("tour")
          .rpc("sweep_expired", { max_age: "120 minutes" });
        const { data: live } = await supabase
          .schema("tour")
          .from("sessions")
          .select("slug");
        // `catalog` is not a session — it holds the product masters every
        // session copies from, so the sweep must not treat it as an orphan.
        const liveSlugs = new Set([
          slug,
          "catalog",
          ...(live ?? []).map((r) => r.slug),
        ]);
        const admin = await createAdminClient();
        const { data: folders } = await admin.storage
          .from("ingest")
          .list("tour", { limit: 200 });
        for (const folder of folders ?? []) {
          if (!liveSlugs.has(folder.name)) {
            await removeStoragePrefix(admin, `tour/${folder.name}`);
          }
        }
      } catch {
        /* sweeping is hygiene, never a reason to fail the session */
      }

      // Seed the session's bucket folder from the catalog masters. Copy, not
      // re-upload: the bytes never leave the platform, and cleanup already
      // removes the whole tour/<slug>/ prefix, so the chapter stays
      // endlessly re-runnable. Best-effort — an empty bucket degrades the
      // panel to "no objects yet" rather than failing the tour.
      try {
        const admin = await createAdminClient();
        for (const product of WORLD_SEEDED_OBJECTS) {
          await admin.storage
            .from("ingest")
            .copy(
              `${WORLD_CATALOG_PREFIX}/${product.image}`,
              `tour/${slug}/${product.image}`
            );
        }
      } catch {
        /* the storage chapter degrades to an empty bucket, never a failure */
      }

      return NextResponse.json({ slug });
    }
    if (error.code !== "23505") {
      return NextResponse.json(
        { error: `Could not register the tour session: ${error.message}` },
        { status: 500 }
      );
    }
  }
  return NextResponse.json(
    { error: "Could not mint a unique session slug." },
    { status: 500 }
  );
}

const deleteSchema = z.object({
  slug: z
    .string()
    .regex(SESSION_SLUG_PATTERN, "slug must be 8 lowercase alphanumeric chars"),
});

export async function DELETE(request: Request) {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Expected { slug } — 8 lowercase alphanumeric characters." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { error } = await supabase
    .schema("tour")
    .rpc("cleanup_session", { session_slug: parsed.data.slug });
  if (error) {
    return NextResponse.json(
      { error: `Cleanup failed: ${error.message}` },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true, slug: parsed.data.slug });
}
