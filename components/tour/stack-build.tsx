"use client";

import { cn } from "@/lib/tour/utils";
import { at } from "@/lib/routes";
import { PRODUCT_COLOR } from "@/components/tour/product-glyph";
import { ProductSquare } from "@/components/tour/badge";
import { BrandChip } from "@/components/tour/brand-chip";
import { copy } from "@/lib/tour/i18n/locale";
import { useCopy, useLocale } from "@/lib/tour/i18n/locale-context";
import {
  stackVariantFor,
  type ConsoleShape,
  type StackPair,
  type StackRow,
  type StackVariant,
  type TourOpener,
} from "@/lib/tour/stack";

/**
 * The opening chapter: three things accumulate as the presenter steps, and all
 * three resolve on one press.
 *
 *   left   capability rows   — what the app needs, and what you'd go wire
 *   right  console stack     — a dashboard per service, piling up
 *   right  expertise list    — the subject each one puts in someone's head
 *
 * Everything derives from `step`, so stepping backward plays the reverse with
 * no special casing and the presenter can land the turn twice.
 *
 * The build carries no narration of its own: the beat label and the counting
 * banner it used to print under the stage are the presenter's lines, and they
 * live on the notes page. What accumulates is legible from the shapes.
 *
 * Colours are the repo's product tokens rather than the mockup's hexes, so the
 * chapter themes with the rest of the console. Accumulation is shown by weight
 * and density, never by an alarm colour: the brand green stays reserved for
 * the turn, which is the only place it appears.
 */
