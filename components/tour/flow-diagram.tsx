"use client";

/**
 * The architecture canvas, drawn with React Flow (@xyflow/react). Manifest
 * data in, picture out: node x/y are the manifest's own coordinates, edges
 * are routed (orthogonal, rounded) between the sides that face each other,
 * and the step decides what is lit. Nothing here can be dragged, panned or
 * zoomed: the frame holds still, the presenter steps.
 *
 * Nodes are HTML cards, so text wraps instead of being squashed, and the RLS
 * gate callout lives inside the Postgres card instead of floating off the
 * canvas. Colour is the product's own hue (the one ProductBadge uses).
 */
import { useEffect, useMemo, useRef } from "react";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  ConnectionMode,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  getSmoothStepPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AppWindowIcon,
  BellIcon,
  BoxIcon,
  GlobeIcon,
  KeyRoundIcon,
  ShieldCheckIcon,
  SquareFunctionIcon,
  UnplugIcon,
  UserRoundIcon,
  WaypointsIcon,
} from "lucide-react";
import type { Diagram, DiagramEdge, DiagramGroup, DiagramNode, DiagramStep } from "@/lib/tour/demo-types";
import { cn } from "@/lib/tour/utils";
import { copy } from "@/lib/tour/i18n/locale";
import { useCopy } from "@/lib/tour/i18n/locale-context";
import { ProductGlyphShapes } from "./product-glyph";

type Side = "left" | "right" | "top" | "bottom";
const POSITION: Record<Side, Position> = {
  left: Position.Left,
  right: Position.Right,
  top: Position.Top,
  bottom: Position.Bottom,
};
const FAN = 34; // px between edges that leave the same side of a node

const W = (n: DiagramNode) => n.w ?? 240;
const H = (n: DiagramNode) => n.h ?? 96;

/** The side of `a` that faces `b`: horizontal runs leave left/right, vertical ones top/bottom. */
function facing(a: DiagramNode, b: DiagramNode): [Side, Side] {
  const dx = b.x + W(b) / 2 - (a.x + W(a) / 2);
  const dy = b.y + H(b) / 2 - (a.y + H(a) / 2);
  const wide = Math.abs(dx) / (W(a) / 2 + W(b) / 2) > Math.abs(dy) / (H(a) / 2 + H(b) / 2);
  return wide
    ? dx >= 0
      ? ["right", "left"]
      : ["left", "right"]
    : dy >= 0
      ? ["bottom", "top"]
      : ["top", "bottom"];
}

/**
 * Which sides each edge uses, how far it is fanned along that side, and which
 * lane its elbow runs in. Edges leaving (or entering) the same side are sorted
 * by where their other end is, so the fan never crosses itself, and their
 * elbows take different lanes so three edges never share one trunk line.
 */
export function routeEdges(diagram: Diagram) {
  const byId = new Map(diagram.nodes.map((n) => [n.id, n]));
  const slots = new Map<string, string[]>(); // "node:side" -> edge ids
  const sides = new Map<string, { s: Side; t: Side }>();
  for (const e of diagram.edges) {
    const [fs, ft] = facing(byId.get(e.from)!, byId.get(e.to)!);
    const s = e.fromSide ?? fs;
    const t = e.toSide ?? ft;
    sides.set(e.id, { s, t });
    for (const key of [`${e.from}:${s}`, `${e.to}:${t}`]) {
      slots.set(key, [...(slots.get(key) ?? []), e.id]);
    }
  }
  const mid = (n: DiagramNode, side: Side) =>
    side === "left" || side === "right" ? n.y + H(n) / 2 : n.x + W(n) / 2;
  const other = new Map(diagram.edges.map((e) => [e.id, e]));
  for (const [key, ids] of slots) {
    const [nodeId, side] = key.split(":") as [string, Side];
    ids.sort((x, y) => {
      const key2 = (id: string) => {
        const e = other.get(id)!;
        const far = byId.get(e.from === nodeId ? e.to : e.from)!;
        return mid(far, side);
      };
      return key2(x) - key2(y);
    });
  }
  const rank = (key: string, id: string) => {
    const list = slots.get(key)!;
    return { i: list.indexOf(id), n: list.length };
  };
  const offset = (key: string, id: string) => {
    const { i, n } = rank(key, id);
    return (i - (n - 1) / 2) * FAN;
  };
  return diagram.edges.map((e) => {
    const { s, t } = sides.get(e.id)!;
    const sk = `${e.from}:${s}`;
    const { i, n } = rank(sk, e.id);
    // Targets that sit beyond the source (down or right) turn nearest-first
    // at the far lane; targets before it mirror that.
    const from = byId.get(e.from)!;
    const to = byId.get(e.to)!;
    const forward = mid(to, s) >= mid(from, s);
    const f = n > 1 ? i / (n - 1) : 0.5;
    const lane = n > 1 ? (forward ? 0.85 - 0.7 * f : 0.15 + 0.7 * f) : 0.5;
    return {
      id: e.id,
      s,
      t,
      sOff: offset(sk, e.id),
      tOff: offset(`${e.to}:${t}`, e.id),
      lane,
    };
  });
}

