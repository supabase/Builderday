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
    createFirst: "Create the table on the Database slide first",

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
    dropPrompt: "Drag a file onto the bucket, or drop one of your own.",
    rowsInBefore: "Rows in ",
    rowsInAfter: "",
    reading: "Reading…",
    objectCount: (n: number) => `${n} object${n === 1 ? "" : "s"}`,

    /* edge functions */
    requestTitle: "Request from this browser",
    running: "Running…",
    runRequest: "Run the request",
    structuredResult: "Structured result",
    noResult: (status: string) => `No result: upstream ${status}`,
    answerLandsHere: "The model's answer lands here",
    browser: "Browser",
    calledServerSide: "called server-side",
    retryTail: (error: string) => `${error}. Run it again; the function is stateless.`,
    secretTail: "read inside the function. It never reaches the browser.",
    samePattern: "Same pattern, any API:",

    /* realtime */
    joining: "Joining…",
    subscribed: "Subscribed",
    reconnecting: "Reconnecting…",
    dragsTiles: "drags the tiles",
    secondClient: "second client",
    present: (n: number) => `${n} present`,
    lastEvent: (event: string) => `Last event: ${event}`,
    oneWay: (ms: string) => `One-way: ${ms}`,
    mirroringLocally: "reconnecting, mirroring locally",
    events: (n: number) => `${n} events`,
    insertRunning: "INSERT running on the server…",
    hideInvite: "Hide invite",
    inviteRoom: "Invite the room",
    qrAlt: "join QR",
    scanToJoin: "Scan to join as a cursor. Nothing to install.",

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
