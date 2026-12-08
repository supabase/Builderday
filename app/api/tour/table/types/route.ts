import { NextResponse } from "next/server";
import { requirePresenter } from "@/lib/tour/server/guard";
import { getTenant } from "@/lib/tour/server/supabase";
import { SESSION_SLUG_PATTERN } from "@/lib/tour/session";

/**
 * Cascade receipt 3: the generated TypeScript type for a table seconds old.
 * Presenter-only.
 *
 * GET ?slug= → the `Row` block for tour.notes_<slug>, pulled live from the
 * Management API's type generator. Nobody wrote this type and no codegen step
 * ran in the repo; the generator reads the same catalog PostgREST reads.
 *
 * Degrades to { type: null, error } so a slow or rate-limited Management API
 * leaves one panel in a stated fallback rather than stranding the cascade.
 *
 * Every failure used to return the same string, "type generation unavailable",
 * for four unrelated causes: no access token, no project ref, a non-2xx from
 * the Management API, and a timeout. On a presenter's screen that is one
 * message meaning "something, somewhere"; in production it meant nobody could
 * tell a missing environment variable from a rate limit without redeploying to
 * find out. The reasons are distinct now, and the HTTP status rides along —
 * this panel is one of three receipts in a chapter whose whole line is "nobody
 * wrote any of that", so when it degrades it should at least say why.
 */

/**
 * Pull `Row: { … }` for one table out of the generated Database type. Brace
 * counting rather than a regex: the block nests and generated formatting is
 * not a stable contract.
 */
function extractRowBlock(types: string, table: string): string | null {
  const tableKey = new RegExp(`^\\s*${table}:\\s*\\{`, "m").exec(types);
  if (!tableKey) return null;

  const rowStart = types.indexOf("Row: {", tableKey.index);
  if (rowStart === -1) return null;

  let depth = 0;
  for (let i = types.indexOf("{", rowStart); i < types.length; i += 1) {
    if (types[i] === "{") depth += 1;
    else if (types[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        const body = types.slice(types.indexOf("{", rowStart) + 1, i);
        const fields = body
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        return [`type ${table} = {`, ...fields.map((f) => `  ${f}`), "};"].join(
          "\n"
        );
      }
    }
  }
  return null;
}

export async function GET(request: Request) {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  if (!SESSION_SLUG_PATTERN.test(slug)) {
    return NextResponse.json(
      { error: "Expected ?slug= of 8 lowercase alphanumeric characters." },
      { status: 400 }
    );
  }

  const accessToken = process.env.TOUR_SUPABASE_ACCESS_TOKEN;
  const projectRef = (await getTenant()).projectRef;

  if (!accessToken) {
    return NextResponse.json({
      type: null,
      error: "TOUR_SUPABASE_ACCESS_TOKEN not configured",
    });
  }
  if (!projectRef) {
    return NextResponse.json({
      type: null,
      error: "this instance has no project ref",
    });
  }

  try {
    const res = await fetch(
      `https://api.supabase.com/v1/projects/${projectRef}/types/typescript?included_schemas=tour`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) {
      // 401 is a token that is missing, expired, or scoped to another org —
      // by far the likeliest, and indistinguishable from a rate limit until
      // the status is on screen.
      return NextResponse.json({
        type: null,
        error: `type generation refused (${res.status})`,
      });
    }
    const json = (await res.json()) as { types?: string };
    const type = extractRowBlock(json.types ?? "", `notes_${slug}`);
    if (!type) {
      return NextResponse.json({
        type: null,
        error: "table not in generated types yet",
      });
    }
    return NextResponse.json({ type });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    return NextResponse.json({
      type: null,
      error: timedOut
        ? "type generation timed out after 10s"
        : "type generation unreachable",
    });
  }
}
