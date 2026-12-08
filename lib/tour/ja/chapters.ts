import type { ByRoom, ChapterJa } from "./types";

/**
 * Chapter titles (on screen) and ledes (presenter's script), by slug.
 * `aws` holds the AWS room's own chapters and the ones it retitles.
 */
export const JA_CHAPTERS: ByRoom<ChapterJa> = {
  default: {
    "whats-supabase": {
      title: "アプリの裏側には、いくつもの仕組みが要る",
      lede: "つなぎ込むサービスは6つ。それぞれに専用のコンソールがあり、それを熟知した担当者が必要です。",
    },
    opener: {
      title: "Supabase で開発している人たち",
      lede: "週末の個人プロジェクトも上場企業も、同じオープンソースのコアの上で動いています。",
    },
    database: {
      title: "データベースがそのまま API になる",
      lede: "CREATE TABLE を1回。実行した瞬間に何ができあがるか、数えてみましょう。",
    },
    auth: {
      title: "ユーザーもただの行",
      lede: "顧客は2人、ポリシーはひとつ。もう一方としてサインインすると、表示される行がトークンに合わせて切り替わります。",
    },
    storage: {
      title: "ファイルにも同じルールを",
      lede: "ファイルを1つドロップすると、2つのことが起きます。署名付きURLで画像が表示され、storage.objects に新しい行が追加されます。",
    },
    functions: {
      title: "連携レイヤーをデータのすぐ隣に",
      lede: "ブラウザには API キーも CRM の認証情報も置けません。この関数なら置けます。シークレットはサーバー側にとどまり、結果は Postgres に書き込まれます。",
    },
    realtime: {
      title: "2人でひとつの状態を共有",
      lede: "どちらのペインも、同じチャネルへの WebSocket をライブで保持しています。Dana のペインで注文を動かすと、カーソルが止まる前に Mira のペインでも動きます。",
    },
    vector: {
      title: "意味を理解する検索",
      lede: "検索クエリを読み上げてから、トップの結果を読み上げてください。共通する単語はひとつもありません。このデモで見ていただきたいのは、そこです。",
    },
    platform: {
      title: "このプレゼン自体が Supabase アプリ",
      lede: "この20分間ご覧いただいたものはすべて、いま説明しているプラットフォームの上で動いていました。",
    },
    composition: {
      title: "6つのプロダクト、ひとつのデータベース",
      lede: "ここまでご覧いただいたものを、ひとつのリクエストに組み立ててみましょう。",
    },
  },
  aws: {
    "whats-supabase": {
      title: "アプリの裏側には、いくつもの仕組みが要る",
      lede: "つなぎ込むサービスは7つ。それぞれに専用のコンソールがあり、それを熟知した担当者が必要です。",
    },
    composition: {
      title: "AWS 上のアプリと、ひとつのデータベース",
      lede: "ここまでご覧いただいたものを、AWS 上のアプリから Postgres まで、ひとつのリクエストに組み立ててみましょう。",
    },
    compute: {
      title: "エージェントもサービスも、データのすぐ隣で",
      lede: "Supabase Compute はプライベートアルファです。エージェントのサンドボックスと常時稼働のサービスをひとつのランタイムで、データベースと同じリージョンで動かします。",
      badge: "Compute",
      status: "プライベートアルファ",
    },
    multigres: {
      title: "ゾーンが落ちても、データベースは落ちない",
      lede: "Multigres は、Vitess を作ったチームが開発している、Postgres のためのオープンソースのオペレーティングシステムです。その高可用性は、現在プライベートアルファです。",
      badge: "Multigres",
      status: "プライベートアルファ",
    },
  },
};
