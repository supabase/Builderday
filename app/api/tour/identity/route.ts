import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePresenter } from "@/lib/tour/server/guard";
import { createTourIdentity, decodeClaims } from "@/lib/tour/server/identity";
import { WORLD_CAST } from "@/lib/tour/world";

/**
 * The Auth chapter, in one response. Presenter-only.
 *
 * POST { cast } → the cast member's decoded JWT claims, the orders that JWT
 * can actually read, and the table's true row count.
 *
 * Claims and rows come back together on purpose. The chapter's failure before
 * this route existed was that it showed a decoded token and asserted the
 * database enforced it; now the same request that produces the claims also
 * produces the rows those claims were evaluated against, so the flip changes
 * both halves of the frame at once instead of asking the room to believe a
 * connection between two screens.
 *
 * The count comes from tour.order_count() rather than from a select, because
 * a customer cannot count rows RLS hides from them — which is the point. "4
 * of 61" makes the filtering visible; "4 orders" asks the room to remember a
 * number from a previous slide.
 */

const bodySchema = z.object({
  cast: z.enum(WORLD_CAST.map((c) => c.key) as [string, ...string[]]),
});

export async function POST(request: Request) {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: `Expected { cast } — one of ${WORLD_CAST.map((c) => c.key).join(", ")}.`,
      },
      { status: 400 }
    );
  }

  let identity;
  try {
    identity = await createTourIdentity(parsed.data.cast);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "sign-in failed" },
      { status: 500 }
    );
  }

  const { client, token, member } = identity;

  const [{ data: orders, error: ordersError }, { data: total }] = await Promise.all([
    client
      .schema("tour")
      .from("orders")
      .select("order_ref, product, image, status, total_cents")
      .order("placed_at", { ascending: false }),
    client.schema("tour").rpc("order_count"),
  ]);

  if (ordersError) {
    return NextResponse.json(
      { error: `orders read failed: ${ordersError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    cast: member.key,
    displayName: member.displayName,
    title: member.title,
    claims: decodeClaims(token),
    orders: orders ?? [],
    visible: orders?.length ?? 0,
    total: typeof total === "number" ? total : (orders?.length ?? 0),
  });
}
