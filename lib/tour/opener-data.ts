import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OpenerData, TourFacts } from "@/lib/tour/types";

export type { OpenerData };

/** Reference customers' marks, keyed by brand slug, at their ACTUAL extension. */
export async function listCustomerLogos(
  admin: SupabaseClient
): Promise<Record<string, string>> {
  // Listing the bucket once removes the client's svg → png → webp guess:
  // exact URLs, no 404s, no blank tile while it recovers.
  try {
    const { data } = await admin.storage
      .from("branding")
      .list("customers", { limit: 200 });
    const logos: Record<string, string> = {};
    for (const file of data ?? []) {
      if (!file.id) continue; // skip nested prefixes
      const slug = file.name.replace(/\.[^.]+$/, "");
      // Prefer the vector mark when a brand has more than one drop.
      if (logos[slug] && !file.name.endsWith(".svg")) continue;
      logos[slug] = admin.storage
        .from("branding")
        .getPublicUrl(`customers/${file.name}`).data.publicUrl;
    }
    return logos;
  } catch {
    return {};
  }
}

export async function loadTourFacts(admin: SupabaseClient): Promise<TourFacts | null> {
  const { data } = await admin
    .schema("tour")
    .from("content")
    .select("facts")
    .eq("id", "default")
    .maybeSingle();
  return (data?.facts as TourFacts | undefined) ?? null;
}

export async function loadOpenerData(admin: SupabaseClient): Promise<OpenerData> {
  const [facts, logos] = await Promise.all([loadTourFacts(admin), listCustomerLogos(admin)]);
  return { facts, logos };
}
