import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/tour/server/supabase";
import { createClient } from "@/lib/tour/server/supabase";
import { requirePresenter } from "@/lib/tour/server/guard";
import { stageRights } from "@/lib/stage/server";
import { backendOn } from "@/lib/server/env";
import { SESSION_SLUG_PATTERN } from "@/lib/tour/session";
import { removeStoragePrefix } from "@/lib/tour/storage";

/**
 * Tour cleanup. Presenter-only.
 *
 * POST { scope: 'session', slug } → drop tour.notes_<slug>, delete the
 *   registry row, remove storage under tour/<slug>/.
 * POST { scope: 'all' } → sweep EVERY registered session (max_age '0
 *   minutes') and purge the whole tour/ storage prefix.
 */

const bodySchema = z.discriminatedUnion("scope", [
  z.object({
    scope: z.literal("session"),
    slug: z
      .string()
      .regex(SESSION_SLUG_PATTERN, "slug must be 8 lowercase alphanumeric chars"),
  }),
  z.object({ scope: z.literal("all") }),
]);

export async function POST(request: Request) {
  const guard = await requirePresenter(request);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Expected { scope: 'session', slug } or { scope: 'all' }." },
      { status: 400 }
    );
  }

  /* "all" clears every city's running tour (the Americas present at nearly the same time on one tour project), so
     only a super admin may; a host clears their own session ("session") as before. The wall never sends "all". */
  if (parsed.data.scope === "all" && backendOn()) {
    const city = request.headers.get("x-tour-city") ?? new URL(request.url).searchParams.get("city") ?? "";
    if (!(await stageRights(city)).super) {
      return NextResponse.json({ error: "Only a super admin can clear every city's tour." }, { status: 403 });
    }
  }

  const supabase = await createClient();
  const admin = await createAdminClient();

  if (parsed.data.scope === "session") {
    const { slug } = parsed.data;
    const { error } = await supabase
      .schema("tour")
      .rpc("cleanup_session", { session_slug: slug });
    if (error) {
      return NextResponse.json(
        { error: `cleanup_session failed: ${error.message}` },
        { status: 500 }
      );
    }
    const { error: enrichErr } = await admin
      .schema("tour")
      .from("enrichments")
      .delete()
      .eq("session_slug", slug);
    if (enrichErr) {
      return NextResponse.json(
        { error: `enrichments cleanup failed: ${enrichErr.message}` },
        { status: 500 }
      );
    }
    const filesRemoved = await removeStoragePrefix(admin, `tour/${slug}`);
    return NextResponse.json({ scope: "session", slug, filesRemoved });
  }

  const { data: swept, error } = await supabase
    .schema("tour")
    .rpc("sweep_expired", { max_age: "0 minutes" });
  if (error) {
    return NextResponse.json(
      { error: `sweep_expired failed: ${error.message}` },
      { status: 500 }
    );
  }
  const { error: enrichErr } = await admin
    .schema("tour")
    .from("enrichments")
    .delete()
    .neq("session_slug", "");
  if (enrichErr) {
    return NextResponse.json(
      { error: `enrichments sweep failed: ${enrichErr.message}` },
      { status: 500 }
    );
  }
  const filesRemoved = await removeStoragePrefix(admin, "tour");
  return NextResponse.json({
    scope: "all",
    sessionsSwept: swept ?? 0,
    filesRemoved,
  });
}
