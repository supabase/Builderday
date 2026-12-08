"use client";
/* The console's proofs, kept as they were there (supabase/explain-demo-console app/demos/platform-tour/proofs.tsx).
   Three effects reset state as the console wrote them; Builder Day's stricter React rules flag them. */
/* eslint-disable react-hooks/set-state-in-effect */

/**
 * Live proof panels for the platform tour. Every artifact they create is
 * session-scoped (slug from /api/tour/session) so concurrent presenters
 * never collide, and cleanup on reset keeps the tour endlessly re-runnable.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { ImageUp, Table2 } from "lucide-react";
import { createClient, createRealtimePeer, tourFetch } from "@/components/tour/client";
import { at } from "@/lib/routes";
import { Button } from "@/components/tour/button";
import { studioFor } from "@/lib/tour/config";
import { useTenant } from "@/components/tour/tenant";
import { cn } from "@/lib/tour/utils";
import { BrandChip } from "@/components/tour/brand-chip";
import type { TourOpener } from "@/lib/tour/stack";
import { ProductGlyph } from "@/components/tour/product-glyph";
import type { SupabaseProduct } from "@/lib/tour/demo-types";
import { customerLogoBase } from "@/lib/tour/branding-urls";
import { brandSlug } from "@/lib/tour/logos";
import snippets from "@/lib/tour/snippets.generated.json";
import {
  WORLD_BOARD_TILES,
  WORLD_CAST,
  WORLD_DESKTOP_FILES,
  WORLD_SPACE_DIR,
  WORLD_OPS_NOTES,
  WORLD_VECTOR_QUERY,
  worldFor,
} from "@/lib/tour/world";
import type { OpenerData, TourFacts, TourStats } from "@/lib/tour/types";
import { multigresDiagramFor } from "@/lib/tour/multigres";
import { useCopy, useLocale } from "@/lib/tour/i18n/locale-context";
import { PROOF_COPY } from "./proofs.copy";
import { loadFlowDiagram } from "@/components/tour/flow-diagram-loader";

const FlowDiagram = dynamic(loadFlowDiagram, { ssr: false });

/* ── opener ─────────────────────────────────────────────────────────── */

/* The opener's facts and logos: fetched once per page and kept (in memory and in localStorage), so the chapter paints
   at once on any visit after the first. prefetchStats() starts it early: the tour calls it when any chapter shows. */
const STATS_KEY = "tour-stats-v1";
let statsMemo: OpenerData | null = null;
let statsFlight: Promise<OpenerData | null> | null = null;
function cachedStats(): OpenerData | null {
  if (statsMemo) return statsMemo;
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STATS_KEY) : null;
    if (raw) statsMemo = JSON.parse(raw) as OpenerData;
  } catch { /* private mode or bad JSON: fetch */ }
  return statsMemo;
}
export function prefetchStats(): Promise<OpenerData | null> {
  if (statsFlight) return statsFlight;
  statsFlight = tourFetch("/api/tour/stats")
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { facts?: TourFacts | null; logos?: Record<string, string> } | null) => {
      if (!d?.facts) return cachedStats();
      statsMemo = { facts: d.facts, logos: d.logos ?? {} };
      try { localStorage.setItem(STATS_KEY, JSON.stringify(statsMemo)); } catch { /* full or blocked */ }
      return statsMemo;
    })
    .catch(() => cachedStats());
  return statsFlight;
}

export function StatsProof({ initial }: { initial?: OpenerData | null }) {
  const t = useCopy(PROOF_COPY);
  const [data, setData] = useState<OpenerData | null>(() => (initial?.facts ? initial : cachedStats()));

  useEffect(() => {
    if (initial?.facts) return;
    let live = true;
    // a cached copy paints now; the fetch (shared, once per page) refreshes it
    void prefetchStats().then((d) => { if (live && d) setData(d); });
    return () => { live = false; };
  }, [initial]);

  const facts = data?.facts;
  const [devValue] = (facts?.developers ?? "").split(" ");
  const [starValue, ...starRest] = (facts?.stars ?? "").split(" ");
  const face = "[font-family:var(--bd-face)]";
  const kicker = cn("text-[calc(var(--px)*40)] uppercase leading-[1.2] tracking-[0.02em] text-muted-foreground", face);

  return (
    <div className="grid grid-cols-[calc(var(--px)*700)_1fr] items-end gap-[calc(var(--px)*96)]">
      <div className="flex flex-col">
        {devValue ? (
          <p className={cn("float-in -ml-[0.06em] text-[calc(var(--px)*280)] font-medium leading-[0.85] tracking-[-0.03em]", face)}>{devValue}</p>
        ) : (
          <span className="block h-[calc(var(--px)*238)] w-[calc(var(--px)*560)] animate-pulse bg-muted" aria-hidden />
        )}
        <p className={cn(kicker, "mt-6")}>Developers on Supabase</p>
        <p className={cn("mt-2 text-[calc(var(--px)*48)] text-brand", face)}>+10M since March</p>
        <p className={cn(kicker, "mt-24")}>
          {starValue ? <><span className="text-foreground">{starValue}</span> {t.factLabel(starRest.join(" "))}</> : "\u00A0"}
        </p>
      </div>
      <AreaGrowth />
    </div>
  );
}

/* The logo wall: supabase.com's own customer marks (apps/www/public/images/logos/publicity), shipped with the site in
   public/tour-logos/customers so it paints at once. Every mark shares one 114x60 box, so one size fits them all;
   each is drawn in the theme's ink so the wall reads as one set. */
const CUSTOMERS: [name: string, file: string][] = [
  ["GitHub", "github"],
  ["Mozilla", "mozilla"],
  ["1Password", "1password"],
  ["PwC", "pwc"],
  ["Figma", "figma"],
  ["Lovable", "lovable"],
  ["Bolt", "bolt"],
  ["v0", "v0"],
  ["Udio", "udio"],
  ["Pika", "pika"],
  ["Gopuff", "gopuff"],
  ["LangChain", "langchain"],
  ["Resend", "resend"],
  ["Chatbase", "chatbase"],
  ["Mobbin", "mobbin"],
  ["Submagic", "submagic"],
  ["Gumloop", "gumloop"],
  ["Humata", "humata"],
];
/* marks that read heavier than the rest at the same box size */
const SHRINK: Record<string, number> = { bolt: 0.7, v0: 0.7 };
export function CustomerWall() {
  return (
    <ul className="grid grid-cols-6 gap-1.5">
      {CUSTOMERS.map(([name, file]) => (
        <li key={file} className="flex h-[calc(var(--px)*184)] items-center justify-center rounded-[calc(var(--px)*4)] bg-foreground/[0.035] px-[calc(var(--px)*40)] py-[calc(var(--px)*40)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={at(`/tour-logos/customers/${file}.svg`)}
            alt={name}
            style={SHRINK[file] ? { transform: `scale(${SHRINK[file]})` } : undefined}
            className="h-full w-full object-contain opacity-90 [filter:brightness(0)_invert(1)] projector:[filter:brightness(0)]"
          />
        </li>
      ))}
    </ul>
  );
}

/* Developers on Supabase, in millions, one bar a quarter from Q2 2020 to Q4 2026. Read off the company's public growth
   chart (17M by late 2026); the shape is the point, so the values are rounded. */
const GROWTH: number[] = [
  0, 0.01, 0.02, 0.03, 0.05, 0.07, 0.09, 0.11, 0.14, 0.17, 0.2, 0.25, 0.32, 0.4, 0.5, 0.62, 0.75, 0.85, 1.0, 1.4,
  2.3, 4.0, 5.5, 7.0, 10.8, 13.9, 17.0,
];
/* The growth as a plain line-and-area chart: one green line, a soft fill under it, the last point marked. SVG in a
   1000x400 box stretched to its frame; the line keeps its width (non-scaling stroke). */
