import { NextResponse } from "next/server";
import { createClient } from "@/lib/tour/server/supabase";
import { requirePresenter } from "@/lib/tour/server/guard";
import { createTourIdentity } from "@/lib/tour/server/identity";
import { WORLD_CAST, WORLD_CATALOG } from "@/lib/tour/world";

/**
 * The Realtime chapter's write. Presenter-only.
 *
 * POST → tour.place_order(...), one new row in tour.orders.
 *
 * This is the tour's only proof of Postgres Changes. It used to live in the
 * Database chapter, subscribing to a table created seconds earlier — which
 * meant the first Realtime subscribe of the day had to boot a cold tenant AND
 * pick up a brand-new publication member, in front of the room, with nothing
 * on screen to explain the wait. Here the table is permanently published and
 * both panes already hold live sockets, so the event is the only new thing.
 *
 * Nothing about the row is faked: no id is chosen by the client, and the
 * panes learn about it the same way any other subscriber would — off the
 * write-ahead log.
 */
/**
 * GET → the token both panes subscribe to tour.orders with: the customer the
 * orders are placed for, so row-level security lets the new row through with
 * its record (as anon it arrives stripped, or not at all).
 */
export async function GET() {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }
  try {
    const { token } = await createTourIdentity(WORLD_CAST[0].key);
    return NextResponse.json({ token }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "sign-in failed" }, { status: 500 });
  }
}

export async function POST() {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  // Rotate through the catalog so firing the beat twice in a rehearsal does
  // not produce the same row twice.
  const product = WORLD_CATALOG[Date.now() % WORLD_CATALOG.length];
  const customer = WORLD_CAST[0];

  const supabase = await createClient();
  const { data, error } = await supabase.schema("tour").rpc("place_order", {
    customer_email: customer.email,
    sku: product.sku,
    product: product.name,
    image: product.image,
    total_cents: 4900 + ((Date.now() % 17) * 900),
  });

  if (error) {
    return NextResponse.json(
      { error: `place_order failed: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ order: data }, { headers: { "x-tour-call": "POST /rest/v1/orders", "x-tour-rows": "1" } });
}
