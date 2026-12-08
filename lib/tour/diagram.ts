import type { Diagram } from "./demo-types";

/* The closing chapter's diagram: every product composes through one Postgres database. From the console's
   platform-tour manifest (lib/demos/platform-tour.manifest.ts, diagram), stepped by the wall's presses. */
export const TOUR_DIAGRAM: Diagram = {
    viewBox: { w: 1200, h: 680 },
    nodes: [
      { id: "client", label: "Browser / App", sublabel: "one SDK, one set of keys", x: 450, y: 14, w: 300 },
      { id: "api", label: "Auto REST + Realtime APIs", sublabel: "PostgREST · generated from schema", x: 430, y: 210, w: 340 },
      { id: "auth", label: "Auth", sublabel: "GoTrue · JWTs", product: "auth", x: 20, y: 437, w: 200 },
      { id: "storage", label: "Storage", sublabel: "signed URLs · CDN", product: "storage", x: 20, y: 580, w: 200 },
      { id: "postgres", label: "Postgres", sublabel: "rows · policies · vectors · events", product: "database", x: 420, y: 410, w: 360, h: 150, gate: true },
      { id: "edgefn", label: "Edge Functions", sublabel: "Deno · deployed globally", product: "edge-functions", x: 975, y: 437, w: 195 },
      { id: "realtime", label: "Realtime", sublabel: "WAL → WebSocket", product: "realtime", x: 975, y: 580, w: 195 },
    ],
    edges: [
      { id: "sdk", from: "client", to: "api", label: "one SDK" },
      { id: "rls", from: "api", to: "postgres", label: "RLS on every row" },
      { id: "identity", from: "auth", to: "postgres", label: "users are rows" },
      { id: "filemeta", from: "storage", to: "postgres", label: "metadata + policies", fromSide: "right", toSide: "bottom" },
      { id: "samedb", from: "edgefn", to: "postgres", label: "same database" },
      { id: "wal", from: "postgres", to: "realtime", label: "WAL → live events", fromSide: "bottom", toSide: "left" },
      { id: "push", from: "realtime", to: "client", label: "WebSocket push", fromSide: "right", toSide: "right" },
    ],
    steps: [
      {
        title: "One client, one SDK",
        narration:
          "One SDK, one generated API surface, and every request lands in Postgres. The API isn't a service in front of your data; it's generated from the schema and serves straight out of it.",
        activeNodes: ["client", "api", "postgres"],
        activeEdges: ["sdk", "rls"],
      },
      {
        title: "Identity is a row away",
        narration:
          "Sign-in issues a JWT, and the user behind it is a row in the same database. Every query that follows is evaluated as that user.",
        activeNodes: ["auth", "postgres"],
        activeEdges: ["identity"],
      },
      {
        title: "Every byte governed",
        narration:
          "File metadata lives in Postgres, so the policies guarding files are the same SQL guarding rows. Nothing escapes the access model.",
        activeNodes: ["storage", "postgres"],
        activeEdges: ["filemeta"],
        gateCallout: "storage policies are SQL too",
      },
      {
        title: "Compute beside the data",
        narration:
          "Edge Functions run the logic that isn't a query, and they call the same database as the same user, so authorization holds inside compute.",
        activeNodes: ["edgefn", "postgres"],
        activeEdges: ["samedb"],
      },
      {
        title: "Changes become events",
        narration:
          "Writes stream off the write-ahead log as live events. The feed is derived from the source of record, so it can't drift from the data.",
        activeNodes: ["postgres", "realtime", "client"],
        activeEdges: ["wal", "push"],
      },
      {
        title: "Six products, one database, zero glue code",
        narration:
          "This is the whole tour on one screen. Postgres is the center of gravity; everything else composes through it. The integration work between these products shipped with the platform.",
        activeNodes: [
          "client",
          "api",
          "auth",
          "storage",
          "postgres",
          "edgefn",
          "realtime",
        ],
        activeEdges: [
          "sdk",
          "rls",
          "identity",
          "filemeta",
          "samedb",
          "wal",
          "push",
        ],
      },
    ],
  };