const NODE_ICON: Record<string, typeof BoxIcon> = {
  app: AppWindowIcon,
  browser: GlobeIcon,
  idp: KeyRoundIcon,
  okta: KeyRoundIcon,
  inbox: BellIcon,
  next: UserRoundIcon,
  gateway: WaypointsIcon,
  cognito: KeyRoundIcon,
  lambda: SquareFunctionIcon,
};
const HAS_GLYPH = new Set(["client", "api"]);

export type NodeState = "live" | "idle" | "down";

/** What a node shows on a step. Steps without the newer fields resolve to the old live/idle look. */
export function nodeView(step: DiagramStep, node: DiagramNode) {
  const text = step.nodeText?.[node.id];
  const state: NodeState = step.downNodes?.includes(node.id)
    ? "down"
    : step.activeNodes.includes(node.id)
      ? "live"
      : "idle";
  return {
    state,
    label: text?.label ?? node.label,
    sublabel: text?.sublabel ?? node.sublabel,
    held: step.heldAt === node.id,
  };
}

export function edgeView(step: DiagramStep, edge: DiagramEdge): "live" | "idle" | "cut" {
  if (step.cutEdges?.includes(edge.id)) return "cut";
  return step.activeEdges.includes(edge.id) ? "live" : "idle";
}

/**
 * The step where a node's current failure began, or -1 when it is up. The
 * failure marker is keyed on it, so it pulses when the failure lands and holds
 * through the steps after (demo-taste §24). It pulses again only when entered
 * from a step where the node was up, or when the diagram remounts.
 */
export function downSince(diagram: Diagram, index: number, nodeId: string): number {
  if (!diagram.steps[index]?.downNodes?.includes(nodeId)) return -1;
  let i = index;
  while (i > 0 && diagram.steps[i - 1].downNodes?.includes(nodeId)) i--;
  return i;
}

export function groupDown(step: DiagramStep, groupId: string): boolean {
  return step.downGroups?.includes(groupId) ?? false;
}

type CardData = {
  node: DiagramNode;
  view: ReturnType<typeof nodeView>;
  /** Keys the failure marker: the failure's first step when `stepIndex` is known, else the step title. */
  stepKey: string;
  callout?: string;
} & Record<string, unknown>;

/**
 * Supabase's own register: flat surfaces, 1px borders, one accent. Nothing is
 * tinted per product and nothing glows; the lit path is the brand green and
 * everything else is neutral. Products are told apart by their glyph and name.
 */
