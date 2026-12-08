import { NextResponse } from "next/server";
import { requirePresenter } from "@/lib/tour/server/guard";
import { createTourIdentity, decodeClaims } from "@/lib/tour/server/identity";
import { WORLD_CAST } from "@/lib/tour/world";

/**
 * The Auth slide's people. Presenter-only.
 *
 * POST → each tour customer signed in for real: their name, their user id and
 * the JWT the wall's own requests to the notes table are sent with. Row-level
 * security reads that token, so who owns a row and who may change it is the
 * database's decision, not the slide's.
 */
export async function POST() {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  try {
    const people = await Promise.all(
      WORLD_CAST.map(async (member) => {
        const { token } = await createTourIdentity(member.key);
        const claims = decodeClaims(token) as Record<string, unknown>;
        return {
          key: member.key,
          name: member.displayName.split(" ")[0],
          sub: String(claims.sub ?? ""),
          token,
        };
      })
    );
    return NextResponse.json({ people });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "sign-in failed" },
      { status: 500 }
    );
  }
}