export function StackBuild({
  step,
  opener = "platform",
}: {
  step: number;
  opener?: TourOpener;
}) {
  const v = stackVariantFor(opener, useLocale());
  const done = step >= v.snapStep;
  const revealed = Math.min(step, v.rows.length);

  return (
    <div
      role="img"
      aria-label={v.captions[Math.min(step, v.captions.length - 1)]}
      data-opener={v.id}
      className="flex h-[calc(var(--px)*760)] flex-col gap-3"
    >
      <div className="flex min-h-0 flex-1 gap-8">
        <Capabilities v={v} revealed={revealed} done={done} />
        <Rail v={v} revealed={revealed} done={done} />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- rows --- */

/**
 * Seven consoles and seven names (the AWS room, with Supabase Compute) only
 * fit the rail at 720p packed tighter: a shorter pile, a tighter name list.
 */
function isDense(v: StackVariant): boolean {
  return v.rows.length > 6;
}

function Capabilities({
  v,
  revealed,
  done,
}: {
  v: StackVariant;
  revealed: number;
  done: boolean;
}) {
  const t = useCopy(STACK_COPY);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="grid grid-cols-[calc(var(--px)*336)_1fr] gap-3 border-b pb-1.5">
        <Label>{t.needs}</Label>
        <Label>
          {done ? v.doneLabel : v.wiringLabel}
        </Label>
      </div>

      {v.constants.map((c) => (
        <Row
          key={c.need}
          marker={
            c.mark ? (
              <BrandChip
                name={c.mark}
                exactSrc={c.markSrc ?? `/tour-logos/${c.mark.toLowerCase()}.svg`}
                variant={c.markVariant}
                // Negative margin keeps the label in line with the 8px
                // square markers on every other row.
                className={cn(
                  "border",
                  c.markVariant === "tile" ? "h-5 px-1" : "size-3.5"
                )}
              />
            ) : (
              <span className="size-2.5 shrink-0 rounded-[calc(var(--px)*4)] bg-muted-foreground" />
            )
          }
          need={c.need}
          needClass="text-foreground"
        >
          <Stacked top={c.vendors} bottom={c.owns} />
        </Row>
      ))}

      {v.rows.map((row, i) => (
        <CapabilityRow
          key={row.id}
          row={row}
          shown={i < revealed}
          isNew={i === revealed - 1 && !done}
          done={done}
          pair={v.pairs?.find((p) => p.row === row.id)}
        />
      ))}
    </div>
  );
}

function CapabilityRow({
  row,
  shown,
  isNew,
  done,
  pair,
}: {
  row: StackRow;
  shown: boolean;
  isNew: boolean;
  done: boolean;
  /** A service the room keeps, named beside this row on the turn. */
  pair?: StackPair;
}) {
  return (
    <div
      data-testid={`stack-row-${row.id}`}
      data-state={shown ? "revealed" : "pending"}
      className={cn(
        "flex items-center gap-3 transition-[opacity,transform] duration-[450ms]",
        "py-[calc(var(--px)*14)]",
        shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
      )}
      style={{ transitionTimingFunction: "var(--ease-out-expo)" }}
    >
      <div className="flex w-[calc(var(--px)*336)] shrink-0 items-center gap-2.5">
        {/* On the turn the marker becomes the Supabase mark: every row is now
            the same project. The mark overflows its 8px slot rightward only,
            into the gap: centred, it hung past the frame's left edge and the
            scroller clipped it. The label never shifts while it crossfades. */}
        <span className="relative grid size-5 shrink-0 place-items-center">
          <span
            className={cn(
              "size-2.5 rounded-[calc(var(--px)*4)] transition-[background-color,opacity] duration-500",
              done ? "opacity-0" : "opacity-100"
            )}
            style={{
              background: isNew ? "var(--foreground)" : "var(--border)",
            }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={at("/tour-logos/supabase.svg")}
            alt=""
            aria-hidden
            data-testid={`stack-mark-${row.id}`}
            className={cn(
              "absolute inset-0 size-5 max-w-none transition-[opacity,transform] duration-500",
              done ? "scale-100 opacity-100" : "scale-75 opacity-0"
            )}
            style={{ transitionTimingFunction: "var(--ease-out-expo)" }}
          />
        </span>
        <span
          className={cn(
            "shrink-0 whitespace-nowrap text-sm transition-colors duration-[400ms]",
            done ? "font-medium text-foreground" : "text-foreground/75"
          )}
        >
          {row.need}
        </span>
      </div>

      {/* Both faces occupy the same cell so the row height never moves. */}
      <div className="relative flex min-h-[calc(var(--px)*60.8)] min-w-0 flex-1 items-center">
        <div
          className={cn(
            "absolute left-0 transition-opacity duration-[400ms]",
            done ? "opacity-0" : "opacity-100"
          )}
        >
          <Stacked top={row.vendors} bottom={row.owns} />
        </div>
        <div className="absolute left-0 flex items-center gap-2.5">
          <span
            className={cn(
              "inline-flex items-center gap-3 whitespace-nowrap text-sm font-medium text-foreground transition-opacity duration-500",
              done ? "opacity-100" : "opacity-0"
            )}
          >
            <ProductSquare product={row.product} className="size-7" />
            {row.becomes}
          </span>
          {done && row.badge ? (
            <span
              data-testid={`stack-badge-${row.id}`}
              className="font-mono text-xs text-muted-foreground animate-in fade-in duration-500"
            >
              {row.badge}
            </span>
          ) : null}
          {/* Mounted only on the turn, so stepping back removes it with the
              rest of the turn. Same fade as the chip beside it. */}
          {done && pair ? (
            <span
              data-testid={`stack-pair-${row.id}`}
              className="whitespace-nowrap text-[calc(var(--px)*29.2*var(--ts))] text-muted-foreground animate-in fade-in duration-500"
              // After the chips, with the project card: chip, then relation.
              style={{
                animationTimingFunction: "var(--ease-out-expo)",
                animationDelay: "250ms",
                animationFillMode: "both",
              }}
            >
              {/* Running text, the service a step under the chips, no mark. */}
              {pair.after !== undefined ? (
                // Relation last (Japanese): "{lead} {service}{after}".
                <>
                  {pair.lead ? `${pair.lead} ` : null}
                  <span className="font-medium text-foreground/80">{pair.service}</span>
                  {pair.after}
                </>
              ) : (
                <>
                  {pair.lead} <span className="font-medium text-foreground/80">{pair.service}</span>
                </>
              )}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Row({
  marker,
  need,
  needClass,
  children,
}: {
  marker: React.ReactNode;
  need: string;
  needClass?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={"flex items-center gap-3 py-[calc(var(--px)*14)]"}>
      <div className="flex w-[calc(var(--px)*336)] shrink-0 items-center gap-2.5">
        {/* every row's marker sits in the same slot, so the labels line up */}
        <span className="grid size-5 shrink-0 place-items-center">{marker}</span>
        <span className={cn("shrink-0 whitespace-nowrap text-sm", needClass)}>
          {need}
        </span>
      </div>
      <div className="flex min-h-[calc(var(--px)*60.8)] min-w-0 flex-1 items-center">
        {children}
      </div>
    </div>
  );
}

function Stacked({ top, bottom }: { top: string; bottom: string }) {
  return (
    <div className="flex flex-col gap-px">
      <span className="whitespace-nowrap text-[calc(var(--px)*30.3*var(--ts))] text-muted-foreground">
        {top}
      </span>
      <span className="whitespace-nowrap text-xs text-muted-foreground/80">
        {bottom}
      </span>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-xs font-medium text-muted-foreground">
      {children}
    </span>
  );
}

/* ---------------------------------------------------------------- rail --- */

function Rail({
  v,
  revealed,
  done,
}: {
  v: StackVariant;
  revealed: number;
  done: boolean;
}) {
  const dense = isDense(v);
  const t = useCopy(STACK_COPY);
  return (
    <div
      data-testid="stack-rail"
      className={cn(
        "flex w-[calc(var(--px)*608)] min-h-0 shrink-0 flex-col pl-6",
        dense ? "gap-1.5" : "gap-2.5"
      )}
    >
      <Label>{done ? t.oneConsole : t.consoles}</Label>
      <ConsoleStack v={v} revealed={revealed} done={done} />

      {/* team and agents get a label once they appear (the per-product people it once headed are gone) */}
      <div className={cn("mt-4 transition-opacity duration-500", done ? "opacity-100" : "opacity-0")}>
        <Label>{t.whoWorks}</Label>
      </div>
      <Expertise v={v} revealed={revealed} done={done} />
    </div>
  );
}

/* the pile was laid out in rem at the old 1280 frame; one of those is 32 wall pixels */
const wall = (rem: number) => `calc(var(--px) * ${rem * 32})`;

function ConsoleStack({
  v,
  revealed,
  done,
}: {
  v: StackVariant;
  revealed: number;
  done: boolean;
}) {
  // A wordmark (tile) is unreadable at footer size, and the text names it.
  const linkMark = v.constants.find((c) => c.mark && c.markVariant !== "tile");
  // Six consoles (7rem each) step down 1.5rem through a 14.5rem pile. A dense
  // room (the AWS room's seven) uses a shorter pile and shorter consoles so
  // the seven names below still fit at 720p, and steps so the last console
  // ends inside the pile, never over "Who has to know it".
  const dense = isDense(v);
  const pileRem = dense ? 11.5 : 12.5;
  // 5.5rem consoles at a 1.25rem step: each buried header keeps its full
  // line (descenders too) and the seven still end inside the 13rem pile.
  const cardRem = dense ? 5 : 6;
  const step = Math.min(1.5, (pileRem - cardRem) / Math.max(v.rows.length - 1, 1));
  // On the turn the pile closes up to the one project console (8rem, or
  // 9.75rem with a linked-to footer), so the team and agents below get the
  // room the stack no longer needs.
  const doneRem = v.linkedTo ? 10.75 : 9;
  return (
    <div
      data-testid="stack-pile"
      data-pile-rem={pileRem}
      data-card-rem={cardRem}
      className="relative shrink-0 transition-[height] duration-500"
      style={{
        height: wall(done ? doneRem : pileRem),
        transitionTimingFunction: "var(--ease-out-expo)",
      }}
    >
      {v.rows.map((row, i) => {
        const shown = i < revealed;
        return (
          <div
            key={row.id}
            data-testid={`stack-console-${row.id}`}
            data-state={shown ? "revealed" : "pending"}
            className={cn(
              "absolute w-[calc(var(--px)*472)] overflow-hidden rounded-[calc(var(--px)*6)] border bg-card transition-[opacity,transform,top,left] duration-500",
              shown && !done ? "opacity-100" : "opacity-0"
            )}
            style={{
              // On the turn every console slides onto the Supabase window's
              // position, so the pile visibly becomes the one.
              height: wall(cardRem),
              top: wall(done ? 0.125 : i * step),
              left: wall(done ? 0 : i * 0.375),
              zIndex: i + 1,
              transform: shown ? (done ? "scale(.94)" : "scale(1)") : "scale(.96)",
              borderColor: `color-mix(in oklab, ${PRODUCT_COLOR[row.product]} 34%, transparent)`,
              boxShadow: shown ? "0 6px 16px oklch(0 0 0 / 0.10)" : "none",
              transitionTimingFunction: "var(--ease-out-expo)",
            }}
          >
            <div
              className="flex items-center gap-1.5 border-b px-[calc(var(--px)*18)] py-1.5"
              style={{
                background: `color-mix(in oklab, ${PRODUCT_COLOR[row.product]} 10%, transparent)`,
                borderColor: `color-mix(in oklab, ${PRODUCT_COLOR[row.product]} 22%, transparent)`,
              }}
            >
              <ProductSquare product={row.product} className="size-5 rounded" />
              <span
                className="whitespace-nowrap text-xs font-medium"
                style={{ color: PRODUCT_COLOR[row.product] }}
              >
                {row.console}
              </span>
            </div>
            <Skeleton
              shape={row.consoleShape}
              color={PRODUCT_COLOR[row.product]}
              compact={dense}
            />
          </div>
        );
      })}

      {/* The payoff. It lands 120ms late so the pile converges before it arrives. */}
      <div
        data-testid="stack-supabase-console"
        data-state={done ? "revealed" : "pending"}
        className={cn(
          "absolute left-0 top-[calc(var(--px)*4)] z-20 flex min-h-32 w-[calc(var(--px)*504)] flex-col overflow-hidden rounded-[calc(var(--px)*6)] border border-brand bg-card transition-[opacity,transform] delay-150 duration-500",
          done ? "scale-100 opacity-100" : "scale-90 opacity-0"
        )}
        style={{
          boxShadow: done ? "0 10px 26px oklch(0 0 0 / 0.14)" : "none",
          transitionTimingFunction: "var(--ease-out-expo)",
        }}
      >
        <div className="flex items-center gap-1.5 border-b border-brand/40 bg-brand/10 px-[calc(var(--px)*18)] py-1.5">
          {/* The real mark, where the pile of consoles becomes one. Every other
              console keeps a dot, so the logo only appears on the turn. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={at("/tour-logos/supabase.svg")} alt="" aria-hidden className="size-3" />
          <span className="whitespace-nowrap text-xs font-medium text-brand">
            {v.projectLabel}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-[calc(var(--px)*10)] px-[calc(var(--px)*22)] py-[calc(var(--px)*18)]">
          {v.rows.map((r) => (
            <span key={r.id} className="flex items-center gap-1.5">
              <ProductSquare product={r.product} className="size-5 rounded" />
              <span className="whitespace-nowrap text-xs text-foreground/80">
                {r.becomes}
              </span>
            </span>
          ))}
        </div>
        {/* The integration, named on the artifact it changes: the project's
            keys live in the Vercel project, so nobody copies them across. */}
        {/* The footer carries the room's own mark: whatever the project is
            linked to is the first constant that names a brand. */}
        {v.linkedTo ? (
          <div
            data-testid="stack-linked-to"
            // In flow, pinned to the foot: the card grows with its products
            // (seven in the AWS room) instead of running under the footer.
            className="mt-auto flex items-center gap-1.5 px-[calc(var(--px)*18)] py-[calc(var(--px)*10)]"
          >
            {linkMark ? (
              <BrandChip
                name={linkMark.mark!}
                exactSrc={
                  linkMark.markSrc ?? `/tour-logos/${linkMark.mark!.toLowerCase()}.svg`
                }
                variant={linkMark.markVariant}
                className={cn(
                  "border",
                  linkMark.markVariant === "tile" ? "h-3.5 px-0.5" : "size-3"
                )}
              />
            ) : null}
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {v.linkedTo}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Abstract on purpose: no faked vendor UI, just enough shape to differ. */
/** How many lines each shape keeps in a dense room's shorter console. */
const COMPACT_ITEMS: Record<ConsoleShape, number> = {
  rows: 3,
  tiles: 6,
  logs: 4,
  list: 2,
  histogram: 7,
  channels: 5,
};

function Skeleton({
  shape,
  color,
  compact = false,
}: {
  shape: ConsoleShape;
  color: string;
  compact?: boolean;
}) {
  const bar = (w: string, h: number, round = "2px") => (
    <span
      style={{
        width: w,
        height: h,
        borderRadius: round,
        background: `color-mix(in oklab, ${color} 34%, transparent)`,
        flex: "none",
      }}
    />
  );
  const spec: Record<ConsoleShape, { end?: boolean; items: React.ReactNode[] }> =
    {
      rows: { items: ["100%", "100%", "100%", "72%"].map((w) => bar(w, 6)) },
      tiles: { items: Array.from({ length: 6 }, () => bar("29%", 22)) },
      logs: {
        items: ["88%", "62%", "94%", "47%", "78%", "56%", "84%"].map((w) =>
          bar(w, 4)
        ),
      },
      list: { items: Array.from({ length: 3 }, () => bar("100%", 13)) },
      histogram: {
        end: true,
        items: [16, 30, 22, 38, 26, 14, 33].map((h) => bar("11%", h)),
      },
      channels: {
        items: [
          ...Array.from({ length: 4 }, () => bar("9px", 9, "50%")),
          bar("100%", 4),
          bar("68%", 4),
        ],
      },
    };
  const { end, items: all } = spec[shape];
  const items = compact ? all.slice(0, COMPACT_ITEMS[shape]) : all;
  return (
    <div
      data-testid="stack-skeleton"
      data-compact={compact}
      data-items={items.length}
      className={cn(
        "flex flex-wrap gap-1.5 px-[calc(var(--px)*22)] py-[calc(var(--px)*18)]",
        compact ? "h-[calc(var(--px)*112)]" : "h-[calc(var(--px)*156)]",
        end ? "items-end" : "items-start"
      )}
    >
      {items.map((node, i) => (
        <span key={i} className="contents">
          {node}
        </span>
      ))}
    </div>
  );
}

function Expertise({
  v,
  revealed,
  done,
}: {
  v: StackVariant;
  revealed: number;
  done: boolean;
}) {
  const dense = isDense(v);
  const t = useCopy(STACK_COPY);
  return (
    <div className="relative min-h-0 flex-1">
      <div
        data-testid="stack-expertise"
        data-dense={dense}
        className={cn(
          "absolute inset-0 flex flex-col transition-opacity duration-[400ms]",
          dense ? "gap-[calc(var(--px)*6)]" : "gap-[calc(var(--px)*14)]",
          done ? "opacity-0" : "opacity-100"
        )}
      >
        {/* the per-product people were cut: the pile already says it */}
      </div>

      <span
        data-testid="stack-one-team"
        data-state={done ? "revealed" : "pending"}
        className={cn(
          "absolute left-0 top-0 flex items-center gap-3 transition-[opacity,transform] delay-150 duration-500",
          done ? "scale-100 opacity-100" : "scale-90 opacity-0"
        )}
        style={{ transitionTimingFunction: "var(--ease-out-expo)" }}
      >
        <PersonMark neutral />
        <span className="text-[calc(var(--px)*30.3*var(--ts))] font-medium text-foreground">
          {t.team}
        </span>
      </span>

      {/* Agents work on the same project: a robot beside the person above,
          with the line, logos and "many more" under the label's text. */}
      {v.agents?.length ? (
        <div
          data-testid="stack-agents"
          data-state={done ? "revealed" : "pending"}
          className={cn(
            "absolute inset-x-0 top-[calc(var(--px)*80)] flex flex-col gap-1.5 transition-[opacity,transform] duration-500",
            // In after the team; out at once, so stepping back never overlaps
            // the names fading in underneath.
            done ? "translate-y-0 opacity-100 delay-300" : "translate-y-1 opacity-0 delay-0"
          )}
          style={{ transitionTimingFunction: "var(--ease-out-expo)" }}
        >
          <span className="flex items-center gap-3">
            <RobotMark neutral />
            <span className="text-[calc(var(--px)*30.3*var(--ts))] font-medium text-foreground">{t.agents}</span>
          </span>
          <span className="mt-2 whitespace-nowrap text-[calc(var(--px)*28*var(--ts))] text-muted-foreground">
            {t.through}
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            {v.agents.map((a) => (
              <span
                key={a.name}
                className="flex h-6 items-center gap-1 rounded-md border pl-0.5 pr-1.5 text-xs font-medium"
              >
                <BrandChip name={a.name} exactSrc={a.src} className="size-5 border" />
                {a.name}
              </span>
            ))}
            <span className="px-0.5 text-xs text-muted-foreground">{t.more}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* Who has to know it: a person or an agent, as a coloured square with a white icon, like the product squares. */
const MARK = "size-7 rounded-md";
function IconSquare({ color, neutral, small, children }: { color?: string; neutral?: boolean; small?: boolean; children: React.ReactNode }) {
  return (
    <span className={cn("grid shrink-0 place-items-center", small ? "size-5 rounded" : MARK, neutral && "bg-muted")} style={neutral ? undefined : { background: color }} aria-hidden>
      <svg viewBox="0 0 24 24" className="size-[62%]" fill="none" stroke={neutral ? "var(--foreground)" : "var(--primary-foreground)"} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}
function PersonMark({ color, neutral, small }: { color?: string; neutral?: boolean; small?: boolean }) {
  return (
    <IconSquare color={color} neutral={neutral} small={small}>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
    </IconSquare>
  );
}
function RobotMark({ color, neutral }: { color?: string; neutral?: boolean }) {
  return (
    <IconSquare color={color} neutral={neutral}>
      <path d="M12 8V4H8" />
      <rect x="4" y="8" width="16" height="12" rx="2" />
      <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
    </IconSquare>
  );
}

const STACK_COPY = copy({
  en: {
    needs: "Your app needs to",
    consoles: "Consoles you live in",
    oneConsole: "One console",
    whoKnows: "Who has to know it",
    whoWorks: "Who works on it",
    team: "Your team",
    agents: "Your agents",
    through: "through Supabase MCP and plugins",
    more: "+ many more",
  },
  ja: {
    needs: "アプリに必要なこと",
    consoles: "日々向き合うコンソール",
    oneConsole: "コンソールは1つ",
    whoKnows: "誰かが把握し続けること",
    whoWorks: "誰が作業するか",
    team: "チーム",
    agents: "エージェント",
    through: "Supabase MCP とプラグイン経由",
    more: "ほか多数",
  },
});