function Card({ data }: NodeProps<Node<CardData>>) {
  const { node, view, stepKey, callout } = data;
  const t = useCopy(CARD_COPY);
  const active = view.state === "live";
  const down = view.state === "down";
  const color = active ? "var(--brand)" : "var(--muted-foreground)";
  const Icon = NODE_ICON[node.id] ?? BoxIcon;
  const glyph = node.product ?? (HAS_GLYPH.has(node.id) ? node.id : null);
  const parts = view.sublabel?.split("·").map((p) => p.trim()).filter(Boolean) ?? [];
  return (
    <div
      data-testid={`arch-node-${node.id}`}
      data-active={active}
      data-state={view.state}
      className={cn(
        "relative rounded-lg border bg-card px-4 py-3.5 transition-[opacity,border-color,background-color] duration-300",
        down ? "border-destructive" : active ? "border-brand bg-brand/[0.06] opacity-100" : "opacity-70",
      )}
      style={{ width: W(node), minHeight: H(node) }}
    >
      {(["left", "right", "top", "bottom"] as Side[]).map((s) => (
        <Handle
          key={s}
          id={s}
          type="source"
          position={POSITION[s]}
          isConnectable={false}
          className="!size-0 !min-h-0 !min-w-0 !border-0 !bg-transparent"
        />
      ))}
      <div className="flex items-center gap-2.5">
        <span className="flex size-5 shrink-0 items-center justify-center" style={{ color }}>
          {glyph ? (
            <svg viewBox="-1.2 -1.2 18.4 19.2" className="size-[calc(var(--px)*36)]" aria-hidden>
              <ProductGlyphShapes product={glyph} color={color} />
            </svg>
          ) : (
            <Icon className="size-[calc(var(--px)*36)]" aria-hidden />
          )}
        </span>
        <p className={cn("min-w-0 text-[calc(var(--px)*37.3*var(--ts))] font-medium leading-tight text-foreground", down && "opacity-60")}>{view.label}</p>
        {node.gate ? (
          <ShieldCheckIcon
            className={cn("ml-auto size-[calc(var(--px)*36)] shrink-0", active && callout ? "text-warning-strong" : "text-muted-foreground")}
            aria-label={t.gate}
          />
        ) : null}
      </div>
      {down ? (
        <p className="mt-2 pl-[calc(var(--px)*60)] font-mono text-[calc(var(--px)*30.3*var(--ts))] leading-snug text-destructive">{t.unreachable}</p>
      ) : parts.length ? (
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 pl-[calc(var(--px)*60)] font-mono text-[calc(var(--px)*30.3*var(--ts))] leading-snug text-foreground/70">
          {parts.map((p) => (
            <span key={p} className="whitespace-nowrap">{p}</span>
          ))}
        </p>
      ) : null}
      {down ? (
        <>
          <span key={stepKey} className="absolute -right-3 -top-3 flex size-7 items-center justify-center" data-testid={`arch-down-${node.id}`}>
            <span className="failure-ping absolute inset-0 rounded-full bg-destructive motion-reduce:hidden" aria-hidden />
            <span className="relative flex size-7 items-center justify-center rounded-full bg-destructive text-white">
              <UnplugIcon className="size-4" aria-label={t.disconnected} />
            </span>
          </span>
        </>
      ) : null}
      {view.held ? (
        <span className="absolute -right-11 top-1/2 flex -translate-y-1/2 gap-1.5" data-testid={`arch-held-${node.id}`} aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className="size-2 rounded-full bg-brand" />
          ))}
        </span>
      ) : null}
      {node.gate && active && callout ? (
        <p
          className="mt-3 border-l-2 border-warning bg-warning/10 py-1.5 pl-3 pr-2 font-mono text-[calc(var(--px)*30.3*var(--ts))] leading-snug text-warning-strong"
          data-testid="arch-gate-callout"
        >
          {callout.replaceAll(" · ", ", ")}
        </p>
      ) : null}
    </div>
  );
}

type WireData = {
  label?: string;
  active: boolean;
  cut: boolean;
  replication: boolean;
  sOff: number;
  tOff: number;
  lane: number;
  sSide: Side;
  tSide: Side;
} & Record<string, unknown>;

function Wire({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<WireData>>) {
  const d = data!;
  const shift = (side: Side, off: number): [number, number] => (side === "left" || side === "right" ? [0, off] : [off, 0]);
  const [sdx, sdy] = shift(d.sSide, d.sOff);
  const [tdx, tdy] = shift(d.tSide, d.tOff);
  const sx = sourceX + sdx;
  const sy = sourceY + sdy;
  const tx = targetX + tdx;
  const ty = targetY + tdy;
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX: sx,
    sourceY: sy,
    targetX: tx,
    targetY: ty,
    sourcePosition,
    targetPosition,
    borderRadius: 18,
    offset: 28,
    stepPosition: d.lane,
  });
  const marker = `arrow-${id}`;
  return (
    <g
      data-testid={`arch-edge-${id}`}
      data-state={d.cut ? "cut" : d.active ? "live" : "idle"}
      className={cn(
        "transition-opacity duration-500",
        d.cut
          ? "text-destructive opacity-80"
          : d.active
            ? "text-brand opacity-100"
            : "text-muted-foreground/60 opacity-80 projector:text-muted-foreground/70",
      )}
    >
      <defs>
        <marker id={marker} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M1 1 L9 5 L1 9 z" fill="currentColor" />
        </marker>
      </defs>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={d.cut ? undefined : `url(#${marker})`}
        style={{
          stroke: "currentColor",
          strokeWidth: d.active || d.cut ? 2 : 1.25,
          strokeDasharray: d.cut ? "8 6" : d.replication ? "3 4" : undefined,
        }}
      />
      {d.active ? (
        <g className="motion-reduce:hidden">
          <circle r={3.5} fill="currentColor">
            <animateMotion dur="1.8s" repeatCount="indefinite" path={path} />
          </circle>
        </g>
      ) : null}
      {d.label && d.active ? (
        <EdgeLabelRenderer>
          <span
            className="pointer-events-none absolute rounded bg-background px-1.5 py-0.5 font-mono text-[calc(var(--px)*30.3*var(--ts))] leading-snug text-brand"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {d.label.replace(" · ", " ")}
          </span>
        </EdgeLabelRenderer>
      ) : null}
    </g>
  );
}

