import { NextResponse } from "next/server";
import { requirePresenter } from "@/lib/tour/server/guard";
import { createAdminClient } from "@/lib/tour/server/supabase";

/**
 * The second Auth slide's whole table. Presenter-only.
 *
 * POST → every row of tour.team_notes with its owner's first name, read as the
 * service role so the wall can show the full table. What each person may see
 * is never decided here: the slide asks the table's own API with each person's
 * token, and row-level security answers.
 */
export async function POST() {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  try {
    const admin = await createAdminClient();
    const { data, error } = await admin
      .schema("tour")
      .from("team_notes")
      .select("id, title, owner")
      .order("id");
    if (error) throw new Error(error.message);

    // owners' names come from their sign-in email: dana@… reads "Dana"
    const owners = [...new Set((data ?? []).map((r) => r.owner as string))];
    const names: Record<string, string> = {};
    await Promise.all(
      owners.map(async (id) => {
        const { data: u } = await admin.auth.admin.getUserById(id);
        const local = u.user?.email?.split("@")[0] ?? "";
        names[id] = local ? local[0].toUpperCase() + local.slice(1) : "—";
      })
    );

    return NextResponse.json({
      rows: (data ?? []).map((r) => ({ id: r.id, title: r.title, owner: r.owner, ownerName: names[r.owner] })),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "notes read failed" },
      { status: 500 }
    );
  }
}
