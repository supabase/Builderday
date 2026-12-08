import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/tour/server/supabase";
import { requirePresenter } from "@/lib/tour/server/guard";
import { SESSION_SLUG_PATTERN } from "@/lib/tour/session";
import { createTourIdentity } from "@/lib/tour/server/identity";
import { WORLD_CAST } from "@/lib/tour/world";

/**
 * The "table created live → instant REST API" beat. Presenter-only.
 *
 * POST { sessionSlug } → rpc tour.create_session_table (SECURITY DEFINER DDL,
 * session-namespaced), then immediately reads the new table back THROUGH
 * PostgREST as proof the API materialized. Supabase's pgrst_ddl_watch event
 * trigger reloads the schema cache on DDL; a short retry covers the gap.
 */

const bodySchema = z.object({
  sessionSlug: z
    .string()
    .regex(
      SESSION_SLUG_PATTERN,
      "sessionSlug must be 8 lowercase alphanumeric chars"
    ),
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(request: Request) {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Expected { sessionSlug } — 8 lowercase alphanumeric characters." },
      { status: 400 }
    );
  }
  const slug = parsed.data.sessionSlug;

  const supabase = await createClient();
  const { data: table, error: rpcError } = await supabase
    .schema("tour")
    .rpc("create_session_table", { session_slug: slug });
  if (rpcError) {
    return NextResponse.json(
      { error: `create_session_table failed: ${rpcError.message}` },
      { status: 500 }
    );
  }

  // Proof: fetch the brand-new table's rows through the REST API itself.
  // Measured on this project: PostgREST's schema-cache reload after DDL
  // lands at ~1.8s. Condition-based wait with an 8s ceiling — never a
  // fixed count of retries losing the race by milliseconds.
  let rows: unknown[] | null = null;
  let lastError = "";
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const { data, error } = await supabase
      .schema("tour")
      .from(`notes_${slug}`)
      .select("*")
      .order("id", { ascending: true });
    if (!error) {
      rows = data;
      break;
    }
    lastError = error.message;
    await sleep(250);
  }
  if (rows === null) {
    return NextResponse.json(
      { error: `Table created but not yet readable via REST: ${lastError}` },
      { status: 500 }
    );
  }

  // The wall has no signed-in tour user, so the browser's own REST read runs
  // as the first customer: a real Auth user whose JWT RLS evaluates.
  const readToken = await createTourIdentity(WORLD_CAST[0].key)
    .then((i) => i.token)
    .catch(() => null);

  return NextResponse.json({
    table,
    rows,
    readToken,
    restPath: `/rest/v1/notes_${slug}?select=*`,
  }, { headers: { "x-tour-call": "POST /rest/v1/rpc/create_session_table", "x-tour-rows": String(rows.length) } });
}