type BandData = { group: DiagramGroup; down: boolean } & Record<string, unknown>;

/** A zone drawn behind the cards: a quiet tinted area with a mono label. */
function Band({ data }: NodeProps<Node<BandData>>) {
  const { group, down } = data;
  return (
    <div
      data-testid={`arch-group-${group.id}`}
      data-down={down}
      className={cn("rounded-xl transition-colors duration-500", down ? "bg-destructive/[0.06]" : "bg-muted/50")}
      style={{ width: group.w, height: group.h }}
    >
      <p className="px-3 pt-2 font-mono text-[calc(var(--px)*28*var(--ts))] text-muted-foreground">{group.label}</p>
    </div>
  );
}

const NODE_TYPES = { card: Card, band: Band };
const EDGE_TYPES = { wire: Wire };

/** Refit when the container changes size; fitView alone only runs on mount. */
function Refit({ box }: { box: React.RefObject<HTMLDivElement | null> }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => fitView({ padding: 0.06, maxZoom: 4, duration: 0 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [box, fitView]);
  return null;
}

export default function FlowDiagram({
  diagram,
  step,
  stepIndex,
}: {
  diagram: Diagram;
  step: DiagramStep;
  /** Lets a failure marker hold across steps instead of replaying; optional for existing callers. */
  stepIndex?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const routes = useMemo(() => routeEdges(diagram), [diagram]);

  const bands: Node<BandData>[] = (diagram.groups ?? []).map((g) => ({
    id: `group-${g.id}`,
    type: "band",
    position: { x: g.x, y: g.y },
    data: { group: g, down: groupDown(step, g.id) },
    zIndex: -1,
    draggable: false,
    selectable: false,
    focusable: false,
  }));
  const cards: Node<CardData>[] = diagram.nodes.map((n) => ({
    id: n.id,
    type: "card",
    position: { x: n.x, y: n.y },
    data: {
      node: n,
      view: nodeView(step, n),
      stepKey: stepIndex === undefined ? step.title : `${n.id}-${downSince(diagram, stepIndex, n.id)}`,
      callout: step.gateCallout,
    },
    draggable: false,
    selectable: false,
    focusable: false,
  }));
  const nodes: Node[] = [...bands, ...cards];
  const edges: Edge<WireData>[] = diagram.edges.map((e) => {
    const r = routes.find((x) => x.id === e.id)!;
    return {
      id: e.id,
      type: "wire",
      source: e.from,
      target: e.to,
      sourceHandle: r.s,
      targetHandle: r.t,
      selectable: false,
      focusable: false,
      data: {
        label: e.label,
        active: edgeView(step, e) === "live",
        cut: edgeView(step, e) === "cut",
        replication: e.style === "replication",
        sOff: r.sOff,
        tOff: r.tOff,
        lane: r.lane,
        sSide: r.s,
        tSide: r.t,
      },
    };
  });

  // The diagram is laid out in its own pixels and zoomed to fit, so its type is sized in those pixels too (the old
  // frame's: --px 0.5 gives 12px small text), not the wall's; the zoom then scales it all together.
  return (
    <div ref={box} className="h-full w-full" style={{ ["--px" as string]: "0.5px", ["--ts" as string]: "0.86" }} role="img" aria-label={step.title}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        connectionMode={ConnectionMode.Loose}
        fitView
        fitViewOptions={{ padding: 0.06, maxZoom: 4 }}
        minZoom={0.2}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag={false}
        panOnScroll={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
        className="!bg-transparent"
      >
        <Background variant={BackgroundVariant.Dots} gap={26} size={1} color="color-mix(in oklab, var(--foreground) 10%, transparent)" />
        <Refit box={box} />
      </ReactFlow>
    </div>
  );
}

const CARD_COPY = copy({
  en: { gate: "RLS gate", unreachable: "unreachable", disconnected: "disconnected" },
  ja: { gate: "RLS ゲート", unreachable: "応答なし", disconnected: "切断" },
});
