/**
 * The opening stack build in Japanese. `stackVariantFor` in ../stack.ts
 * overlays these onto the English variants by row id (rows, pairs), by the
 * English `need` (constants), and by opener (labels, captions).
 *
 * The framing rules of ../stack.ts hold here too: a row says what the app
 * NEEDS, never whose product to buy, and the expertise column names a
 * subject someone has to keep in their head, not a headcount.
 *
 * Product names stay English (`becomes` is not translated). The need column
 * is 10.5rem at text-sm: keep every `need` to ten full-width characters.
 */
import type { ConstantRow, StackPair, StackRow, TourOpener } from "../stack";

export type StackRowJa = Pick<
  StackRow,
  "need" | "vendors" | "owns" | "console" | "expertise" | "caption"
> & { badge?: string };

/** The rows as the platform room words them, by row id. */
export const JA_STACK_ROWS: Record<string, StackRowJa> = {
  database: {
    need: "データの保存",
    vendors: "データを保存する場所が必要",
    owns: "インスタンス、プーラー、マイグレーション",
    console: "Postgres コンソール",
    expertise: "マイグレーションとフェイルオーバー",
    caption: "マイグレーションとフェイルオーバーを担う人",
  },
  storage: {
    need: "ファイルの保存",
    vendors: "ファイルを保存して配信する場所が必要",
    owns: "バケット、CORS、署名付きURL",
    console: "バケットブラウザー",
    expertise: "バケットポリシー",
    caption: "バケットポリシーを把握している人",
  },
  compute: {
    need: "バックエンドの実行",
    vendors: "バックエンドのコードを動かす場所が必要",
    owns: "デプロイ、IAM、コールドスタート",
    console: "関数ログ",
    expertise: "デプロイの経路",
    caption: "デプロイの経路を担当する人",
  },
  auth: {
    need: "ユーザー認証",
    vendors: "ユーザーをサインインさせる仕組みが必要",
    owns: "トークン検証、ユーザーと行の対応付け",
    console: "ユーザーディレクトリ",
    expertise: "トークンとセッション",
    caption: "トークンとセッションを担う人",
  },
  vector: {
    need: "埋め込みの検索",
    vendors: "埋め込みを保存して検索する場所が必要",
    owns: "インデックスと、DB からの同期ジョブ",
    console: "インデックスのメトリクス",
    expertise: "再インデックスのジョブ",
    caption: "再インデックスのジョブを見守る人",
  },
  realtime: {
    need: "リアルタイム配信",
    vendors: "ライブ更新をプッシュする仕組みが必要",
    owns: "チャネル、ファンアウト、リプレイ",
    console: "チャネルモニター",
    expertise: "接続の切断",
    caption: "接続の切断に備えてオンコール対応する人",
  },
  // The AWS room's seventh row, in private alpha.
  "supabase-compute": {
    need: "エージェントの実行",
    vendors: "エージェントや長時間ジョブを動かす場所が必要",
    owns: "サンドボックス、ワーカー、スケジュール",
    console: "サービスログ",
    expertise: "ワーカー群",
    caption: "ワーカー群を運用する人",
    badge: "プライベートアルファ",
  },
};

/** What a room words differently from the platform room, by row id. */
export const JA_ROW_CHANGES: Partial<
  Record<TourOpener, Record<string, Partial<StackRowJa>>>
> = {
  // Mirrors AWS_ROW_CHANGES: AWS Lambda is offered on the turn, so its
  // trade-offs (IAM, cold starts) are not listed as the problem.
  aws: { compute: { owns: "デプロイ、シークレット、ログ" } },
  vercel: {
    database: {
      owns: "プーラー、マイグレーション、プレビューごとのブランチ",
      expertise: "マイグレーションとプーリング",
      caption: "マイグレーションとコネクションプーリングを担う人",
    },
  },
};

/** Constant rows, keyed by their English `need`. Marks are kept from English. */
export const JA_CONSTANTS: Record<string, Pick<ConstantRow, "need" | "vendors" | "owns">> = {
  "Render a front end": {
    need: "フロントエンドの描画",
    vendors: "React または Next.js",
    owns: "自分たちのコード、どの段階でも変更なし",
  },
  "Ship the front end": {
    need: "フロントエンドの公開",
    vendors: "Vercel と Next.js",
    owns: "プレビュー、グローバル CDN、コードは変更なし",
  },
  "Run server code": {
    need: "サーバーコードの実行",
    vendors: "Vercel Functions",
    owns: "route handlers、server actions、AI SDK",
  },
  "Write the app": {
    need: "アプリの実装",
    vendors: "Claude",
    owns: "プロンプトからプルリクエストまで、コードのすべて",
  },
};

