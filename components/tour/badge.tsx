import type { SupabaseProduct } from "@/lib/tour/demo-types";
import { cn } from "@/lib/tour/utils";
import { PRODUCT_ICON } from "./product-glyph";

/**
 * Product badge chips — one consistent color per Supabase product so the
 * audience learns the color language across demos.
 */
const PRODUCT_STYLES: Record<SupabaseProduct, { label: string; cls: string }> =
  {
    database: {
      label: "Database",
      cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40 projector:text-emerald-800 projector:border-emerald-700/50",
    },
    auth: {
      label: "Auth",
      cls: "bg-sky-500/15 text-sky-300 border-sky-500/40 projector:text-sky-800 projector:border-sky-700/50",
    },
    realtime: {
      label: "Realtime",
      cls: "bg-violet-500/15 text-violet-300 border-violet-500/40 projector:text-violet-800 projector:border-violet-700/50",
    },
    "edge-functions": {
      label: "Edge Functions",
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/40 projector:text-amber-800 projector:border-amber-700/50",
    },
    storage: {
      label: "Storage",
      cls: "bg-orange-500/15 text-orange-300 border-orange-500/40 projector:text-orange-800 projector:border-orange-700/50",
    },
    vector: {
      label: "Vector",
      cls: "bg-teal-500/15 text-teal-300 border-teal-500/40 projector:text-teal-800 projector:border-teal-700/50",
    },
  };

export function productLabel(product: SupabaseProduct): string {
  return PRODUCT_STYLES[product].label;
}

/** The chapter's product, at the head of a slide: its glyph drawn in ink and its name in the wall's mono capitals
 *  (Broadcast's label), never a coloured square: products are told apart by name and glyph (deck plan, Q15). */
export function ProductBadge({
  product,
  label,
  className,
}: {
  product: SupabaseProduct;
  /** Overrides the product's name, for a product that shares its colour. */
  label?: string;
  className?: string;
}) {
  const style = PRODUCT_STYLES[product];
  return (
    <span className={cn("inline-flex items-center gap-3 font-mono text-sm uppercase tracking-[0.04em] text-muted-foreground", className)}>
      <ProductSquare product={product} className="size-7" />
      {label ?? style.label}
    </span>
  );
}

/* A product's mark: its icon drawn in ink, in a square outline (the wall's cells). Size it with className. */
export function ProductSquare({ product, className }: { product: SupabaseProduct; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center border-[calc(var(--px)*2)] border-border", className)}>
      <svg viewBox="0 0 24 24" className="size-[62%]" aria-hidden>
        <path
          d={PRODUCT_ICON[product]}
          fill="none"
          stroke="var(--foreground)"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
