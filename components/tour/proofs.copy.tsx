/**
 * The live chapter panels' own strings (proofs.tsx).
 *
 * HTTP lines, SQL, JSON keys, table and function names, status codes, event
 * names, and anything the platform or the model returned are shown as they
 * came. A `.tsx` file, so an entry can render a live value inside its words.
 */
import type { ReactNode } from "react";
import { copy } from "@/lib/tour/i18n/locale";

export const PROOF_COPY = copy({
  en: {
    err: (message: string): string => message,

    /* opener: the label under each big number, by the fact's English label */
    factLabel: (label: string): string => label,

    /* database */
    created: "created",
    liveApi: (seconds: string) => `live API in ${seconds}s`,
    creating: "Creating…",
    createTable: "Create the table",
    methodSelect: "Select",
    methodInsert: "Insert",
    methodUpdate: "Update",
    methodDelete: "Delete",
    methodEdit: "Edit",
    rowsOf: (n: number, total: number) => `${n} of ${total} rows`,
    allRows: (total: number) => `all ${total} rows`,
    noToken: "no token",
    withToken: "signed in",
    noRows: "0 rows",
    owner: "owner",
    whoLabel: "Signed in as",
    signedOut: "Signed out",
    createFirst: "First create the table on the Database slide.",

    /* auth: identity */
    signingIn: "Signing in…",

    /* auth: providers */
    ssoLabel: "Enterprise SSO over SAML 2.0 or OIDC",
    socialLabel: "Social and third-party OAuth",
    authPlus: "Plus magic links, phone OTP, MFA, and anonymous sessions.",

    /* storage */
    desktopHint: (label: string) => `${label}: drag onto the bucket, or click`,
    uploadedAlt: "uploaded live",
    uploading: "Uploading…",
    privateBucket: "Private bucket",
    signedUrl: "signed URL, expires in 10 min",
    dropPrompt: "Drag a picture into the bucket.",
    rowsInBefore: "Rows in ",
    rowsInAfter: "",
    reading: "Reading…",
    objectCount: (n: number) => `${n} object${n === 1 ? "" : "s"}`,

    /* edge functions */
    requestTitle: "Request from this browser",
    running: "Running…",
    runRequest: "Run the request",
    structuredResult: "Structured result",
    noResult: (status: string) => `No result: the AI service answered ${status}`,
    answerLandsHere: "The answer shows here",
    browser: "Browser",
    calledServerSide: "called on the server",
    retryTail: (error: string) => `${error.replace(/\.+$/, "")}. Run it again.`,
    secretTail: "stays on the server. The browser never sees it.",
    samePattern: "Works the same with",

    /* realtime */
    joining: "Joining…",
    subscribed: "Subscribed",
    reconnecting: "Reconnecting…",
    dragsTiles: "moves the cards",
    secondClient: "watches",
    present: (n: number) => `${n} present`,
    lastEvent: (event: string) => `Last event: ${event}`,
    oneWay: (ms: string) => `Delay: ${ms}`,
    mirroringLocally: "Reconnecting…",
    events: (n: number) => `${n} events`,
    insertRunning: "INSERT running on the server…",
    moveOrder: "Move an order",
    hideInvite: "Hide invite",
    inviteRoom: "Invite the room",
    qrAlt: "join QR",
    scanToJoin: "Scan with your phone to join.",

    /* vector */
    searching: "Searching…",
    search: "Search",
    hybridLine: (latency: ReactNode): ReactNode => (
      <>
        Hybrid search, {latency} in Postgres
      </>
    ),
    match: (pct: number) => `${pct}% match`,
  },
});