/**
 * Kept services on the turn, by row id. Japanese puts the relation after the
 * service ("Amazon Cognito と連携"), so `after` carries it; `lead`, when set,
 * still comes first. None may read as Supabase running on the AWS service.
 */
export const JA_PAIRS: Record<string, Pick<StackPair, "lead" | "after">> = {
  auth: { lead: "", after: " と連携" },
  compute: { lead: "または", after: " を継続利用" },
  vector: { lead: "埋め込みは", after: " から" },
};

export interface StackVariantJa {
  wiringLabel: string;
  doneLabel: string;
  projectLabel: string;
  linkedTo?: string;
  /** First caption (beat 0) and last (the turn); the rows' come from jaCaptionsFor. */
  start: string;
  turn: string;
}

export const JA_VARIANTS: Record<TourOpener, StackVariantJa> = {
  platform: {
    wiringLabel: "ベンダーを選び、自分でつなぎ込む",
    doneLabel: "1つの Supabase プロジェクト",
    projectLabel: "Supabase プロジェクト",
    start: "フロントエンドがあり、その後ろにはまだ何もありません。",
    turn: "1つの Supabase プロジェクトが、6つすべてを提供します。Postgres、Storage、Edge Functions、Auth、Vector、Realtime です。コンソールは1つ、チームも1つで、フロントエンドは変わりません。エージェントも同じプロジェクトで作業できます。Claude、ChatGPT、Cursor、GitHub Copilot、Gemini をはじめ多くのエージェントが、Supabase MCP サーバーとプラグインを通じて使えます。",
  },
  vercel: {
    wiringLabel: "ベンダーを選び、自分でつなぎ込む",
    doneLabel: "Vercel Marketplace から、1つの Supabase プロジェクト",
    projectLabel: "Supabase プロジェクト",
    linkedTo: "キーは Vercel プロジェクトに同期",
    start: "Vercel 上にフロントエンドとサーバーコードがあり、その後ろにはまだ何もありません。",
    turn: "Vercel Marketplace から追加した1つの Supabase プロジェクトが、5つすべてを提供します。Postgres、Auth、Storage、Vector、Realtime です。キーは Vercel プロジェクトに同期され、Vercel 側は変わりません。",
  },
  claude: {
    wiringLabel: "ベンダーを選び、自分でつなぎ込む",
    doneLabel: "Claude と作る、1つの Supabase プロジェクト",
    projectLabel: "Supabase プロジェクト",
    linkedTo: "Supabase MCP サーバー経由で Claude と接続",
    start: "Claude が書いているアプリがあり、その後ろにはまだ何もありません。",
    turn: "1つの Supabase プロジェクトが、6つすべてを提供します。Postgres、Storage、Edge Functions、Auth、Vector、Realtime です。Claude は Supabase MCP サーバーを通じてそのスキーマを読み、変更を反映します。",
  },
  aws: {
    wiringLabel: "ベンダーを選び、自分でつなぎ込む",
    doneLabel: "AWS Marketplace から、1つの Supabase プロジェクト",
    projectLabel: "Supabase プロジェクト",
    linkedTo: "自社の AWS リージョン、AWS で請求",
    start: "フロントエンドがあり、その後ろにはまだ何もありません。",
    turn: "AWS Marketplace から導入する1つの Supabase プロジェクトが、7つすべてを提供します。Postgres、Storage、Edge Functions、Auth、Vector、Realtime、そして Compute（プライベートアルファ）です。バックエンドのコードは Edge Functions で動かすことも、AWS Lambda に残すこともできます。Auth は Amazon Cognito と連携し、Vector は Amazon Bedrock の埋め込みを保存します。エージェントも同じプロジェクトで作業できます。Kiro、Claude、ChatGPT をはじめ多くのエージェントが、Supabase MCP サーバーとプラグインを通じて使えます。",
  },
};

/** The accessible description of each beat, as captionsFor does in English. */
export function jaCaptionsFor(rows: StackRow[], start: string, turn: string): string[] {
  return [
    start,
    ...rows.map(
      (r, i) => `${i + 1}つのサービスをつなぎ込み済み。${r.need}には、${r.caption}が必要です。`
    ),
    turn,
  ];
}
