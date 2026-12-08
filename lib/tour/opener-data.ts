import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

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
