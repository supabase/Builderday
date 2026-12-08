import { brandSlug } from "@/lib/tour/logos";

/**
 * Base URL (no extension) for a reference customer's uploaded mark in the
 * public branding bucket. BrandChip's extension chain probes
 * svg → png → webp from this base and falls back to the monogram.
 *
 * Takes the instance's URL rather than reading it: this is called inline in
 * JSX, which renders on the server too, where module state is shared across
 * requests (see lib/tenant/active.ts). Callers pass useTenant().supabaseUrl.
 *
 * The bucket lives in the instance, not the control plane — a demo page must
 * not depend on the control plane at render time. Provisioning seeds it.
 */
export function customerLogoBase(supabaseUrl: string, name: string): string {
  return `${supabaseUrl}/storage/v1/object/public/branding/customers/${brandSlug(
    name
  )}`;
}
