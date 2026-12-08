import type { PlainJob, PlainNote } from "../plain";

/**
 * The plain-words cut of What's Supabase in Japanese (lib/tour/plain.ts is
 * the English source). Jobs by id; step titles and presenter beats by their
 * English text, so the AWS cut's own lines match only where it has them.
 *
 * Widths: a job line is 19px in a ~300px column (truncates past ~14
 * characters), a service card is 280px wide. Keep to those.
 *
 * The search example and the bug it finds share no word (支払い vs 決済),
 * as in English: that is the Vector beat's whole point. Not 止まる on the
 * search side: the bug message would then share the verb.
 */

type JobJa = Pick<PlainJob, "job" | "example" | "service" | "upkeep">;

export const JA_PLAIN_JOBS: Record<PlainJob["id"], JobJa> = {
  auth: {
    job: "サインインした人を知る",
    example: "社内の Google ログインや SSO",
    service: "サインインのサービス",
    upkeep: "ログイン設定の管理",
  },
  database: {
    job: "すべてを覚えておく",
    example: "メッセージ、ステータス、担当者",
    service: "データベース",
    upkeep: "バックアップの計画",
  },
  storage: {
    job: "ファイルを保管する",
    example: "スクリーンショット、PDF、録画",
    service: "ファイルストレージ",
    upkeep: "ファイル権限の設定",
  },
  vector: {
    job: "意味で探す",
    example: "「支払いで詰まる人」でバグが見つかる",
    service: "検索インデックス",
    upkeep: "同期し続けるデータのコピー",
  },
  realtime: {
    job: "全員の画面をすぐ更新",
    example: "Mira の担当が Dana にも見える",
    service: "ライブ更新のサーバー",
    upkeep: "接続の維持",
  },
  functions: {
    job: "サーバーでコードを実行",
    example: "AI の要約をチャットに投稿",
    service: "バックエンドサーバー",
    upkeep: "デプロイとシークレットキー",
  },
};

/** The AWS cut's two changed examples. */
export const JA_PLAIN_AWS_JOBS: Partial<Record<PlainJob["id"], Partial<JobJa>>> = {
  auth: { example: "Amazon Cognito で社内ログイン" },
  functions: { example: "Bedrock の要約を投稿" },
};

/** Step titles (the headline over each press), by English title. */
export const JA_PLAIN_TITLES: Record<string, string> = {
  "This is the part people see": "利用者が目にするのは、この画面",
  "Every part of it needs something behind it": "どの部分にも裏で支える仕組みが要る",
  "Usually that's six separate services to set up": "ふつうは6つのサービスを別々に用意する",
  "With Supabase it's one project": "Supabase なら、1つのプロジェクトで済む",
  "With Supabase it's one project, on AWS": "Supabase なら、AWS 上の1つのプロジェクトで済む",
  "An AI tool builds the feature on Supabase": "AI ツールが Supabase で機能を作る",
};

export const JA_PLAIN_TOOL = {
  prompt: "緊急のメッセージが届いたら、要約してチームのチャットに投稿して。",
  reply: "完了しました。これからは緊急のメッセージが届くと、短い要約がチームのチャットに投稿されます。",
  added: {
    database: {
      title: "すべてのメッセージに緊急フラグ",
      detail: "ステータスや担当者と同じ場所に保存",
    },
    "edge-functions": {
      title: "チームのチャットに要約を投稿",
      detail: "サーバーで動くので、AI のキーは外に出ない",
    },
  } as Record<string, { title: string; detail: string }>,
  awsFunctionsDetail: "サーバーで動くので、Amazon Bedrock のキーは外に出ない",
  rule: {
    title: "顧客のメールを読めるのはサポートチームだけ",
    detail: "画面が何を求めても、データベースが守る",
  },
};

/** Presenter beats, by the English `at` mark. Same count and order as English. */
export const JA_PLAIN_NOTES: Record<string, Pick<PlainNote, "label" | "beats">> = {
  "0:00": {
    label: "アプリ",
    beats: [
      "これは、チームが顧客からのフィードバックを受けるための受信箱です。",
      "この画面なら、Lovable や Cursor を使えば半日で作れます。",
      "画面は簡単な部分です。動かすための仕組みは、すべてその裏にあります。",
    ],
  },
  "0:20": {
    label: "裏で動く仕事（1回押すごとに1つ。画面を指してから、仕事を言います）",
    beats: [
      "Dana は会社の Google アカウントでサインインしました。Dana が誰なのかを把握しているのは Supabase Auth です。",
      "メッセージも、そのステータスと担当者も、すべて Postgres のデータベースにあります。",
      "顧客が添付したスクリーンショットはファイルです。Storage に保存されています。",
      "「支払いで詰まる人」と検索すると、決済のバグが出てきました。共通する言葉はなく、意味で一致しています。",
      "Mira がバグを引き受けると、Dana の画面にも再読み込みなしで表示されます。",
      "AI の要約とチームのチャットへの投稿はサーバーで動くので、シークレットキーがブラウザに置かれることはありません。",
    ],
  },
  "1:40": {
    label: "6つのサービスから、1つのプロジェクトへ（1回押すとまとまります）",
    beats: [
      "ふつうは、これらがそれぞれ別のサービスで、誰かが用意して動かし続ける必要があります。",
      "Supabase なら6つすべてが1つのプロジェクトにあるので、何かが壊れたときに確認するダッシュボードも1つです。",
    ],
  },
  "2:20": {
    label: "AI ツールの役割",
    beats: [
      "作りたい機能を AI ツールに説明すると、このプロジェクトで作ってくれます。",
      "Lovable、Bolt、v0 は各ツールの中から接続します。Cursor、Claude、OpenAI、Gemini、Grok、Devin は Supabase MCP サーバー経由で接続します。",
      "顧客のメールに関するルールはデータベースにあるので、AI が作った画面に誤りがあっても、見てはいけない人にメールが表示されることはありません。",
      "どの部分も、フルツアーで実際に動くところをお見せできます。",
    ],
  },
};

/** The AWS cut's three changed beats, by its English beat. */
export const JA_PLAIN_AWS_BEATS: Record<string, string> = {
  "Dana signed in with her work login through Amazon Cognito. Supabase reads that token to decide what she can see.":
    "Dana は Amazon Cognito 経由で、社内アカウントでサインインしました。Supabase はそのトークンを読んで、見られる範囲を決めます。",
  "The summary comes from Amazon Bedrock, called on the server, so no AWS key sits in the browser.":
    "要約はサーバーから呼び出す Amazon Bedrock が作るので、AWS のキーがブラウザに置かれることはありません。",
  "Kiro connects through the Supabase power. Lovable, Bolt and v0 connect from inside each tool; the rest, through the Supabase MCP server.":
    "Kiro は Supabase power で接続します。Lovable、Bolt、v0 は各ツールの中から、残りは Supabase MCP サーバー経由で接続します。",
};