function AreaGrowth() {
  const W = 1000, H = 400, max = 20;
  const x = (i: number) => (i / (GROWTH.length - 1)) * 100;
  const y = (v: number) => 100 - (v / max) * 100;
  const pts = GROWTH.map((v, i) => [(x(i) / 100) * W, (y(v) / 100) * H] as const);
  // a smooth curve through the points (Catmull-Rom as cubic Béziers), never dipping below the baseline
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(p1[1] + (p2[1] - p0[1]) / 6, H)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(p2[1] - (p3[1] - p1[1]) / 6, H)];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  const face = "[font-family:var(--bd-face)]";
  // March 2026 (7M, the tweet before this one) and now (17M): the two points the "+10M since March" line is about
  const marks = [
    { i: 23, label: "7M", sub: "March", tone: "text-foreground" },
    { i: GROWTH.length - 1, label: "17M", sub: "Now", tone: "text-brand" },
  ];
  const years = [2021, 2022, 2023, 2024, 2025, 2026];
  return (
    <figure aria-label="Developers on Supabase, 2020 to 2026: 7 million in March 2026, 17 million now" className="flex flex-col">
      <div className="relative mr-[calc(var(--px)*110)] h-[calc(var(--px)*480)]">
        {[5, 10, 15].map((m) => (
          <span key={m} className="absolute inset-x-0 border-t border-foreground/10" style={{ top: `${y(m)}%` }} aria-hidden>
            <span className={cn("absolute left-full -translate-y-1/2 pl-[calc(var(--px)*20)] text-[calc(var(--px)*30)] text-muted-foreground", face)}>{m}M</span>
          </span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="growth-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.45" />
              <stop offset="100%" stopColor="var(--brand)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={`${d} L${W},${H} L0,${H} Z`} fill="url(#growth-fill)" />
          <path d={d} fill="none" stroke="var(--brand)" strokeWidth={5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          <line x1="0" y1={H} x2={W} y2={H} stroke="var(--foreground)" strokeOpacity="0.3" vectorEffect="non-scaling-stroke" />
        </svg>
        {marks.map((m) => (
          <span key={m.label} className="absolute" style={{ left: `${x(m.i)}%`, top: `${y(GROWTH[m.i])}%` }}>
            <span className="absolute size-[calc(var(--px)*22)] -translate-x-1/2 -translate-y-1/2 rounded-full border-[calc(var(--px)*5)] border-brand bg-background" />
            <span className={cn("absolute bottom-[calc(var(--px)*24)] right-[calc(var(--px)*20)] whitespace-nowrap text-right leading-[1.1]", face)}>
              <span className={cn("block text-[calc(var(--px)*48)]", m.tone)}>{m.label}</span>
              <span className="block text-[calc(var(--px)*28)] uppercase text-muted-foreground">{m.sub}</span>
            </span>
          </span>
        ))}
      </div>
      <div className={cn("relative mr-[calc(var(--px)*110)] mt-4 h-[calc(var(--px)*40)] text-[calc(var(--px)*30)] text-muted-foreground", face)} aria-hidden>
        {years.map((yr) => (
          <span key={yr} className="absolute -translate-x-1/2" style={{ left: `${x(4 * (yr - 2020) - 2)}%` }}>{yr}</span>
        ))}
      </div>
    </figure>
  );
}


/* ── database: create table → instant API, plus the RLS flash ───────── */

interface TableResult {
  table: string;
  restPath: string;
  rows: { id: number; title: string; body: string }[];
  readToken?: string | null;
}

/** One derived artifact's state. Panels are pre-sized, so the frame never
 *  collapses and re-expands as each receipt lands. */
type ReceiptState = "waiting" | "running" | "done" | "failed";

interface Receipts {
  rest: {
    state: ReceiptState;
    status?: number;
    contentRange?: string | null;
    titles?: string[];
    rows?: { id: number; title: string | null; body: string | null }[];
    error?: string;
  };
  types: { state: ReceiptState; type?: string; error?: string };
  rls: {
    state: ReceiptState;
    status?: number;
    code?: string;
    message?: string;
    error?: string;
  };
}

const EMPTY_RECEIPTS: Receipts = {
  rest: { state: "waiting" },
  types: { state: "waiting" },
  rls: { state: "waiting" },
};

/**
 * Chapter 2: one line of SQL, three derived artifacts.
 *
 * The single lever creates a session-namespaced table. Every panel after it
 * fills when its own real call returns, so the cascade's timing belongs to the
 * platform rather than to a setTimeout. The REST read and the anon denial are
 * this browser's own HTTPS requests (visible in devtools), and the row type
 * comes from the Management API's generator.
 *
 * There was a fourth panel here: a postgres_changes subscription to the table
 * that had just been created. It was the wrong room for it. The subscription
 * had to boot a cold Realtime tenant AND wait for a publication member added
 * seconds earlier, so the tour's slowest, least reliable moment sat in its
 * densest chapter — and the proof it produced was a Realtime proof anyway.
 * It now lives in the Realtime chapter, on a permanently published table,
 * behind two sockets that are already open. See RealtimeDuet.
 */
type NoteRow = { id: number; title: string | null; body: string | null; owner?: string | null };
type TableLog = {
  n: number;
  at: Date;
  who?: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  ok: boolean;
  note?: string;
};
type RowFlash = { id: number | "all"; kind: "new" | "edit" | "delete" | "select" | "refused" } | null;

const ROW_CLEAR = "rgba(0, 0, 0, 0)";
const ROW_GREEN = "rgba(62, 207, 142, 0.28)";
const ROW_ORANGE = "rgba(245, 158, 11, 0.28)";
const ROW_RED = "rgba(239, 68, 68, 0.3)";
const ROW_BLUE = "rgba(59, 130, 246, 0.22)";

/** A row's colour for what just happened to it: blue for a read, green fades out
    of a new row, orange out of an edited one, red flickers on a row being deleted
    and fades out of one the database refused to change. */
function rowLight(kind: NonNullable<RowFlash>["kind"] | null, index = 0) {
  if (kind === "select") {
    return {
      opacity: 1,
      y: 0,
      backgroundColor: [ROW_BLUE, ROW_CLEAR],
      transition: { duration: 0.8, ease: "easeOut" as const, delay: index * 0.06 },
    };
  }
  if (kind === "new" || kind === "edit" || kind === "refused") {
    return {
      opacity: 1,
      y: 0,
      backgroundColor: [kind === "new" ? ROW_GREEN : kind === "edit" ? ROW_ORANGE : ROW_RED, ROW_CLEAR],
      transition: { duration: 1.2, ease: "easeOut" as const, opacity: { duration: 0.25 }, y: { duration: 0.25 } },
    };
  }
  if (kind === "delete") {
    return {
      opacity: [1, 0.35, 1, 0.35, 1],
      y: 0,
      backgroundColor: ROW_RED,
      transition: { duration: 0.6, ease: "linear" as const },
    };
  }
  return { opacity: 1, y: 0, backgroundColor: ROW_CLEAR, transition: { duration: 0.25, ease: "easeOut" as const } };
}

const SAMPLE_NOTES = [
  { title: "Book the venue", body: "Ask about the projector" },
  { title: "Order coffee", body: "Oat milk for forty" },
  { title: "Print badges", body: "Names and handles" },
  { title: "Test the wifi", body: "Every floor" },
  { title: "Charge the mics", body: "Spare batteries too" },
];

// the session suffix keeps tables apart in the database; the wall shows the plain name
const plainTable = (text: string) => text.replace(/notes_[a-z0-9…]+/gi, "notes");

/* The table the Database slide made, kept for the Auth slide: the deck unmounts
   a slide when it leaves, and the Auth slide carries the same table on. */
type SharedTable = { result: TableResult; token: string; elapsed: number | null };
let sharedTable: SharedTable | null = null;
const sharedTableListeners = new Set<() => void>();
function setSharedTable(next: SharedTable) {
  sharedTable = next;
  sharedTableListeners.forEach((l) => l());
}
function useSharedTable() {
  return useSyncExternalStore(
    (l) => {
      sharedTableListeners.add(l);
      return () => sharedTableListeners.delete(l);
    },
    () => sharedTable,
    () => null
  );
}

/**
 * A live table and the log of its API. Every button is one real request from
 * this browser to the table's REST endpoint, sent with `token` (or signed out,
 * with the publishable key alone), then a fresh read, so the rows on the wall
 * are always the database's answer. Row-level security decides what each
 * request may do; a write it refuses lights its row red and logs in red.
 */
function TableConsole({
  table,
  token,
  who,
  owners,
  rowActions = false,
  before,
  aside,
}: {
  table: string | null;
  token: string | null;
  who?: string;
  owners?: Record<string, string>;
  rowActions?: boolean;
  before?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  const t = useCopy(PROOF_COPY);
  const { supabaseUrl: restUrl, publishableKey: anonKey } = useTenant();
  const [rows, setRows] = useState<NoteRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<TableLog[]>([]);
  const [flash, setFlash] = useState<RowFlash>(null);
  const logSeq = useRef(0);
  const bearer = token ?? anonKey;

  const addLog = useCallback((entry: Omit<TableLog, "n" | "at">) => {
    logSeq.current += 1;
    const next = { ...entry, n: logSeq.current, at: new Date() };
    setLogs((prev) => [next, ...prev].slice(0, 8));
  }, []);

  const load = useCallback(async () => {
    if (!table) return 0;
    try {
      const res = await fetch(`${restUrl}/rest/v1/${table}?select=*&order=id.desc`, {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${bearer}`,
          // The table lives in `tour`, so PostgREST needs the profile header to look outside `public`.
          "Accept-Profile": "tour",
        },
      });
      const json = await res.json().catch(() => null);
      setRows(Array.isArray(json) ? (json as NoteRow[]) : []);
      return res.status;
    } catch {
      setRows([]);
      return 0;
    }
  }, [anonKey, bearer, restUrl, table]);

  // reads again whenever the table or the person changes: signed out, the rows go
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!flash || flash.kind === "delete") return;
    const id = setTimeout(() => setFlash(null), 1400);
    return () => clearTimeout(id);
  }, [flash]);

  async function select() {
    if (!table) return;
    setBusy(true);
    try {
      const t0 = performance.now();
      const status = await load();
      addLog({ who, method: "GET", path: `/rest/v1/${table}`, status, ms: Math.round(performance.now() - t0), ok: status > 0 && status < 300 });
      // a read touches every row, so every row lights in turn, top to bottom
      setFlash({ id: "all", kind: "select" });
    } finally {
      setBusy(false);
    }
  }

  async function write(method: "POST" | "PATCH" | "DELETE", target?: NoteRow) {
    if (!table) return;
    if (method !== "POST" && !target) return;
    setBusy(true);
    try {
      const filter = target ? `?id=eq.${target.id}` : "";
      const pick = SAMPLE_NOTES[Math.floor(Math.random() * SAMPLE_NOTES.length)];
      const body =
        method === "POST" ? pick : method === "PATCH" ? { title: `${target!.title ?? ""} (edited)` } : undefined;
      // a row on its way out flickers red before the request goes
      if (method === "DELETE") {
        setFlash({ id: target!.id, kind: "delete" });
        await new Promise((r) => setTimeout(r, 650));
      }
      const t0 = performance.now();
      const res = await fetch(`${restUrl}/rest/v1/${table}${filter}`, {
        method,
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${bearer}`,
          "Content-Type": "application/json",
          "Content-Profile": "tour",
          // the changed rows come back, so a write row-level security filtered to nothing reads as refused
          Prefer: "return=representation",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const ms = Math.round(performance.now() - t0);
      const json = await res.json().catch(() => null);
      const changed = Array.isArray(json) ? (json as NoteRow[]) : [];
      const refused = !res.ok || changed.length === 0;
      addLog({
        who,
        method,
        path: `/rest/v1/${table}${filter}`,
        status: res.status,
        ms,
        ok: !refused,
        note: res.ok && refused ? t.noRows : undefined,
      });
      await load();
      if (refused) setFlash(target ? { id: target.id, kind: "refused" } : null);
      else if (method === "POST") setFlash({ id: changed[0].id, kind: "new" });
      else if (method === "PATCH") setFlash({ id: target!.id, kind: "edit" });
      else setFlash(null);
    } finally {
      setBusy(false);
    }
  }

  const top = rows?.[0];
  const label = plainTable(table ?? "notes_…");
  const showOwner = !!owners;

  return (
    <div className="space-y-4" data-testid={table ? "tour-table-result" : undefined}>
      {/* One fixed-height row holds either what comes before the table or its
          methods, so the swap costs no vertical movement. */}
      <div className={cn("h-9 items-center gap-3", table ? "grid sm:grid-cols-2" : "flex")}>
        {table ? (
          <>
            <div className="flex items-center gap-2" data-testid="tour-table-methods">
              <Button disabled={busy} onClick={() => void select()}>
                {t.methodSelect}
              </Button>
              <Button disabled={busy} onClick={() => void write("POST")}>
                {t.methodInsert}
              </Button>
              {rowActions ? null : (
                <>
                  <Button disabled={busy || !top} onClick={() => void write("PATCH", top)}>
                    {t.methodUpdate}
                  </Button>
                  <Button disabled={busy || !top} onClick={() => void write("DELETE", top)}>
                    {t.methodDelete}
                  </Button>
                </>
              )}
            </div>
            {aside}
          </>
        ) : (
          before
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Receipt
          testId="tour-receipt-rest"
          label={
            <span className="flex items-center gap-2.5">
              <span className="grid size-7 place-items-center rounded-md bg-muted">
                <Table2 className="size-4 text-foreground" strokeWidth={1.75} />
              </span>
              {label}
            </span>
          }
          state={table ? (rows ? "done" : "running") : "waiting"}
          call={plainTable(`${restUrl}/rest/v1/${table ?? "notes_…"}`)}
        >
          {rows ? (
            // the table itself, as the API returned it, edge to edge in the box
            <table className="-mx-4 mt-3 w-[calc(100%+var(--spacing)*8)] table-fixed border-collapse text-left">
              <thead>
                <tr className="border-y bg-foreground/[0.04] text-[calc(var(--px)*13)] uppercase tracking-[0.08em] text-muted-foreground">
                  <th className="w-[calc(var(--px)*72)] py-2 pl-4 font-medium">id</th>
                  <th className="py-2 pr-3 font-medium">title</th>
                  <th className="py-2 pr-4 font-medium">body</th>
                  {showOwner ? <th className="w-[calc(var(--px)*96)] py-2 pr-4 font-medium">{t.owner}</th> : null}
                  {rowActions ? <th className="w-[calc(var(--px)*150)] py-2 pr-4" /> : null}
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {rows.map((r, i) => (
                    <motion.tr
                      key={r.id}
                      // position only: a scaled layout animation squashes the row
                      layout="position"
                      initial={{ opacity: 0, y: -8 }}
                      animate={rowLight(flash && (flash.id === r.id || flash.id === "all") ? flash.kind : null, i)}
                      exit={{ opacity: 0, transition: { duration: 0.2 } }}
                      className="border-b last:border-0"
                    >
                      <td className="py-2 pl-4 text-muted-foreground">{r.id}</td>
                      <td className="truncate py-2 pr-3">{r.title}</td>
                      <td className="truncate py-2 pr-4 text-muted-foreground">{r.body}</td>
                      {showOwner ? (
                        <td className="truncate py-2 pr-4">{(r.owner && owners![r.owner]) ?? "—"}</td>
                      ) : null}
                      {rowActions ? (
                        <td className="py-1 pr-4 text-right">
                          <span className="inline-flex gap-3">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void write("PATCH", r)}
                              className="text-muted-foreground hover:text-foreground disabled:opacity-50"
                            >
                              {t.methodEdit}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void write("DELETE", r)}
                              className="text-muted-foreground hover:text-foreground disabled:opacity-50"
                            >
                              {t.methodDelete}
                            </button>
                          </span>
                        </td>
                      ) : null}
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          ) : null}
        </Receipt>

        <Receipt testId="tour-table-logs" state={logs.length ? "done" : table ? "running" : "waiting"}>
          <ul className="-mx-4 -mt-2">
            <AnimatePresence initial={false}>
              {logs.map((l) => (
                <motion.li
                  key={l.n}
                  layout="position"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                  className={cn(
                    "grid gap-3 border-b px-4 py-2 last:border-0",
                    showOwner
                      ? "grid-cols-[calc(var(--px)*112)_calc(var(--px)*72)_calc(var(--px)*80)_1fr_calc(var(--px)*48)_calc(var(--px)*72)]"
                      : "grid-cols-[calc(var(--px)*120)_calc(var(--px)*92)_1fr_calc(var(--px)*56)_calc(var(--px)*72)]"
                  )}
                >
                  <span className="text-muted-foreground">{l.at.toLocaleTimeString([], { hour12: false })}</span>
                  {showOwner ? <span className="truncate">{l.who}</span> : null}
                  <span>{l.method}</span>
                  <span className="truncate text-muted-foreground">{plainTable(l.path)}</span>
                  <span className={l.ok ? "text-brand" : "text-destructive"}>{l.status}</span>
                  <span className={cn("text-right", l.note ? "text-destructive" : "text-muted-foreground")}>
                    {l.note ?? `${l.ms}ms`}
                  </span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </Receipt>
      </div>
    </div>
  );
}

/**
 * Chapter 2: a table created live, then edited from the wall through its API.
 * The browser's requests run as the first tour customer, who owns the rows the
 * table starts with. The table is kept for the Auth slide, which carries it on.
 */
export function TableProof({ sessionSlug }: { sessionSlug: string | null }) {
  const t = useCopy(PROOF_COPY);
  const kept = useSharedTable();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { publishableKey: anonKey } = useTenant();
  const result = kept?.result ?? null;

  async function create(slug: string) {
    setBusy(true);
    setError(null);
    const started = performance.now();
    try {
      const res = await tourFetch("/api/tour/table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSlug: slug }),
      });
      if (!res.ok) throw new Error(await res.text());
      const created = (await res.json()) as TableResult;
      const {
        data: { session },
      } = await createClient().auth.getSession();
      setSharedTable({
        result: created,
        token: session?.access_token ?? created.readToken ?? anonKey,
        elapsed: Math.round(performance.now() - started),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "table creation failed");
    } finally {
      setBusy(false);
    }
  }

  // Checkpoint 2 reveals the table prepared earlier. It is a key rather than a
  // control on the slide: the fallback is the presenter's, not the room's.
  const createRef = useRef(create);
  useEffect(() => {
    createRef.current = create;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "2" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (busy || result) return;
      void createRef.current("fallback");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, result]);

  return (
    <TableConsole
      table={result?.table ?? null}
      token={kept?.token ?? null}
      before={
        <>
          <Button
            onClick={() => sessionSlug && create(sessionSlug)}
            disabled={busy || !sessionSlug}
            data-testid="tour-create-table"
          >
            {busy ? t.creating : t.createTable}
          </Button>
          {error ? <p className="text-sm text-destructive">{t.err(error)}</p> : null}
        </>
      }
      aside={
        result ? (
          <p className="flex items-baseline gap-4 font-mono text-sm">
            <span>
              <span className="text-muted-foreground">{t.created}</span> tour.{plainTable(result.table)}
            </span>
            {kept?.elapsed != null ? (
              <span className="text-muted-foreground">{t.liveApi((kept.elapsed / 1000).toFixed(1))}</span>
            ) : null}
          </p>
        ) : null
      }
    />
  );
}

type TablePerson = { key: string; name: string; sub: string; token: string };

/**
 * The Auth chapter: the Database slide's table, carried on, with a person to
 * sign in as. Signed out, row-level security hides every row. Signed in, anyone
 * reads every row, adds rows as themselves, and changes or deletes only their
 * own: an edit or delete on someone else's row comes back with no rows changed.
 */
export function AuthTableProof() {
  const t = useCopy(PROOF_COPY);
  const kept = useSharedTable();
  const [people, setPeople] = useState<TablePerson[] | null>(null);
  const [who, setWho] = useState<string>(WORLD_CAST[0].key);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await tourFetch("/api/tour/table/people", { method: "POST" });
        const json = (await res.json()) as { people?: TablePerson[]; error?: string };
        if (!res.ok || !json.people) throw new Error(json.error ?? "sign-in failed");
        if (live) setPeople(json.people);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "sign-in failed");
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const person = people?.find((p) => p.key === who) ?? null;
  const signedOut = who === "out";
  const owners = Object.fromEntries((people ?? []).map((p) => [p.sub, p.name]));
  const ready = signedOut || !!person;
  const choices = [{ key: "out", name: t.signedOut }, ...(people ?? [])];

  return (
    <div className="space-y-4">
      <div className="flex h-9 items-center gap-2" data-testid="tour-auth-who">
        <span className="mr-2 text-sm text-muted-foreground">{t.whoLabel}</span>
        {choices.map((c) => (
          <Button
            key={c.key}
            variant={who === c.key ? "default" : "secondary"}
            onClick={() => setWho(c.key)}
          >
            {c.name}
          </Button>
        ))}
        {error ? <p className="ml-2 text-sm text-destructive">{t.err(error)}</p> : null}
      </div>
      <TableConsole
        table={kept && ready ? kept.result.table : null}
        token={signedOut ? null : person?.token ?? null}
        who={signedOut ? t.signedOut : person?.name}
        owners={owners}
        rowActions
        before={
          <p className="text-sm text-muted-foreground">{kept ? t.signingIn : t.createFirst}</p>
        }
      />
    </div>
  );
}

type TeamNote = { id: number; title: string; owner: string; ownerName: string };
type TeamAsk = { rows: number[] | null; status: number; ms: number };

const TEAM_NOTES_POLICY = `create policy "notes are their owner's"
  on tour.team_notes for select to authenticated
  using (owner = auth.uid());`;

/**
 * The second Auth slide: the people on the left each select from the same
 * notes table, and the table on the right lights the rows each one got back.
 * Every Select is this browser's own request to the table's API, sent with
 * that person's token (or signed out, with none), so the rows lit are the ones
 * row-level security returned, judged by the policy above the table.
 */
export function TeamNotesProof() {
  const t = useCopy(PROOF_COPY);
  const { supabaseUrl: restUrl, publishableKey: anonKey } = useTenant();
  const [notes, setNotes] = useState<TeamNote[] | null>(null);
  const [people, setPeople] = useState<TablePerson[] | null>(null);
  const [asks, setAsks] = useState<Record<string, TeamAsk>>({});
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [n, p] = await Promise.all([
          tourFetch("/api/tour/notes", { method: "POST" }).then((r) => r.json()),
          tourFetch("/api/tour/table/people", { method: "POST" }).then((r) => r.json()),
        ]);
        if (!live) return;
        if (!n.rows || !p.people) throw new Error(n.error ?? p.error ?? "load failed");
        setNotes(n.rows as TeamNote[]);
        setPeople(p.people as TablePerson[]);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "load failed");
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const choices = [{ key: "out", name: t.signedOut, token: null as string | null }, ...(people ?? [])];

  async function ask(key: string, token: string | null) {
    setBusy(key);
    setActive(key);
    try {
      const t0 = performance.now();
      const res = await fetch(`${restUrl}/rest/v1/team_notes?select=id`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${token ?? anonKey}`, "Accept-Profile": "tour" },
      });
      const json = await res.json().catch(() => null);
      setAsks((a) => ({
        ...a,
        [key]: {
          rows: Array.isArray(json) ? (json as { id: number }[]).map((r) => r.id) : null,
          status: res.status,
          ms: Math.round(performance.now() - t0),
        },
      }));
    } finally {
      setBusy(null);
    }
  }

  const lit = active ? asks[active]?.rows ?? null : null;
  const total = notes?.length ?? 0;

  return (
    <div className="grid grid-cols-[calc(var(--px)*520)_1fr] gap-6" data-testid="tour-team-notes">
      {/* the people, each asking the table for its rows */}
      <ul className="space-y-3">
        {choices.map((c) => {
          const a = asks[c.key];
          const on = active === c.key;
          return (
            <li
              key={c.key}
              className={cn(
                "flex items-center gap-4 rounded-md border bg-card/40 px-4 py-3 transition-colors duration-300",
                on && "border-foreground/30"
              )}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-sm font-medium">
                {c.key === "out" ? "—" : c.name[0]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{c.name}</span>
                <span className="block truncate font-mono text-xs text-muted-foreground">
                  {a ? (
                    <>
                      <span className={a.status < 300 ? "text-brand" : "text-destructive"}>{a.status}</span>
                      {" · "}
                      <span className={a.rows?.length ? "text-foreground" : "text-destructive"}>
                        {t.rowsOf(a.rows?.length ?? 0, total)}
                      </span>
                      {" · "}
                      {a.ms}ms
                    </>
                  ) : c.key === "out" ? (
                    t.noToken
                  ) : (
                    t.withToken
                  )}
                </span>
              </span>
              <Button disabled={!!busy || !notes} onClick={() => void ask(c.key, c.token)}>
                {t.methodSelect}
              </Button>
            </li>
          );
        })}
        {error ? <li className="text-sm text-destructive">{t.err(error)}</li> : null}
      </ul>

      {/* the policy, then the whole table with the asker's rows lit */}
      <div className="overflow-hidden rounded-md border bg-card/40">
        <Sql code={TEAM_NOTES_POLICY} className="border-b px-4 py-3" />
        <div className="flex items-center gap-2.5 px-4 py-3">
          <span className="grid size-7 place-items-center rounded-md bg-muted">
            <Table2 className="size-4 text-foreground" strokeWidth={1.75} />
          </span>
          <span className="text-sm font-medium">team_notes</span>
          <span className="ml-auto font-mono text-xs text-muted-foreground">
            {active && asks[active]
              ? `GET /rest/v1/team_notes · ${choices.find((c) => c.key === active)?.name}`
              : t.allRows(total)}
          </span>
        </div>
        <table className="w-full table-fixed border-collapse text-left font-mono text-xs">
          <thead>
            <tr className="border-y bg-foreground/[0.04] text-[calc(var(--px)*13)] uppercase tracking-[0.08em] text-muted-foreground">
              <th className="w-[calc(var(--px)*72)] py-2 pl-4 font-medium">id</th>
              <th className="py-2 pr-3 font-medium">title</th>
              <th className="w-[calc(var(--px)*120)] py-2 pr-4 font-medium">{t.owner}</th>
            </tr>
          </thead>
          <tbody>
            {(notes ?? []).map((r, i) => {
              const got = lit?.includes(r.id) ?? false;
              return (
                <motion.tr
                  key={r.id}
                  animate={{
                    opacity: lit && !got ? 0.3 : 1,
                    backgroundColor: got ? ROW_GREEN : ROW_CLEAR,
                  }}
                  transition={{ duration: 0.35, ease: "easeOut", delay: got ? i * 0.05 : 0 }}
                  className="border-b last:border-0"
                >
                  <td className="py-2 pl-4 text-muted-foreground">{r.id}</td>
                  <td className="truncate py-2 pr-3">{r.title}</td>
                  <td className="truncate py-2 pr-4">{r.ownerName}</td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Receipt({
  testId,
  label,
  call,
  state,
  children,
}: {
  testId: string;
  label?: React.ReactNode;
  call?: string;
  state: ReceiptState;
  children: React.ReactNode;
}) {
  // Fires once on the transition into "done", so the outline marks the moment a
  // receipt lands rather than tracking the resting state.
  const [landed, setLanded] = useState(false);
  const prevState = useRef(state);
  useEffect(() => {
    if (prevState.current !== "done" && state === "done") setLanded(true);
    prevState.current = state;
  }, [state]);

  return (
    <div
      data-testid={testId}
      data-state={state}
      onAnimationEnd={(e) => {
        if (e.animationName === "receipt-land") setLanded(false);
      }}
      className={cn(
        // Reserved height so the grid never collapses and re-expands as each
        // receipt lands. Panels stay neutral: DESIGN.md reserves the brand
        // green for live status, and four green cards would spend it on
        // decoration.
        "min-h-[calc(var(--px)*336)] rounded-xl border bg-card/40 px-4 py-3 transition-colors duration-300",
        state === "done" && "border-foreground/15",
        state === "waiting" && "opacity-45",
        landed && "receipt-land"
      )}
    >
{label || call ? (
        <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {state === "running" ? (
          <span className="font-mono text-xs text-muted-foreground">…</span>
        ) : null}
      </div>
      {/* 12px is the floor in DESIGN.md's scale, and this surface is projected:
          anything smaller is unreadable past the second row of chairs. */}
      <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
        {call}
      </p>
        </>
      ) : null}
      <div className="mt-2 font-mono text-xs leading-relaxed">{children}</div>
    </div>
  );
}

/**
 * The one line per panel carrying the platform's own response. `brand` marks a
 * live status line, which is what DESIGN.md reserves it for; `denied` is a real
 * HTTP error code, so it reads as one.
 */
function ReceiptLine({
  children,
  tone = "brand",
}: {
  children: React.ReactNode;
  tone?: "brand" | "denied" | "muted";
}) {
  return (
    <span
      className={cn(
        tone === "brand" && "text-brand",
        tone === "denied" && "text-destructive",
        tone === "muted" && "text-muted-foreground"
      )}
    >
      {children}
    </span>
  );
}

/* ── auth: one token, one policy, the rows it allows ────────────────── */

interface IdentityResult {
  cast: string;
  displayName: string;
  title: string;
  claims: Record<string, string>;
  orders: { order_ref: string; product: string; status: string; total_cents: number }[];
  visible: number;
  total: number;
}

/** Reserved row slots, so flipping identities never changes the frame's height. */
const ORDER_SLOTS = 3;

/**
 * The Auth chapter.
 *
 * This used to decode the current session's JWT on mount and print the claims.
 * Everything about that was true and none of it looked live — a printed token
 * is indistinguishable from a screenshot of one, and the chapter's own line
 * ("every claim you just watched the database enforce came from this token")
 * had nothing on screen backing it. The explain card even cited a persona
 * swap the surface never performed.
 *
 * So the token now does something. One lever signs in as the other customer,
 * and the claims and the row set change in the same frame: `sub` moves, and
 * the orders under it move with it, against a policy printed beside them
 * straight out of the migration. The denominator is the whole point — "4 of
 * 61" shows the filtering happening, where "4 orders" would ask the room to
 * remember a number from the previous screen.
 *
 * Panels revalidate stale-while-showing: the previous identity stays up,
 * dimmed, until the new one lands. Nothing collapses under the viewer.
 */
export function IdentityProof() {
  const t = useCopy(PROOF_COPY);
  const world = worldFor(useLocale());
  const [castKey, setCastKey] = useState(WORLD_CAST[0].key);
  const [data, setData] = useState<IdentityResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (key: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await tourFetch("/api/tour/identity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cast: key }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "sign-in failed");
      setData((await res.json()) as IdentityResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "sign-in failed");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load(castKey);
  }, [castKey, load]);

  const other = WORLD_CAST.find((c) => c.key !== castKey) ?? WORLD_CAST[1];
  const policy = (snippets as Record<string, { code?: string }>)["tour-orders-policy"]?.code ?? "";

  return (
    <div className="w-full max-w-5xl space-y-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,calc(var(--px)*640))_1fr]">
        {/* claims — the token, decoded */}
        <div className="rounded-xl border bg-card">
          <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
            {t.claimsTitle}
          </p>
          <dl
            className={cn(
              "transition-opacity duration-200",
              busy && "opacity-50"
            )}
            data-testid="tour-identity-claims"
          >
            {["sub", "email", "role", "exp"].map((k) => (
              <div key={k} className="flex gap-3 px-3 py-2">
                <dt className="w-14 shrink-0 font-mono text-xs text-muted-foreground">
                  {k}
                </dt>
                <dd
                  key={`${k}-${data?.claims?.[k] ?? ""}`}
                  className={cn(
                    "truncate font-mono text-xs",
                    k === "sub" && "float-in text-brand"
                  )}
                >
                  {data?.claims?.[k] ?? "\u00A0"}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* the policy that token is judged by, and what it returned */}
        <div className="flex flex-col rounded-xl border bg-card">
          <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
            {t.policyBefore}<span className="font-mono">tour.orders</span>{t.policyAfter}
          </p>
          <Sql code={policy} className="px-3 py-2" />
          <p
            className="px-3 py-2 text-sm"
            data-testid="tour-identity-count"
          >
            {data ? (
              t.visibleOf(<span className="text-brand">{data.visible}</span>, data.total)
            ) : (
              <span className="text-muted-foreground">{t.readingLower}</span>
            )}
          </p>
          <ul
            className={cn(
              "transition-opacity duration-200",
              busy && "opacity-50"
            )}
            data-testid="tour-identity-orders"
          >
            {Array.from({ length: ORDER_SLOTS }).map((_, i) => {
              const order = data?.orders?.[i];
              return (
                <li
                  key={i}
                  className="flex h-8 items-center gap-3 px-3 font-mono text-xs"
                >
                  {order ? (
                    <span
                      key={order.order_ref}
                      className="float-in flex w-full items-center gap-3"
                    >
                      <span className="w-16 shrink-0 text-muted-foreground">
                        {order.order_ref}
                      </span>
                      <span className="truncate">{order.product}</span>
                      <span className="ml-auto shrink-0 text-muted-foreground">
                        {world.orderStatus(order.status)}
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground/40">—</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* the single lever */}
      <div className="flex h-9 items-center gap-3">
        <Button
          onClick={() => setCastKey(other.key)}
          disabled={busy}
          data-testid="tour-identity-switch"
        >
          {busy ? t.signingIn : t.signInAs(other.displayName.split(" ")[0])}
        </Button>
        <span className="truncate text-sm text-muted-foreground">
          {error ? (
            <span className="text-destructive">{t.err(error)}</span>
          ) : data ? (
            t.signedInAs(data.displayName, world.castTitle(data.cast, data.title))
          ) : (
            "\u00A0"
          )}
        </span>
      </div>
    </div>
  );
}


/* ── auth: provider showcase ────────────────────────────────────────── */

const SSO_PROVIDERS = [
  "Okta",
  "Microsoft Entra ID",
  "Google Workspace",
  "PingIdentity",
  "OneLogin",
];

const SOCIAL_PROVIDERS = [
  "Google",
  "GitHub",
  "Apple",
  "Azure",
  "GitLab",
  "Bitbucket",
  "Discord",
  "Facebook",
  "Figma",
  "Kakao",
  "LinkedIn",
  "Notion",
  "Slack",
  "Spotify",
  "Twitch",
  "X",
  "Zoom",
  "WorkOS",
];

/**
 * Provider chips: an overlapping avatar stack when five or fewer, a compact
 * grid when more. Brand marks from /public/logos, monogram fallback.
 */
function ProviderSet({ label, providers }: { label: string; providers: string[] }) {
  const stacked = providers.length <= 5;
  return (
    <div>
      <p className="text-sm font-medium">{label}</p>
      <div
        className={
          stacked
            ? "mt-3 flex items-center"
            : "mt-3 grid max-w-md grid-cols-9 gap-2"
        }
      >
        {providers.map((name, i) => (
          <BrandChip
            key={name}
            name={name}
            className={
              stacked
                ? "size-9 border-2 border-background text-xs shadow-sm"
                : "size-8 border text-xs"
            }
            style={stacked && i > 0 ? { marginLeft: "-0.5rem" } : undefined}
          />
        ))}
      </div>
    </div>
  );
}

export function AuthProviders({ opener }: { opener?: TourOpener }) {
  const t = useCopy(PROOF_COPY);
  return (
    <div className="max-w-2xl space-y-5">
      {/* The AWS room's one on-screen AWS name in a live chapter: a provider
          Supabase documents, not a claim that this chapter calls it. First,
          so it stays above the fold at 1280×720. */}
      {opener === "aws" ? (
        <div data-testid="auth-third-party-cognito">
          <p className="text-sm font-medium">{t.byoAuth}</p>
          <div className="mt-3 flex items-center gap-2.5 text-sm">
            <BrandChip
              name="AWS"
              exactSrc="/tour-logos/aws.png"
              className="size-9 border-2 border-background shadow-sm"
            />
            <span>
              <span className="font-medium">Amazon Cognito</span>{" "}
              <span className="text-muted-foreground">
                {t.cognitoTail}
              </span>
            </span>
          </div>
        </div>
      ) : null}
      <ProviderSet label={t.ssoLabel} providers={SSO_PROVIDERS} />
      <ProviderSet label={t.socialLabel} providers={SOCIAL_PROVIDERS} />
      <p className="text-sm text-muted-foreground">
        {t.authPlus}
      </p>
    </div>
  );
}

/* ── storage: drag a file into the bucket, watch storage.objects grow ── */

interface BucketObject {
  name: string;
  sizeBytes: number | null;
  mimeType: string | null;
  createdAt: string;
  thumbUrl?: string | null;
}

/** An uploaded file's name is "<epoch ms>-<file>": the stamp is what keeps re-uploads apart, the file is what the
 *  room reads, so the stamp is dimmed rather than hidden. */
function splitStamp(name: string): [string, string] {
  const m = /^(\d{10,})-(.+)$/.exec(name);
  return m ? [m[1] + "-", m[2]] : ["", name];
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

/* SQL on the wall, coloured the way an editor would: keywords in the brand green, strings amber, functions bright,
   comments dim. A tokenizer, not a parser: enough for the handful of statements the chapters show. */
const SQL_KEYWORDS = new Set(
  ("select from where and or not in is null as on for to using with check create alter table policy enable row level " +
    "security insert into values update set delete returning order by limit group having join left right inner " +
    "authenticated anon public grant revoke function returns language begin end if then else case when distinct " +
    "true false primary key references default unique index view schema exists all any").split(" ")
);
const SQL_TOKEN = /(--[^\n]*)|('(?:[^']|'')*')|("(?:[^"])*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_.]*)(?=\s*\()|([A-Za-z_][A-Za-z0-9_]*)/g;

export function Sql({ code, className }: { code: string; className?: string }) {
  const out: React.ReactNode[] = [];
  let last = 0, k = 0;
  for (const m of code.matchAll(SQL_TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(code.slice(last, i));
    const [tok, comment, str, quoted, num, fn, word] = m;
    const cls = comment
      ? "italic text-muted-foreground/70"
      : str
        ? "text-warning"
        : quoted || num
          ? "text-warning"
          : fn
            ? "text-foreground"
            : word && SQL_KEYWORDS.has(word.toLowerCase())
              ? "text-brand"
              : "text-foreground/85";
    out.push(<span key={k++} className={cls}>{tok}</span>);
    last = i + tok.length;
  }
  if (last < code.length) out.push(code.slice(last));
  return <pre className={cn("overflow-x-auto bg-black/60 projector:bg-black/[0.04] font-mono text-xs leading-relaxed", className)}>{out}</pre>;
}

/** Reserved rows, so the panel never changes height as objects land. */
const OBJECT_SLOTS = 5;

function formatSize(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.round(bytes / 1024)} kB`;
}

interface FilePos {
  x: number; // percent of surface width
  y: number; // percent of surface height
}

/**
 * The storage beat is a gesture. Files sit on a desktop surface and move
 * with the pointer (they stay wherever you leave them); carry one over the
 * bucket and the real upload runs: POST, signed URL, and a fixed-size
 * preview inside the bucket tile, so the slide never changes shape.
 * Native OS file drops on the surface upload too. Click sends a file to
 * the bucket without the drag (the accessible twin; also the e2e path).
 *
 * Upload choreography, all state-conveying: a ghost of the file flies into
 * the bucket while the POST runs, the rim carries the request-trace pulse
 * until the platform answers, and the signed URL landing sharpens the
 * preview and fires one green receive ring.
 */
export function StorageProof({ sessionSlug }: { sessionSlug: string | null }) {
  const t = useCopy(PROOF_COPY);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const bucketRef = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Record<string, FilePos>>(() =>
    Object.fromEntries(WORLD_DESKTOP_FILES.map((f) => [f.name, { x: f.x, y: f.y }]))
  );
  const [dragging, setDragging] = useState<string | null>(null);
  const [overBucket, setOverBucket] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flying, setFlying] = useState(false);
  const [hiddenFile, setHiddenFile] = useState<string | null>(null);
  const [received, setReceived] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<{ signedUrl: string; path: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const grabOffset = useRef({ dx: 0, dy: 0 });
  const previewUrlRef = useRef<string | null>(null);
  const [objects, setObjects] = useState<BucketObject[] | null>(null);
  const [objectsError, setObjectsError] = useState<string | null>(null);
  // Distinguish a click from a drag: any real movement suppresses the
  // click-to-upload fallback so repositioning a file never uploads it.
  const movedRef = useRef(false);
  const downAt = useRef({ x: 0, y: 0 });

  // The receive ring fires once the signed URL is back and the flight has
  // landed, whichever happens last.
  const flyingRef = useRef(false);
  const pulsePendingRef = useRef(false);

  /* The objects panel. Refetched after every upload so the new row lands as
     a query result rather than as something the UI decided to draw. */
  const loadObjects = useCallback(async () => {
    if (!sessionSlug) return;
    try {
      const res = await tourFetch(`/api/tour/objects?slug=${sessionSlug}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setObjectsError(body?.error ?? `listing failed (${res.status})`);
        return;
      }
      const json = (await res.json()) as { objects: BucketObject[] };
      setObjects(json.objects);
      setObjectsError(null);
    } catch {
      setObjectsError("the listing never reached the platform");
    }
  }, [sessionSlug]);

  useEffect(() => {
    void loadObjects();
  }, [loadObjects]);

  // A ghost of the file flies from where it was let go into the bucket,
  // shrinking as it goes. The network request runs in parallel; the ghost
  // only narrates it. `hide` keeps the real icon invisible until it fades
  // back in at its seeded spot, so the file never appears twice.
  function flyToBucket(src: string, from: DOMRect | null, hide?: string) {
    const surface = surfaceRef.current;
    const bucket = bucketRef.current?.getBoundingClientRect();
    if (!surface || !bucket || !from) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const s = surface.getBoundingClientRect();
    const ghost = document.createElement("img");
    ghost.src = src;
    ghost.alt = "";
    ghost.className = "pointer-events-none absolute z-20 rounded-md border";
    ghost.style.left = `${from.left - s.left}px`;
    ghost.style.top = `${from.top - s.top}px`;
    ghost.style.width = `${from.width}px`;
    ghost.style.height = `${from.height}px`;
    ghost.style.objectFit = "cover";
    surface.appendChild(ghost);
    const dx = bucket.left + bucket.width / 2 - (from.left + from.width / 2);
    const dy = bucket.top + bucket.height / 2 - (from.top + from.height / 2);
    setFlying(true);
    flyingRef.current = true;
    if (hide) setHiddenFile(hide);
    ghost
      .animate(
        [
          { transform: "translate(0, 0) scale(1)", opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.22)`, opacity: 0.15 },
        ],
        // --ease-out-expo; WAAPI can't read CSS custom properties.
        { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      )
      .finished.catch(() => null)
      .finally(() => {
        ghost.remove();
        if (src.startsWith("blob:")) URL.revokeObjectURL(src);
        setFlying(false);
        flyingRef.current = false;
        setHiddenFile(null);
        if (pulsePendingRef.current) {
          pulsePendingRef.current = false;
          setReceived(true);
        }
      });
  }

  async function upload(file: File) {
    if (!sessionSlug || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    // Optimistic: the preview comes from the local bytes (revealed when the
    // flight lands) while the real upload + signed URL run behind it.
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = URL.createObjectURL(file);
    setPreview(previewUrlRef.current);
    const form = new FormData();
    form.set("file", file);
    form.set("sessionSlug", sessionSlug);
    const res = await tourFetch("/api/tour/storage", { method: "POST", body: form });
    if (!res.ok) {
      setError(await res.text());
    } else {
      setResult(await res.json());
      if (flyingRef.current) pulsePendingRef.current = true;
      else setReceived(true);
      await loadObjects();
    }
    setBusy(false);
  }

  // A desktop file is real bytes served from /public; upload it the same
  // way an OS drop would.
  async function uploadDesktopFile(name: string) {
    const blob = await fetch(at(`${WORLD_SPACE_DIR}/${name}`)).then((r) => r.blob());
    await upload(new File([blob], name, { type: blob.type || "image/jpeg" }));
  }

  // Free-form dragging: the icon follows the pointer and stays where it is
  // released. Released over the bucket, it uploads.
  function onFilePointerDown(e: React.PointerEvent, name: string) {
    if (busy || !sessionSlug) return;
    const surface = surfaceRef.current?.getBoundingClientRect();
    if (!surface) return;
    const pos = positions[name];
    grabOffset.current = {
      dx: e.clientX - (surface.left + (pos.x / 100) * surface.width),
      dy: e.clientY - (surface.top + (pos.y / 100) * surface.height),
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    movedRef.current = false;
    downAt.current = { x: e.clientX, y: e.clientY };
    setDragging(name);
  }

  function onFilePointerMove(e: React.PointerEvent, name: string) {
    if (dragging !== name) return;
    const surface = surfaceRef.current?.getBoundingClientRect();
    if (!surface) return;
    if (
      Math.abs(e.clientX - downAt.current.x) + Math.abs(e.clientY - downAt.current.y) >
      4
    ) {
      movedRef.current = true;
    }
    const x = ((e.clientX - grabOffset.current.dx - surface.left) / surface.width) * 100;
    const y = ((e.clientY - grabOffset.current.dy - surface.top) / surface.height) * 100;
    setPositions((prev) => ({
      ...prev,
      [name]: { x: Math.max(0, Math.min(88, x)), y: Math.max(2, Math.min(72, y)) },
    }));
    setOverBucket(isOverBucket(e.clientX, e.clientY));
  }

  function onFilePointerUp(e: React.PointerEvent, name: string) {
    if (dragging !== name) return;
    setDragging(null);
    setOverBucket(false);
    if (isOverBucket(e.clientX, e.clientY)) {
      const icon = (e.currentTarget as HTMLElement).querySelector("img");
      flyToBucket(at(`${WORLD_SPACE_DIR}/${name}`), icon?.getBoundingClientRect() ?? null, name);
      void uploadDesktopFile(name);
      // The file returns to its seeded spot; the copy now lives in the bucket.
      const seed = WORLD_DESKTOP_FILES.find((f) => f.name === name);
      if (seed) {
        setPositions((prev) => ({ ...prev, [name]: { x: seed.x, y: seed.y } }));
      }
    }
  }

  function isOverBucket(clientX: number, clientY: number) {
    const b = bucketRef.current?.getBoundingClientRect();
    if (!b) return false;
    return (
      clientX >= b.left && clientX <= b.right && clientY >= b.top && clientY <= b.bottom
    );
  }

  // Native OS drops anywhere on the surface upload too.
  function onSurfaceDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    flyToBucket(
      URL.createObjectURL(file),
      new DOMRect(e.clientX - 56, e.clientY - 35, 112, 70)
    );
    void upload(file);
  }

  return (
    <div className="grid w-full gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div>
      {/* the drag surface spans the desktop and the bucket panel, so a file can be carried across into the bucket */}
      <div
        ref={surfaceRef}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onSurfaceDrop}
        className="relative flex select-none gap-3"
      >
      {/* the desktop: where the files sit */}
      <div
        className="relative h-60 min-w-0 flex-1 select-none overflow-hidden rounded-xl border bg-secondary/25 [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:22px_22px]"
      >

      </div>
      {/* the bucket: its own panel beside the desktop, a drop target for the files on it */}
      <div className="flex w-64 shrink-0 flex-col rounded-xl border bg-card">
        <p className="flex items-center justify-between border-b px-3 py-2 text-xs font-medium text-muted-foreground">
          <span>{t.privateBucket}</span>
          <span className="font-mono">ingest</span>
        </p>
        <div className="flex flex-1 flex-col p-3">
            <div
              ref={bucketRef}
              data-testid="tour-storage-dropzone"
              onAnimationEnd={(e) => {
                if (e.animationName === "receive-ring") setReceived(false);
              }}
              className={cn(
                "relative flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-background/60 p-3 transition-colors",
                overBucket
                  ? "border-brand bg-brand/10"
                  : busy || flying
                    ? "border-transparent"
                    : "border-border",
                received && "receive-ring"
              )}
            >
              {busy || flying ? (
                // While the POST is in flight the rim carries the same
                // request-trace pulse the architecture diagram uses.
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden
                >
                  <rect
                    className="trace-edge"
                    style={{ x: 1, y: 1, width: "calc(100% - 2px)", height: "calc(100% - 2px)" }}
                    rx={11}
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth={1.5}
                  />
                </svg>
              ) : null}
              {preview || result ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={result?.signedUrl ?? preview ?? undefined}
                  alt={t.uploadedAlt}
                  className={cn(
                    "h-32 w-full rounded-md border object-cover transition-[transform,opacity,border-color] duration-300",
                    flying
                      ? "scale-90 opacity-0"
                      : busy
                        ? "scale-95 opacity-70 blur-sm"
                        : "scale-100 opacity-100 blur-0"
                  )}
                />
              ) : (
                <ImageUp className="size-6 text-muted-foreground/60" aria-hidden />
              )}
              <span className="text-xs text-muted-foreground">
                {busy || flying ? t.uploading : "\u00A0"}
              </span>
            </div>
        </div>
      </div>
        {WORLD_DESKTOP_FILES.map((f) => (
          <button
            key={f.name}
            type="button"
            disabled={busy || !sessionSlug}
            onPointerDown={(e) => onFilePointerDown(e, f.name)}
            onPointerMove={(e) => onFilePointerMove(e, f.name)}
            onPointerUp={(e) => onFilePointerUp(e, f.name)}
            onClick={(e) => {
              // A click (no meaningful drag) sends a copy to the bucket.
              if (movedRef.current) return;
              const icon = (e.currentTarget as HTMLElement).querySelector("img");
              flyToBucket(at(`${WORLD_SPACE_DIR}/${f.name}`), icon?.getBoundingClientRect() ?? null);
              void uploadDesktopFile(f.name);
            }}
            data-testid={`tour-desktop-${f.label}`}
            title={t.desktopHint(f.label)}
            style={{
              left: `${positions[f.name].x}%`,
              top: `${positions[f.name].y}%`,
              touchAction: "none",
            }}
            className={cn(
              "absolute z-10 w-36 cursor-grab rounded-lg p-2 text-center",
              dragging === f.name
                ? "z-20 cursor-grabbing bg-secondary/80 shadow-lg"
                : "hover:bg-secondary/60",
              // While its ghost flies, the real icon hides instantly, then
              // fades back in at the seeded spot once the flight lands.
              hiddenFile === f.name
                ? "opacity-0 transition-none"
                : "transition-opacity duration-200",
              "disabled:opacity-50"
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={at(`${WORLD_SPACE_DIR}/${f.name}`)}
              alt=""
              aria-hidden
              draggable={false}
              className="pointer-events-none aspect-[8/5] w-full rounded-md border"
            />
            <span className="pointer-events-none mt-1 block truncate font-mono text-xs text-muted-foreground">
              {f.label}
            </span>
          </button>
        ))}
      </div>

      {/* receipt strip: fixed height so the slide never reflows */}
      <p
        data-testid="tour-storage-receipt"
        className="mt-2 h-5 truncate text-xs text-muted-foreground"
      >
        {error ? (
          <span className="text-destructive">{t.err(error)}</span>
        ) : result && !flying ? (
          <span
            key={result.path}
            className="float-in flex max-w-full gap-4 font-mono"
          >
            <span className="shrink-0">POST /storage/v1/object</span>
            <span className="truncate text-foreground">{result.path}</span>
            <span className="shrink-0">{t.signedUrl}</span>
          </span>
        ) : busy || flying ? (
          <span className="font-mono">POST /storage/v1/object</span>
        ) : (
          <>{t.dropPrompt}</>
        )}
      </p>
      </div>

      {/* storage.objects — the bucket listing, as what it actually is.
          The chapter has always claimed file metadata lives in Postgres and
          that storage policies are therefore RLS; this is that claim as a
          query result, with the sizes and MIME types the platform recorded
          when it took the bytes. Rows are reserved, so the drop adds content
          without moving the frame. */}
      <div className="flex flex-col rounded-xl border bg-card">
        <p className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
          {t.rowsInBefore}<span className="font-mono">storage.objects</span>{t.rowsInAfter}
        </p>
        <Sql
          className="px-3 py-2"
          code={`select name, size, mime_type, created_at
from storage.objects
where bucket_id = 'ingest'`}
        />
        {/* the result's columns, as the query names them */}
        <div className="grid grid-cols-[calc(var(--px)*88)_1fr_calc(var(--px)*144)_calc(var(--px)*208)_calc(var(--px)*176)] items-center gap-3 border-b px-3 py-1.5 font-mono text-[calc(var(--px)*25.7*var(--ts))] uppercase tracking-wide text-muted-foreground">
          <span />
          <span>name</span>
          <span className="text-right">size</span>
          <span>mime_type</span>
          <span className="text-right">created_at</span>
        </div>
        <ul
          className={cn(
            "transition-opacity duration-200",
            busy && "opacity-60"
          )}
          data-testid="tour-storage-objects"
        >
          {Array.from({ length: OBJECT_SLOTS }).map((_, i) => {
            const object = objects?.[i];
            // "new" marks the latest upload (an uploaded name carries its stamp), never the seeded pictures
            const uploads = (objects ?? []).filter((o) => splitStamp(o.name)[0]);
            const newest =
              !!object && !!splitStamp(object.name)[0] &&
              object.createdAt === uploads.reduce((a, o) => (o.createdAt > a ? o.createdAt : a), "");
            const [stamp, file] = object ? splitStamp(object.name) : ["", ""];
            return (
              <li
                key={i}
                className={cn(
                  "grid h-10 grid-cols-[calc(var(--px)*88)_1fr_calc(var(--px)*144)_calc(var(--px)*208)_calc(var(--px)*176)] items-center gap-3 px-3 font-mono text-xs transition-colors duration-500",
                  newest && "bg-brand/10"
                )}
              >
                {object ? (
                  <>
                    <span key={object.name + ":t"} className="float-in block h-7 w-11 overflow-hidden rounded border bg-secondary">
                      {object.thumbUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={object.thumbUrl} alt="" aria-hidden className="h-full w-full object-cover" />
                      ) : null}
                    </span>
                    <span key={object.name} className="float-in flex min-w-0 items-center gap-2">
                      <span className="truncate">
                        {stamp ? <span className="text-muted-foreground">{stamp}</span> : null}
                        <span className="text-foreground">{file}</span>
                      </span>
                      {newest ? (
                        <span className="shrink-0 rounded-full border border-brand/40 px-1.5 py-px text-[calc(var(--px)*23.3*var(--ts))] uppercase tracking-wide text-brand">new</span>
                      ) : null}
                    </span>
                    <span className="text-right text-muted-foreground">{formatSize(object.sizeBytes)}</span>
                    <span className="truncate text-muted-foreground">{object.mimeType ?? "—"}</span>
                    <span className="text-right text-muted-foreground">{formatTime(object.createdAt)}</span>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="mt-auto px-3 py-2 text-xs text-muted-foreground">
          {objectsError ? (
            <span className="text-destructive">{t.err(objectsError)}</span>
          ) : objects === null ? (
            t.reading
          ) : (
            <>
              {t.objectCount(objects.length)}
              <span className="font-mono"> · {formatSize(objects.reduce((n, o) => n + (o.sizeBytes ?? 0), 0))}</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/* ── edge functions: the integration tier, one live request ────────── */

// Color-mixed order so no two neighbors read as one brand family.
const CHORUS = [
  "Salesforce", "GitHub", "SAP", "Slack", "Stripe", "ServiceNow",
  "Twilio", "Notion", "AWS", "Okta", "GCP", "Zoom",
  "Azure", "HubSpot", "Google Workspace", "Figma",
];

type EnrichPhase = "idle" | "sent" | "model" | "landing" | "landed" | "failed";

interface EnrichResponse {
  enrichment: {
    category: string;
    priority: string;
    entities: string[];
    sync_to: string;
  };
  id: string;
  model: string;
  region: string;
  executionMs: number;
  secretName: string;
}

/**
 * One lever fires the real invoke. The rail narrates the request's path
 * with the trace vocabulary; the thesis line surfaces during the model
 * dwell (min 1.2s so it can be read) and stays; the chorus fades in after
 * the first landing as the closing beat. A failure stops the trace where it
 * actually failed: after the function for rejected input, at the provider
 * for upstream errors, and puts the real error where the thesis goes.
 */
export function EnrichProof({ sessionSlug }: { sessionSlug: string | null }) {
  const t = useCopy(PROOF_COPY);
  const [phase, setPhase] = useState<EnrichPhase>("idle");
  const [noteIndex, setNoteIndex] = useState(0);
  const [result, setResult] = useState<EnrichResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failStatus, setFailStatus] = useState<number | null>(null);
  const [failMs, setFailMs] = useState<number | null>(null);
  const [chorusOn, setChorusOn] = useState(false);
  const [received, setReceived] = useState(false);
  const busy = phase === "sent" || phase === "model" || phase === "landing";
  const noteGloss = worldFor(useLocale()).opsNoteGloss(noteIndex);
  // Synchronous re-entry guard: two native event dispatches in the same
  // task (button onClick + window keydown) can both see the same stale
  // `busy` state, so `busy` alone can't prevent a double-fire.
  const busyRef = useRef(false);
  // Timers below outlive the component when a chapter change unmounts it
  // mid-run; disposedRef stops their setState calls from landing on a dead
  // instance (same pattern as RealtimeDuet's `disposed` flag).
  const disposedRef = useRef(false);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
    };
  }, []);

  const run = useCallback(async () => {
    if (busyRef.current || !sessionSlug) return;
    busyRef.current = true;
    const note = WORLD_OPS_NOTES[noteIndex].slice(1, -1); // strip display quotes
    setPhase("sent");
    setError(null);
    setFailStatus(null);
    setFailMs(null);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const modelAt = performance.now();
    // Stage 1 is sub-frame in reality; hold it one beat so the path reads.
    setTimeout(() => {
      if (disposedRef.current) return;
      setPhase((p) => (p === "sent" ? "model" : p));
    }, reduced ? 0 : 260);

    const supabase = createClient();
    // <explain:enrich-note-invoke>
    // The browser sends a note and a JWT. Nothing else: no model key, no
    // database credentials. Those live server-side with the function.
    const { data, error: invokeError } = await supabase.functions.invoke(
      "enrich-note",
      { body: { note, sessionSlug } }
    );
    // </explain:enrich-note-invoke>

    // The dwell is the real call; hold it to at least 1.2s so the thesis
    // line is readable from the back of the room.
    const elapsed = performance.now() - modelAt;
    const floor = reduced ? 0 : Math.max(0, 1200 - elapsed);
    setTimeout(async () => {
      if (disposedRef.current) return;
      if (invokeError || !data?.enrichment) {
        let message = "model reply was not the expected shape";
        let status: number | null = null;
        const ctx = (invokeError as { context?: Response } | null)?.context;
        if (ctx instanceof Response) {
          status = ctx.status;
          const payload = await ctx.json().catch(() => null);
          if (payload?.error) message = payload.error;
          else if (invokeError) message = invokeError.message;
        } else if (invokeError) {
          message = invokeError.message; // network-level failure, no response
        }
        if (disposedRef.current) return;
        setError(message);
        setFailStatus(status);
        setFailMs(Math.round(performance.now() - modelAt));
        setPhase("failed");
        busyRef.current = false;
        return;
      }
      setPhase("landing");
      setTimeout(() => {
        if (disposedRef.current) return;
        setResult(data as EnrichResponse);
        setReceived(true);
        setPhase("landed");
        setNoteIndex((i) => (i + 1) % WORLD_OPS_NOTES.length);
        busyRef.current = false;
        setTimeout(() => {
          if (disposedRef.current) return;
          setChorusOn(true);
        }, reduced ? 0 : 700);
      }, reduced ? 0 : 320);
    }, floor);
  }, [sessionSlug, noteIndex]);

  // Enter fires the lever (keyboard-first). Ignore repeats while busy, and
  // ignore the event entirely when it targets an interactive element — a
  // focused Run button already handles Enter natively via onClick, and
  // without this guard both dispatches call run() in the same task.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "BUTTON" || t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run]);

  const seg = (n: 1 | 2 | 3): "idle" | "active" | "done" => {
    if (phase === "sent") return n === 1 ? "active" : "idle";
    if (phase === "model") return n === 1 ? "done" : n === 2 ? "active" : "idle";
    if (phase === "landing") return n === 3 ? "active" : "done";
    if (phase === "landed") return "done";
    if (phase === "failed")
      return n === 1
        ? "done"
        : n === 2 && failStatus !== null && failStatus >= 500
          ? "done"
          : "idle";
    return "idle";
  };

  return (
    <div className="w-full max-w-4xl space-y-2.5">
      <div className="grid gap-3 md:grid-cols-[1.15fr_1fr]">
        {/* request pane: the real call is the lever */}
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {t.requestTitle}
          </p>
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
            <span className="text-muted-foreground">const</span>{" "}
            {"{ data } = "}
            <span className="text-muted-foreground">await</span>{" "}
            supabase.functions.invoke(
            {"\n  "}
            <span className="font-semibold">&quot;enrich-note&quot;</span>,
            {"\n  "}
            {"{ body: { note: "}
            <span className="text-muted-foreground">{WORLD_OPS_NOTES[noteIndex]}</span>
            {" } }\n)"}
          </pre>
          {noteGloss ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t.noteGlossPrefix}
              {noteGloss}
            </p>
          ) : null}
          <div className="mt-auto flex items-center gap-3">
            <Button onClick={run} disabled={busy || !sessionSlug} data-testid="tour-enrich-run">
              {busy ? t.running : t.runRequest}
            </Button>
            {busy ? (
              <span className="font-mono text-xs text-muted-foreground">
                POST /functions/v1/enrich-note
              </span>
            ) : null}
          </div>
        </div>

        {/* result pane */}
        <div
          className="flex min-h-52 flex-col gap-3 rounded-xl border bg-card p-4"
          data-testid="tour-enrich-result"
        >
          <p className="flex items-baseline justify-between text-xs text-muted-foreground">
            <span className="font-medium">{t.structuredResult}</span>
            {phase === "failed" ? (
              <span className="flex gap-3 font-mono" data-testid="tour-enrich-status">
                <span className="text-destructive">{failStatus ?? "error"}</span>
                <span>{failMs ?? "—"} ms</span>
              </span>
            ) : result ? (
              <span className="flex gap-3 font-mono" data-testid="tour-enrich-status">
                <span className="text-brand">200</span>
                <span>{result.executionMs} ms</span>
              </span>
            ) : null}
          </p>
          {result ? (
            <div className="flex flex-1 flex-col gap-2 text-sm">
              <ResultField k="category">
                <span className="rounded-md border bg-secondary/60 px-2 py-0.5 font-mono text-xs">
                  {result.enrichment.category}
                </span>
              </ResultField>
              <ResultField k="priority">{result.enrichment.priority}</ResultField>
              <ResultField k="entities">
                <span className="flex flex-wrap gap-2">
                  {result.enrichment.entities.map((e) => (
                    <span key={e} className="rounded-md border bg-secondary/60 px-2 py-0.5 font-mono text-xs">
                      {e}
                    </span>
                  ))}
                </span>
              </ResultField>
              <ResultField k="sync_to">{result.enrichment.sync_to}</ResultField>
              <p
                className="mt-auto flex gap-4 pt-3 font-mono text-xs text-muted-foreground"
                data-testid="tour-enrich-receipt"
              >
                <span>
                  <span className="text-brand">INSERT</span> tour.enrichments
                </span>
                <span>id {result.id.slice(0, 8)}</span>
              </p>
            </div>
          ) : (
            <div
              className={cn(
                "grid flex-1 place-items-center rounded-lg border border-dashed text-xs",
                phase === "failed"
                  ? "border-destructive/40 text-destructive"
                  : "text-muted-foreground"
              )}
            >
              {phase === "failed" ? t.noResult(String(failStatus ?? "error")) : t.answerLandsHere}
            </div>
          )}
        </div>
      </div>

      {/* flow rail: the request's path, traced live */}
      <div className="flex items-center rounded-xl border px-4 py-3">
        <RailNode brand="Chrome" label={t.browser} sub="supabase-js" />
        <RailSeg state={seg(1)} />
        <RailNode product="edge-functions" label="enrich-note" sub="Edge Function" />
        <RailSeg state={seg(2)} />
        <RailNode brand="OpenAI" label="OpenAI" sub={t.calledServerSide} />
        <RailSeg state={seg(3)} />
        <span
          onAnimationEnd={(e) => {
            if (e.animationName === "receive-ring") setReceived(false);
          }}
          className={cn(received && "receive-ring", "rounded-full")}
        >
          <RailNode brand="Postgres" label="Postgres" sub="tour.enrichments" />
        </span>
      </div>

      {/* thesis line: surfaces at the dwell, stays; carries errors too */}
      <p
        data-testid="tour-enrich-thesis"
        className={cn(
          "flex h-7 items-center gap-2 px-1 text-[calc(var(--px)*35*var(--ts))] transition-[transform,opacity] duration-200",
          phase === "idle" || phase === "sent"
            ? "translate-y-1 opacity-0"
            : "translate-y-0 opacity-100"
        )}
      >
        {phase === "failed" ? (
          <>
            <span className="font-mono text-sm text-destructive">error</span>
            <span>{t.retryTail(error ? t.err(error) : "")}</span>
          </>
        ) : (
          <>
            <span className="font-mono text-sm text-warning">
              {result?.secretName ?? "AI_GATEWAY_API_KEY"}
            </span>
            <span>{t.secretTail}</span>
          </>
        )}
      </p>

      {/* chorus: the closing beat. An endless slow marquee that holds
          still whenever the request trace is live, so the wire keeps
          motion priority. */}
      <div
        className={cn(
          "flex h-8 items-center gap-3 px-1 transition-opacity duration-500",
          chorusOn ? "opacity-100" : "opacity-0",
          busy && "marquee-paused"
        )}
      >
        <span className="shrink-0 text-sm text-muted-foreground">
          {t.samePattern}
        </span>
        <div className="min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_7%,black_93%,transparent)]">
          <div className="marquee-track flex w-max">
            {[0, 1].map((half) => (
              <span
                key={half}
                aria-hidden={half === 1}
                className="flex items-center gap-2 pr-2"
              >
                {CHORUS.map((name) => (
                  <BrandChip
                    key={name}
                    name={name}
                    variant="tile"
                    className="h-7 border text-xs"
                  />
                ))}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ResultField({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline gap-3">
      <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">{k}</span>
      <span>{children}</span>
    </span>
  );
}

function RailNode({
  brand,
  product,
  label,
  sub,
}: {
  brand?: string;
  product?: SupabaseProduct;
  label: string;
  sub: string;
}) {
  return (
    <span className="flex shrink-0 items-center gap-3">
      {brand ? (
        <BrandChip name={brand} className="size-8 text-xs" />
      ) : product ? (
        <span className="grid size-8 place-items-center rounded-full border bg-secondary">
          <ProductGlyph product={product} size={16} />
        </span>
      ) : null}
      <span className="leading-tight">
        <span className="block text-[calc(var(--px)*30.3*var(--ts))] font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{sub}</span>
      </span>
    </span>
  );
}

function RailSeg({ state }: { state: "idle" | "active" | "done" }) {
  return (
    <svg className="h-6 min-w-8 flex-1" aria-hidden>
      <line
        x1="0" y1="12" x2="100%" y2="12"
        className={cn(
          state === "active" && "trace-edge",
        )}
        stroke={
          state === "idle" ? "var(--border)" : "var(--brand)"
        }
        strokeOpacity={state === "done" ? 0.45 : 1}
        strokeWidth="1.5"
      />
    </svg>
  );
}

/* ── realtime: two clients, one state ───────────────────────────────── */

interface DuetGuest {
  name: string;
  x: number;
  y: number;
  at: number;
}

type ConnState = "connecting" | "live" | "reconnecting";

/**
 * Sub-step 1 adds the tour's only Postgres Changes proof: an order is placed
 * server-side and both panes learn about it off the write-ahead log. That
 * beat used to sit in the Database chapter, subscribed to a table created
 * seconds earlier — which meant the first Realtime subscribe of the day paid
 * for a cold tenant AND a just-added publication member, in the densest
 * chapter on the tour. Here tour.orders is published at migration time and
 * both sockets are already open, so the event is the only new thing on the
 * wire. It fires from the presenter's arrow rather than a button: the chapter
 * already owns one gesture, and a second control would make it a game show.
 *
 * Two REAL Supabase clients (own websockets) on one session channel:
 * Dana's pane is interactive, Mira's mirrors it over the wire, and the
 * lag you can feel IS the proof. Guests from the /join QR appear in both
 * panes as named cursors. Survival fallback: after 3 failed subscribes
 * the tiles mirror locally and the receipts honestly say reconnecting —
 * the motion is mocked, the receipts never are.
 */
export function RealtimeDuet({
  sessionSlug,
  step,
  places,
}: {
  sessionSlug: string | null;
  step: number;
  /* where each browser is: this city's, then the farthest one's (name and local time) */
  places?: [DuetPlace, DuetPlace];
}) {
  const t = useCopy(PROOF_COPY);
  const world = worldFor(useLocale());
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(
    () => Object.fromEntries(WORLD_BOARD_TILES.map((t) => [t.id, { x: t.x, y: t.y }]))
  );
  const [mirrored, setMirrored] = useState(positions);
  const [heldTile, setHeldTile] = useState<string | null>(null);
  const [remoteHeld, setRemoteHeld] = useState<string | null>(null);
  const [connA, setConnA] = useState<ConnState>("connecting");
  const [connB, setConnB] = useState<ConnState>("connecting");
  const [presence, setPresence] = useState(0);
  const [lastRtt, setLastRtt] = useState<number | null>(null);
  const [events, setEvents] = useState(0);
  const [degraded, setDegraded] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [guests, setGuests] = useState<Record<string, DuetGuest>>({});
  const [epoch, setEpoch] = useState(0);
  /* The order that arrives off the write-ahead log — held per pane, because
     each pane learns about it from its own socket. Keeping them separate is
     not bookkeeping: it is the proof. If one shared piece of state drove both
     panes, the second pane would be showing the first pane's news. */
  const [walTileA, setWalTileA] = useState<BoardTile | null>(null);
  const [walTileB, setWalTileB] = useState<BoardTile | null>(null);
  /** What the last event on the wire actually was. The pane footer used to
   *  hardcode the broadcast event, which stopped being true the moment the
   *  chapter grew a change feed. */
  const [lastEvent, setLastEvent] = useState<string | null>(null);
  const [walFiring, setWalFiring] = useState(false);
  const [walError, setWalError] = useState<string | null>(null);
  /** One fire per visit to the sub-step; stepping back re-arms it. */
  const walFiredRef = useRef(false);
  const failures = useRef(0);
  const senderRef = useRef<ReturnType<ReturnType<typeof createRealtimePeer>["channel"]> | null>(null);
  const sceneARef = useRef<HTMLDivElement>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!sessionSlug) return;
    const supabaseA = createRealtimePeer();
    const supabaseB = createRealtimePeer();
    let disposed = false;
    const name = `tour-duet-${sessionSlug}`;

    // <explain:tour-duet>
    // Two real websockets to the same channel. Dana's client broadcasts
    // tile positions; Mira's applies them as they arrive off the wire.
    // Presence counts every socket here, including phones that scanned in.
    const sender = supabaseA.channel(name, {
      config: { presence: { key: `dana-${epoch}` } },
    });
    const mirror = supabaseB.channel(name, {
      config: { presence: { key: `mira-${epoch}` } },
    });
    // </explain:tour-duet>

    const watchdog = (which: "a" | "b") => (status: string) => {
      if (disposed) return;
      if (status === "SUBSCRIBED") {
        failures.current = 0;
        setDegraded(false);
        (which === "a" ? setConnA : setConnB)("live");
        return;
      }
      if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
        failures.current += 1;
        setConnA("reconnecting");
        setConnB("reconnecting");
        if (failures.current >= 3) setDegraded(true);
        setTimeout(() => {
          if (!disposed) setEpoch((n) => n + 1);
        }, failures.current >= 3 ? 5000 : 800);
      }
    };

    mirror
      .on("broadcast", { event: "tile" }, ({ payload }) => {
        const p = payload as { id: string; x: number; y: number; held: boolean; at: number };
        setMirrored((m) => ({ ...m, [p.id]: { x: p.x, y: p.y } }));
        setRemoteHeld(p.held ? p.id : null);
        setLastRtt(Math.max(1, Math.round(performance.now() - p.at)));
        setLastEvent("broadcast");
        setEvents((n) => n + 1);
      })
      .on("broadcast", { event: "cursor" }, ({ payload }) => {
        const p = payload as { key: string; name: string; x: number; y: number };
        setGuests((g) => ({
          ...g,
          [p.key]: { name: p.name, x: p.x, y: p.y, at: performance.now() },
        }));
      })
      .on("presence", { event: "sync" }, () => {
        const state = mirror.presenceState();
        setPresence(Object.keys(state).length);
        // Guest cursors are pruned to whoever is still actually present —
        // a guest who closed the tab shouldn't leave a stranded cursor.
        setGuests((g) => {
          const next: Record<string, DuetGuest> = {};
          for (const [key, guest] of Object.entries(g)) {
            if (key in state) next[key] = guest;
          }
          return next;
        });
        // Self-heal: if `track()` raced or failed, presence would rest at
        // "1 present" forever. Re-track whenever our own key is missing.
        if (!disposed && !(`mira-${epoch}` in state)) {
          void mirror.track({ name: "Mira", kind: "cast" });
        }
      })
      .subscribe(async (status) => {
        watchdog("b")(status);
        if (status === "SUBSCRIBED") await mirror.track({ name: "Mira", kind: "cast" });
      });

    sender
      .on("presence", { event: "sync" }, () => {
        // Same self-heal on the sender side: a raced/failed track() here
        // would otherwise leave Dana permanently missing from presence.
        if (!disposed && !(`dana-${epoch}` in sender.presenceState())) {
          void sender.track({ name: "Dana", kind: "cast" });
        }
      })
      .subscribe(async (status) => {
        watchdog("a")(status);
        if (status === "SUBSCRIBED") await sender.track({ name: "Dana", kind: "cast" });
      });
    senderRef.current = sender;

    /* The change feed. Realtime evaluates the read policy as the SUBSCRIBER,
       and these peers hold their own sockets without a hydrated session — so
       without an explicit token they subscribe as anon and the INSERT arrives
       with its record stripped to {}. The token has to land before the
       postgres_changes channels are created, which is why these are wired in
       a `then` rather than beside the broadcast channels above.

       One feed per peer, deliberately: the claim is that BOTH clients were
       told by the database, and a single shared subscription would only prove
       that one was. */
    const feeds: { unsubscribe: () => void }[] = [];
    void createClient()
      .auth.getSession()
      .then(({ data }: { data: { session: { access_token: string } | null } }) => {
        const token = data.session?.access_token;
        if (disposed || !token) return;
        supabaseA.realtime.setAuth(token);
        supabaseB.realtime.setAuth(token);
        for (const [peer, which] of [
          [supabaseA, "a"],
          [supabaseB, "b"],
        ] as const) {
          const feed = peer
            // <explain:tour-wal-feed>
            // No trigger, no queue, no publish call anywhere in the app: the
            // insert goes to Postgres and the write-ahead log becomes the
            // event. Both panes are subscribed to the same table.
            .channel(`${name}-orders-${which}`)
            .on(
              "postgres_changes",
              { event: "INSERT", schema: "tour", table: "orders" },
              ({ new: row }) => {
                const order = row as { order_ref: string; product: string };
                const tile = {
                  id: order.order_ref,
                  product: order.product,
                  status: "picking",
                };
                // Seeded clear of the three starting tiles. It lands in the
                // same coordinate space as everything else on the board, so
                // it can be dragged like everything else on the board.
                const at = { x: 68, y: 62 };
                if (which === "a") {
                  setPositions((prev) => ({ ...prev, [tile.id]: at }));
                  setWalTileA(tile);
                } else {
                  setMirrored((prev) => ({ ...prev, [tile.id]: at }));
                  setWalTileB(tile);
                }
                setLastEvent("postgres_changes");
                setEvents((n) => n + 1);
              }
            )
            // </explain:tour-wal-feed>
            .subscribe();
          feeds.push(feed);
        }
      });

    // TTL sweep: drop guest cursors that haven't updated in 10s (a guest
    // whose tab died without a clean presence leave shouldn't linger).
    const ttlTimer = setInterval(() => {
      if (disposed) return;
      const now = performance.now();
      setGuests((g) => {
        const next: Record<string, DuetGuest> = {};
        for (const [key, guest] of Object.entries(g)) {
          if (now - guest.at < 10_000) next[key] = guest;
        }
        return next;
      });
    }, 5000);

    return () => {
      disposed = true;
      clearInterval(ttlTimer);
      senderRef.current = null;
      for (const feed of feeds) feed.unsubscribe();
      void supabaseA.removeChannel(sender);
      void supabaseB.removeChannel(mirror);
    };
  }, [sessionSlug, epoch]);

  /* Sub-step 1 places the order. The write happens server-side and nothing
     here waits on its response — the panes find out the same way any other
     subscriber would, off the WAL. Stepping back to 0 re-arms it so the beat
     can be rehearsed, or landed twice in a room that missed it. */
  useEffect(() => {
    if (step === 0) {
      walFiredRef.current = false;
      return;
    }
    if (walFiredRef.current || !sessionSlug) return;
    walFiredRef.current = true;
    setWalFiring(true);
    setWalError(null);
    void tourFetch("/api/tour/order", { method: "POST" })
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          setWalError(body?.error ?? "the write was refused");
          setWalFiring(false);
        }
        // On success the pulse deliberately keeps running. The wait the room
        // actually experiences is arrow-press to card, not arrow-press to
        // HTTP 200 — clearing it here would drop the indicator in the middle
        // of the gap it exists to explain. The tiles clear it.
      })
      .catch(() => {
        setWalError("the write never reached the platform");
        setWalFiring(false);
      });
  }, [step, sessionSlug]);

  /* The card landing is what ends the wait — or a ceiling, so a feed that
     never delivers stops pulsing and says so instead of spinning forever. */
  useEffect(() => {
    if (!walFiring) return;
    if (walTileA || walTileB) {
      setWalFiring(false);
      return;
    }
    const ceiling = setTimeout(() => {
      setWalFiring(false);
      setWalError("the row was written, but no event arrived");
    }, 12_000);
    return () => clearTimeout(ceiling);
  }, [walFiring, walTileA, walTileB]);

  // QR: generated lazily the first time the invite opens.
  useEffect(() => {
    if (!qrOpen || qrDataUrl || !sessionSlug) return;
    void QRCode.toDataURL(`${window.location.origin}/join/${sessionSlug}`, {
      margin: 1,
      width: 128,
    }).then(setQrDataUrl);
  }, [qrOpen, qrDataUrl, sessionSlug]);

  // useCallback (not a plain function decl, matching EnrichProof's `run`
  // and the prior PresenceProof's `onMove`): react-hooks/purity flags
  // performance.now() as an impure call "during render" for any nested
  // function declaration it can't prove is deferred to an event handler.
  const moveTile = useCallback(
    (id: string, clientX: number, clientY: number) => {
      const rect = sceneARef.current?.getBoundingClientRect();
      if (!rect) return;
      // Offsets put the pointer near the tile's centre; the ceilings keep a
      // w-32 tile inside the pane.
      const x = Math.min(70, Math.max(0, ((clientX - rect.left) / rect.width) * 100 - 14));
      const y = Math.min(76, Math.max(0, ((clientY - rect.top) / rect.height) * 100 - 10));
      setPositions((p) => ({ ...p, [id]: { x, y } }));
      if (degraded) {
        // Survival mode: mirror locally so the story survives; receipts
        // elsewhere already say reconnecting. No fake socket evidence.
        setMirrored((m) => ({ ...m, [id]: { x, y } }));
        setRemoteHeld(id);
        return;
      }
      const now = performance.now();
      if (now - lastSent.current < 40) return; // ~25/s: smooth, under limits
      lastSent.current = now;
      void senderRef.current?.send({
        type: "broadcast",
        event: "tile",
        payload: { id, x, y, held: true, at: now },
      });
    },
    [degraded]
  );

  const releaseTile = useCallback(
    (id: string) => {
      setHeldTile(null);
      if (degraded) {
        setRemoteHeld(null);
        return;
      }
      const pos = positions[id];
      void senderRef.current?.send({
        type: "broadcast",
        event: "tile",
        payload: { ...pos, id, held: false, at: performance.now() },
      });
    },
    [degraded, positions]
  );

  const connLabel: Record<ConnState, string> = {
    connecting: t.joining,
    live: t.subscribed,
    reconnecting: t.reconnecting,
  };

  return (
    <div className="w-full space-y-2.5">
      <div className="grid grid-cols-2 gap-6">
        {/* Dana: the interactive client */}
        <DuetPane
          testid="duet-pane-a"
          avatar="D"
          avatarCls="bg-[oklch(from_var(--product-realtime)_l_c_h/25%)] text-[var(--product-realtime)]"
          title="Dana"
          role={t.dragsTiles}
          place={places?.[0]}
          conn={connA}
          connLabel={connLabel[connA]}
          connTestid="duet-conn-a"
          pending={walFiring}
          foot={t.present(presence)}
          foot2={t.lastEvent(lastEvent ?? "—")}
        >
          <div
            ref={sceneARef}
            className="relative h-[calc(var(--px)*420)] touch-none select-none [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:22px_22px]"
          >
            {[...WORLD_BOARD_TILES, ...(walTileA ? [walTileA] : [])].map((tile) => (
              <button
                key={tile.id}
                type="button"
                data-testid={`duet-tile-${tile.id}-a`}
                onPointerDown={(e) => {
                  setHeldTile(tile.id);
                  (e.target as HTMLElement).setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (heldTile === tile.id) moveTile(tile.id, e.clientX, e.clientY);
                }}
                onPointerUp={() => releaseTile(tile.id)}
                style={{ left: `${positions[tile.id].x}%`, top: `${positions[tile.id].y}%` }}
                className={cn(
                  "absolute w-32 cursor-grab rounded-lg border bg-popover px-2 py-2 text-left text-xs leading-normal shadow-md",
                  heldTile === tile.id && "cursor-grabbing border-[var(--product-realtime)]",
                  // The one nobody dragged: it arrived off the WAL, so it
                  // announces itself rather than blending into the board.
                  walTileA?.id === tile.id && "float-in border-brand"
                )}
              >
                <TileLabel tile={tile} status={world.orderStatus(tile.status)} />
              </button>
            ))}
            <GuestCursors guests={guests} />
          </div>
        </DuetPane>

        {/* Mira: the mirror client */}
        <DuetPane
          testid="duet-pane-b"
          avatar="M"
          avatarCls="bg-[oklch(from_var(--product-vector)_l_c_h/25%)] text-[var(--product-vector)]"
          title="Mira"
          role={t.secondClient}
          place={places?.[1]}
          conn={connB}
          connLabel={connLabel[connB]}
          connTestid="duet-conn-b"
          pending={walFiring}
          foot={t.present(presence)}
          foot2={
            !degraded && lastRtt !== null ? t.oneWay(`${lastRtt} ms`) : t.oneWay("—")
          }
        >
          <div className="relative h-[calc(var(--px)*420)] select-none [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:22px_22px]">
            {[...WORLD_BOARD_TILES, ...(walTileB ? [walTileB] : [])].map((tile) => (
              <div
                key={tile.id}
                data-testid={`duet-tile-${tile.id}-b`}
                style={{ left: `${mirrored[tile.id].x}%`, top: `${mirrored[tile.id].y}%` }}
                className={cn(
                  "absolute w-32 rounded-lg border bg-popover px-2 py-2 text-xs leading-normal shadow-md transition-[left,top] duration-100 motion-reduce:transition-none",
                  remoteHeld === tile.id && "border-[var(--product-vector)]",
                  walTileB?.id === tile.id && "float-in border-brand"
                )}
              >
                <TileLabel tile={tile} status={world.orderStatus(tile.status)} />
              </div>
            ))}
            <GuestCursors guests={guests} />
          </div>
        </DuetPane>
      </div>

      {/* Receipt strip. One line, always — it wrapped to two and truncated
          the WAL clause mid-word ("nobody publ…"), which is worse than not
          showing it: a cut-off receipt reads as a broken UI in the exact
          moment the chapter is asking to be believed.

          So it carries only what the room can act on. The session slug is
          gone (it means nothing to an audience, and the storage chapter
          already shows session scoping), and "nobody published it" is gone
          because it is narration — the presenter says it, and it is in the
          notes. The evidence that has to survive is the event type and the
          row. */}
      <p
        data-testid="tour-duet-receipt"
        data-wal={walTileA && walTileB ? "both" : walTileA || walTileB ? "partial" : "waiting"}
        className="flex h-5 items-center gap-4 overflow-hidden whitespace-nowrap px-1 font-mono text-xs text-muted-foreground"
      >
        <span className="flex shrink-0 items-center gap-2">
          <span
            className={cn("size-1.5 rounded-full", degraded ? "bg-destructive" : "bg-brand")}
          />
          {degraded
            ? t.mirroringLocally
            : walTileA || walTileB
              ? "broadcast + presence + postgres_changes"
              : "broadcast + presence"}
        </span>
        <span className="shrink-0">{t.events(events)}</span>
        {walError ? (
          <span className="truncate text-destructive">{t.err(walError)}</span>
        ) : walTileA || walTileB ? (
          <span className="flex min-w-0 gap-4">
            <span className="shrink-0">
              <span className="text-brand">INSERT</span> tour.orders
            </span>
            <span className="truncate text-foreground">{(walTileA ?? walTileB)!.id}</span>
          </span>
        ) : walFiring ? (
          <span className="truncate text-brand">{t.insertRunning}</span>
        ) : null}
      </p>

      {/* the unassuming invite */}
      <div className="flex h-28 items-center gap-3 px-1">
        <button
          type="button"
          data-testid="duet-qr-toggle"
          onClick={() => setQrOpen((o) => !o)}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          {qrOpen ? t.hideInvite : t.inviteRoom}
        </button>
        {qrOpen ? (
          <div className="float-in flex items-center gap-3" data-testid="duet-qr">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt={t.qrAlt} className="size-24 rounded-md bg-white p-1" />
            ) : (
              <span className="size-24 rounded-md border" />
            )}
            <span className="max-w-40 text-xs leading-relaxed text-muted-foreground">
              {t.scanToJoin}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export type DuetPlace = { name: string; time: string };

type BoardTile = { id: string; product: string; status: string };

function TileLabel({ tile, status }: { tile: BoardTile; status: string }) {
  return (
    <>
      <span className="flex items-baseline justify-between gap-2">
        <span className="shrink-0 whitespace-nowrap font-mono font-semibold">{tile.id}</span>
        <span className="whitespace-nowrap text-muted-foreground">{status}</span>
      </span>
      <span className="block truncate text-muted-foreground">{tile.product}</span>
    </>
  );
}

function DuetPane({
  testid,
  avatar,
  avatarCls,
  title,
  role,
  conn,
  connLabel,
  connTestid,
  foot,
  foot2,
  pending,
  place,
  children,
}: {
  place?: DuetPlace;
  testid: string;
  avatar: string;
  avatarCls: string;
  title: string;
  role: string;
  conn: ConnState;
  connLabel: string;
  connTestid: string;
  foot: string;
  foot2: string;
  pending?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      data-testid={testid}
      className="relative overflow-hidden rounded-xl border bg-card"
    >
      {/* A server-side write is in flight. The caption line said so in 11px
          mono, which is unreadable from the back of a room and invisible from
          the front — so the wait looked like nothing happening, which is the
          exact failure the change feed was moved out of the database chapter
          to avoid. The rim carries the same request-trace pulse the storage
          bucket uses, on the two largest objects on screen. No minimum
          duration: when the platform is quick there is no dead air to explain,
          and padding it would undercut a chapter about latency. */}
      {pending ? (
        <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden>
          <rect
            className="trace-edge"
            style={{ x: 1, y: 1, width: "calc(100% - 2px)", height: "calc(100% - 2px)" }}
            rx={11}
            fill="none"
            stroke="var(--brand)"
            strokeWidth={2}
          />
        </svg>
      ) : null}
      {/* browser chrome: each pane is its own browser, somewhere else in the world */}
      <div className="flex items-center gap-3 border-b bg-muted/40 px-3 py-2">
        <span className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="min-w-0 flex-1 truncate rounded-md bg-background px-3 py-1 font-mono text-xs text-muted-foreground">
          orders.app/board
        </span>
        {place ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-foreground">
            <svg viewBox="0 0 24 24" className="size-[1em]" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            {place.name}
            <span className="font-mono text-muted-foreground">{place.time}</span>
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold", avatarCls)}>
          {avatar}
        </span>
        <span className="text-[calc(var(--px)*30.3*var(--ts))] font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{role}</span>
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span
            className={cn(
              "size-1.5 rounded-full",
              conn === "live" ? "bg-brand" : conn === "reconnecting" ? "animate-pulse bg-destructive" : "bg-muted-foreground"
            )}
          />
          <span data-testid={connTestid}>{connLabel}</span>
        </span>
      </div>
      {children}
      <div className="flex gap-4 px-3 py-2 font-mono text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-brand" />
          {foot}
        </span>
        <span className="text-foreground">{foot2}</span>
      </div>
    </div>
  );
}

function GuestCursors({ guests }: { guests: Record<string, DuetGuest> }) {
  return (
    <>
      {Object.entries(guests).map(([key, g]) => (
        <span
          key={key}
          className="pointer-events-none absolute z-10 transition-[left,top] duration-100 motion-reduce:transition-none"
          style={{
            left: `${Math.min(90, Math.max(2, g.x * 100))}%`,
            top: `${Math.min(88, Math.max(2, g.y * 100))}%`,
          }}
        >
          <svg width="11" height="15" viewBox="0 0 12 16" aria-hidden>
            <path d="M0 0 L11 9 L6 9.5 L8.5 15 L6.5 15.8 L4 10.5 L0 13 Z" fill="var(--product-realtime)" />
          </svg>
          <span className="ml-2 rounded bg-[oklch(from_var(--product-realtime)_l_c_h/30%)] px-2 py-px text-xs">
            {g.name}
          </span>
        </span>
      ))}
    </>
  );
}

/* ── vector: one live semantic query ────────────────────────────────── */

/**
 * The Vector chapter.
 *
 * The default query is tuned so it shares no keyword with the document that
 * should win — the corpus says "double-wall vacuum" and "thermal retention",
 * the query says "keep drinks cold on a hike". A correct answer therefore
 * cannot be explained away as keyword matching, and the room does not have to
 * take the presenter's word for it.
 *
 * Results carry the catalog image of whatever product the matched chunk names,
 * which is the same artwork the storage chapter put in the bucket a few
 * minutes earlier. The callback is the point: one world, one set of products,
 * six ways of reaching them.
 */
export function VectorProof() {
  const t = useCopy(PROOF_COPY);
  const world = worldFor(useLocale());
  const queryGloss = world.vectorQueryGloss;
  const [query, setQuery] = useState(WORLD_VECTOR_QUERY);
  const [results, setResults] = useState<
    {
      doc: string;
      similarity: number | null;
      preview: string;
      product: { sku: string; name: string; image: string } | null;
    }[] | null
  >(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function search() {
    setBusy(true);
    setFailed(null);
    const res = await tourFetch("/api/tour/vector", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    if (res.ok) {
      const data = await res.json();
      setResults(data.results);
      setLatency(data.latencyMs);
    } else {
      const data = await res.json().catch(() => null);
      setResults(null);
      setFailed(data?.error ?? `${res.status} ${res.statusText}`);
    }
    setBusy(false);
  }

  return (
    <div className="max-w-3xl space-y-3">
      <div className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && search()}
          className="h-11 flex-1 rounded-xl border bg-card px-4 text-sm"
          data-testid="tour-vector-query"
        />
        <Button onClick={search} disabled={busy} className="h-11" data-testid="tour-vector-search">
          {busy ? t.searching : t.search}
        </Button>
      </div>
      {/* Japanese rooms read a translation of the tuned query; the query sent
          and shown stays English, because the corpus, the keyword half of the
          search and booth offline mode's recordings are all English. The line
          holds its height while the presenter edits, so nothing below moves. */}
      {queryGloss ? (
        <p className="h-4 text-xs text-muted-foreground" data-testid="tour-vector-gloss">
          {query === WORLD_VECTOR_QUERY ? t.queryGloss(queryGloss) : "\u00A0"}
        </p>
      ) : null}
      {failed ? (
        <p className="font-mono text-xs text-destructive" data-testid="tour-vector-error">
          {failed}
        </p>
      ) : null}
      {results ? (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">
            {t.hybridLine(<span className="font-mono">{latency} ms</span>)}
          </p>
          {results.map((r, i) => (
            <div
              key={i}
              data-testid="tour-vector-result"
              className="flex items-center gap-3 rounded-lg border p-2"
            >
              {r.product ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={at(`/tour-catalog/${r.product.image}`)}
                  alt=""
                  aria-hidden
                  className="h-12 w-20 shrink-0 rounded-md border object-cover"
                />
              ) : (
                <span className="h-12 w-20 shrink-0 rounded-md border bg-secondary/40" />
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-baseline gap-3">
                    <span className="truncate font-medium">
                      {r.product ? r.product.name : r.doc}
                    </span>
                    {r.product ? (
                      <span className="truncate font-mono text-xs text-muted-foreground">
                        {r.doc}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-xs",
                      // The top match should look like the top match. A row of
                      // near-identical numbers reads as "the search cannot
                      // tell these apart", which is the doubt this chapter
                      // exists to remove.
                      i === 0 ? "text-brand" : "text-muted-foreground"
                    )}
                  >
                    {r.similarity === null ? "—" : t.match(r.similarity)}
                  </span>
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {/* In Japanese, a product's own blurb, so the room can read
                      the top result against the query. Documents without a
                      product keep their English passage. */}
                  {(r.product && world.productBlurb(r.product.sku)) ??
                    `${r.preview.replace(/^#+\s*/, "")}…`}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ── platform: this deck is a Supabase app ──────────────────────────── */

export function StudioProof() {
  const { supabaseUrl, projectRef } = useTenant();
  const studio = studioFor(supabaseUrl, projectRef);
  const t = useCopy(PROOF_COPY);
  const [stats, setStats] = useState<TourStats | null>(null);
  useEffect(() => {
    tourFetch("/api/tour/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStats(d?.stats ?? null))
      .catch(() => null);
  }, []);

  // The counts are the proof, so they get the opener's scale rather than a
  // table row each. What every number means is the presenter's line.
  return (
    <div className="space-y-8">
      <dl className="grid max-w-4xl grid-cols-5 gap-6">
        <StatTile k={t.statUsers} v={stats?.users} />
        <StatTile k={t.statSessions} v={stats?.sessions} />
        <StatTile k={t.statEnrichments} v={stats?.enrichments} />
        <StatTile k={t.statNotes} v={stats?.notes} />
        <StatTile k={t.statObjects} v={stats?.storageObjects} />
      </dl>
      {studio ? (
        <Button asChild variant="outline">
          <a href={`${studio}/editor?schema=tour`} target="_blank" rel="noreferrer">
            {t.openStudio}
          </a>
        </Button>
      ) : null}
    </div>
  );
}

function StatTile({ k, v }: { k: string; v?: number }) {
  return (
    // dt leads in the markup for a valid list; the number reads first on screen.
    <div className="flex flex-col-reverse pt-3">
      <dt className="mt-1 text-sm text-muted-foreground">{k}</dt>
      <dd className="text-4xl font-medium tabular-nums tracking-tight">
        {v ?? "\u00A0"}
      </dd>
    </div>
  );
}

/**
 * Supabase Compute (private alpha, https://supabase.com/compute). Nothing to
 * call yet, so the proof is what it runs, in the room's words: the two
 * workload shapes and the one deploy command. The chapter badge carries the
 * status; nothing here claims it is generally available.
 */
export function ComputeProof() {
  const t = useCopy(PROOF_COPY);
  return (
    <div className="max-w-4xl space-y-4" data-testid="tour-compute">
      <div className="grid grid-cols-2 gap-4">
        <ComputeShape
          kind={t.sandboxKind}
          what={t.sandboxWhat}
          detail={t.sandboxDetail}
        />
        <ComputeShape
          kind={t.serviceKind}
          what={t.serviceWhat}
          detail={t.serviceDetail}
        />
      </div>
      <div className="inline-flex w-fit items-center rounded-xl border px-4 py-3">
        <code className="font-mono text-sm">
          <span className="text-muted-foreground">$ </span>supabase compute deploy
        </code>
      </div>
    </div>
  );
}

/**
 * Multigres (private alpha, supabase.com/blog/multigres-private-alpha). A
 * scripted failover on the shared diagram renderer, one step per arrow press:
 * three zones, zone a goes down, a replica is promoted. The line underneath
 * names both stages in Supabase's own words; sharding is not drawn.
 */
export function MultigresProof({ step }: { step: number }) {
  const t = useCopy(PROOF_COPY);
  const diagram = multigresDiagramFor(useLocale());
  const s = diagram.steps[Math.min(step, diagram.steps.length - 1)];
  return (
    <div className="max-w-5xl space-y-3" data-testid="tour-multigres">
      <div className="aspect-[1100/540] h-[clamp(340px,56vh,560px)] max-w-full">
        <FlowDiagram diagram={diagram} step={s} stepIndex={Math.min(step, diagram.steps.length - 1)} />
      </div>
      <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-foreground" data-testid="multigres-status">
        <span className="flex items-center gap-2">
          {t.highAvailability}
          <span className="rounded-full border px-2.5 py-0.5 font-mono text-xs">{t.privateAlpha}</span>
        </span>
        <span className="flex items-center gap-2">
          {t.sharding}
          <span className="rounded-full border px-2.5 py-0.5 font-mono text-xs">{t.inDevelopment}</span>
        </span>
      </p>
    </div>
  );
}

function ComputeShape({ kind, what, detail }: { kind: string; what: string; detail: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-5">
      <span className="text-xs font-medium text-muted-foreground">{kind}</span>
      <span className="text-xl font-medium tracking-tight [text-wrap:balance]">{what}</span>
      <span className="text-sm text-muted-foreground">{detail}</span>
    </div>
  );
}
