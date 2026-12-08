/**
 * The live chapter panels' own strings (proofs.tsx), English and Japanese.
 *
 * What stays English in both: HTTP lines, SQL, JSON keys, table and function
 * names, status codes, event names, and anything the platform or the model
 * returned. Error text that came back from a server stays as it came; only
 * the panel's own fallback messages are translated, through `err`.
 *
 * A `.tsx` sibling rather than `.ts`: where Japanese puts the words in a
 * different order around a live value (「61 件中 4 件」), the entry renders
 * the value itself.
 */
import type { ReactNode } from "react";
import { copy } from "@/lib/tour/i18n/locale";

/** The panels' own fallback errors, by their English text. Anything else passes through. */
const JA_ERRORS: Record<string, string> = {
  "read failed": "読み取りに失敗しました",
  "type generation unavailable": "型を生成できません",
  "the write was accepted, check the policy": "書き込みが受け付けられました。ポリシーを確認してください",
  "request failed": "リクエストに失敗しました",
  "table creation failed": "テーブルを作成できませんでした",
  "sign-in failed": "サインインに失敗しました",
  "the listing never reached the platform": "一覧のリクエストがプラットフォームに届きませんでした",
  "model reply was not the expected shape": "モデルの応答が想定した形ではありません",
  "the write was refused": "書き込みが拒否されました",
  "the write never reached the platform": "書き込みがプラットフォームに届きませんでした",
  "the row was written, but no event arrived": "行は書き込まれましたが、イベントが届きませんでした",
};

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
    restLabel: "Your table",
    typesLabel: "TypeScript types",
    rlsLabel: "Access check",
    logsLabel: "API logs",
    logsCall: "Every request this table answered",
    noRange: "no range header",
    denied: "denied",

    /* auth: identity */
    claimsTitle: "Access token claims",
    policyBefore: "Policy on ",
    policyAfter: "",
    visibleOf: (visible: ReactNode, total: number): ReactNode => (
      <>
        {visible} of {total}{" "}
        orders visible
      </>
    ),
    readingLower: "reading…",
    signingIn: "Signing in…",
    signInAs: (first: string) => `Sign in as ${first}`,
    signedInAs: (name: string, title: string) => `Signed in as ${name}, ${title}`,

    /* auth: providers */
    byoAuth: "Bring your own auth",
    cognitoTail: "tokens work under the same policies",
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
    noteGlossPrefix: "",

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
    queryGloss: (gloss: string) => gloss,
    hybridLine: (latency: ReactNode): ReactNode => (
      <>
        Hybrid search, {latency} in Postgres
      </>
    ),
    match: (pct: number) => `${pct}% match`,

    /* studio */
    statUsers: "auth users",
    statSessions: "tour sessions",
    statEnrichments: "enrichments",
    statNotes: "notes rows",
    statObjects: "storage objects",
    openStudio: "Open Supabase Studio on this project ↗",

    /* compute */
    sandboxKind: "Agent sandbox",
    sandboxWhat: "Runs your agents' code, then goes away",
    sandboxDetail: "Isolated, for code you don't trust",
    serviceKind: "Always-on service",
    serviceWhat: "Serves your API or backend",
    serviceDetail: "Node, Deno, or any Dockerfile",

    /* multigres */
    highAvailability: "High availability",
    privateAlpha: "private alpha",
    sharding: "Sharding",
    inDevelopment: "in development",
  },
  ja: {
    err: (message: string): string =>
      JA_ERRORS[message] ??
      message.replace(/^listing failed \((\d+)\)$/, "一覧の取得に失敗しました ($1)"),

    factLabel: (label: string): string =>
      ({ developers: "開発者", "GitHub stars": "GitHub スター" })[label] ?? label,

    created: "作成済み",
    liveApi: (seconds: string) => `${seconds}秒で API が稼働`,
    creating: "作成中…",
    createTable: "テーブルを作成",
    methodSelect: "取得",
    methodInsert: "追加",
    methodUpdate: "更新",
    methodDelete: "削除",
    methodEdit: "編集",
    rowsOf: (n: number, total: number) => `${total} 行中 ${n} 行`,
    allRows: (total: number) => `全 ${total} 行`,
    noToken: "トークンなし",
    withToken: "ログイン済み",
    noRows: "0 行",
    owner: "所有者",
    whoLabel: "ログイン中",
    signedOut: "ログアウト",
    createFirst: "まずデータベースのスライドでテーブルを作成",
    restLabel: "テーブル",
    typesLabel: "TypeScript の型",
    rlsLabel: "アクセスチェック",
    logsLabel: "API ログ",
    logsCall: "このテーブルが応答したリクエスト",
    noRange: "range ヘッダーなし",
    denied: "拒否",

    claimsTitle: "アクセストークンのクレーム",
    policyBefore: "",
    policyAfter: " のポリシー",
    visibleOf: (visible: ReactNode, total: number): ReactNode => (
      <>
        {total}件中{visible}件の注文が見えています
      </>
    ),
    readingLower: "読み込み中…",
    signingIn: "サインイン中…",
    signInAs: (first: string) => `${first} としてサインイン`,
    signedInAs: (name: string, title: string) => `${name}（${title}）としてサインイン中`,

    byoAuth: "既存の認証基盤をそのまま利用",
    cognitoTail: "のトークンも同じポリシーで動作",
    ssoLabel: "SAML 2.0 / OIDC によるエンタープライズ SSO",
    socialLabel: "ソーシャルログインとサードパーティ OAuth",
    authPlus: "ほかにもマジックリンク、電話番号 OTP、MFA、匿名セッションに対応。",

    desktopHint: (label: string) => `${label}：バケットにドラッグ、またはクリック`,
    uploadedAlt: "ライブでアップロードした画像",
    uploading: "アップロード中…",
    privateBucket: "プライベートバケット",
    signedUrl: "署名付き URL、10分で失効",
    dropPrompt: "ファイルをバケットにドラッグ。手元のファイルをドロップしても OK。",
    rowsInBefore: "",
    rowsInAfter: " の行",
    reading: "読み込み中…",
    objectCount: (n: number) => `${n}件のオブジェクト`,

    requestTitle: "このブラウザからのリクエスト",
    running: "実行中…",
    runRequest: "リクエストを実行",
    structuredResult: "構造化された結果",
    noResult: (status: string) => `結果なし：上流で ${status}`,
    answerLandsHere: "モデルの回答がここに届く",
    browser: "ブラウザ",
    calledServerSide: "サーバー側から呼び出し",
    retryTail: (error: string) => `${error}。もう一度実行してください。関数はステートレスです。`,
    secretTail: "は関数の中で読み取られ、ブラウザには一切届きません。",
    samePattern: "同じパターンで、どの API にも：",
    noteGlossPrefix: "訳：",

    joining: "接続中…",
    subscribed: "購読中",
    reconnecting: "再接続中…",
    dragsTiles: "タイルを動かす",
    secondClient: "2つ目のクライアント",
    present: (n: number) => `${n}人が接続中`,
    lastEvent: (event: string) => `直近のイベント：${event}`,
    oneWay: (ms: string) => `片道遅延：${ms}`,
    mirroringLocally: "再接続中、ローカルでミラーリング",
    events: (n: number) => `${n} イベント`,
    insertRunning: "サーバーで INSERT を実行中…",
    hideInvite: "招待を閉じる",
    inviteRoom: "会場のみなさんを招待",
    qrAlt: "参加用 QR コード",
    scanToJoin: "スキャンしてカーソルとして参加。インストール不要。",

    searching: "検索中…",
    search: "検索",
    queryGloss: (gloss: string) => `意味：「${gloss}」。検索は英語のまま実行します。`,
    hybridLine: (latency: ReactNode): ReactNode => (
      <>
        Postgres 内でハイブリッド検索、{latency}
      </>
    ),
    match: (pct: number) => `一致度 ${pct}%`,

    statUsers: "Auth ユーザー",
    statSessions: "ツアーセッション",
    statEnrichments: "AI で整理した結果",
    statNotes: "notes の行",
    statObjects: "Storage オブジェクト",
    openStudio: "このプロジェクトの Supabase Studio を開く ↗",

    sandboxKind: "エージェント用サンドボックス",
    sandboxWhat: "エージェントのコードを実行し、終われば消える",
    sandboxDetail: "信頼できないコードのための隔離環境",
    serviceKind: "常時稼働のサービス",
    serviceWhat: "API やバックエンドを提供",
    serviceDetail: "Node、Deno、または任意の Dockerfile",

    highAvailability: "高可用性",
    privateAlpha: "プライベートアルファ",
    sharding: "シャーディング",
    inDevelopment: "開発中",
  },
});
