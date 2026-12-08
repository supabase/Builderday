"use client";

import { useRef, useState } from "react";
import { brandSlug, monogram } from "@/lib/tour/logos";
import { cn } from "@/lib/tour/utils";
import { at } from "@/lib/routes";

/**
 * A brand mark on a white surface, so full-color marks stay legible in
 * both themes. Two shapes:
 * - "disc" (default): the circular SSO-button convention for glyph marks.
 * - "tile": a rounded rectangle for logo strips; the mark keeps its
 *   natural width, and wider marks get proportionally less height (linear
 *   interpolation on aspect ratio) so wordmarks and glyphs read as the
 *   same visual weight.
 * Missing assets fall back to the monogram on a neutral surface.
 * Size and border come from the caller via className (e.g. "size-9", "h-8").
 */
const EXTENSIONS = ["svg", "png", "webp"] as const;

export function BrandChip({
  name,
  className,
  textClassName,
  style,
  variant = "disc",
  srcBase,
  exactSrc,
}: {
  name: string;
  className?: string;
  textClassName?: string;
  style?: React.CSSProperties;
  variant?: "disc" | "tile";
  srcBase?: string;
  /**
   * A fully-resolved URL whose extension is already known (the tour's stats
   * route lists the branding bucket and hands these back). Preferred over
   * `srcBase`: probing extensions means a guaranteed 404 and one blank frame
   * for every raster mark, and recovery races hydration.
   */
  exactSrc?: string;
}) {
  // Fallback path only: try the vector mark, then a raster drop, then the
  // monogram. `exactSrc` skips this entirely.
  const [extIndex, setExtIndex] = useState(0);
  const [exactFailed, setExactFailed] = useState(false);
  const advancedFor = useRef<string | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  const failed = exactSrc ? exactFailed : extIndex >= EXTENSIONS.length;
  const src = at(
    exactSrc ??
    `${srcBase ?? `/tour-logos/${brandSlug(name)}`}.${EXTENSIONS[extIndex]}`);

  const advance = (from: string) => {
    if (exactSrc) {
      setExactFailed(true);
      return;
    }
    if (advancedFor.current === from) return;
    advancedFor.current = from;
    setExtIndex((i) => i + 1);
  };

  // Wider marks get less height so no logo dominates the row: a square
  // glyph keeps the full base size, a 2:1 wordmark ~90%, floored at 50%.
  const factor =
    ratio === null ? 1 : Math.max(0.5, Math.min(1.1 - 0.1 * ratio, 1));

  return (
    <span
      title={name}
      style={style}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden",
        variant === "disc" ? "rounded-full" : "rounded-md px-2",
        failed
          ? variant === "tile"
            ? "bg-white text-[oklch(0.25_0_0)]"
            : "bg-secondary font-mono font-medium text-foreground/90"
          : "bg-white",
        className
      )}
    >
      {failed ? (
        variant === "tile" ? (
          <span className="whitespace-nowrap text-[calc(var(--px)*25.7*var(--ts))] font-medium">{name}</span>
        ) : (
          <span className={textClassName}>{monogram(name)}</span>
        )
      ) : (
        // Static first-party asset; plain img keeps the fallback simple.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          ref={(el) => {
            // The 404 can fire before hydration attaches onError; catch the
            // already-broken state when React takes over the DOM node.
            if (el && el.complete && el.naturalWidth === 0) advance(src);
          }}
          alt=""
          aria-hidden
          className={cn(
            "object-contain",
            variant === "disc" &&
              (ratio !== null && ratio > 1.6 ? "h-full w-[86%]" : "size-[62%]")
          )}
          style={
            variant === "tile"
              ? { height: `${Math.round(62 * factor)}%`, width: "auto" }
              : undefined
          }
          onLoad={(e) => {
            const img = e.currentTarget;
            setRatio(img.naturalWidth / Math.max(1, img.naturalHeight));
          }}
          onError={() => advance(src)}
        />
      )}
    </span>
  );
}
