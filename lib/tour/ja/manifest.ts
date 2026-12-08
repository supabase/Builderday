import type { ExplainCard, ObjectionHandler } from "@/lib/tour/demo-types";
import type { BeatJa, ByRoom, DiagramJa } from "./types";

/**
 * The tour manifest's Japanese: run of show (presenter), explain cards and
 * the composition diagram (audience), objections and checkpoints (presenter).
 */
export const JA_BEATS: ByRoom<BeatJa> = {
  default: {
    "whats-supabase": {
      title: "最初から全部入り：つなぎ込むサービス6つか、プロジェクト1つか",
      show: [
        "サービスごとに → を1回押します。行が表示されるたびに、その用途を口にします。",
        "最後の1回で、3列がまとめて切り替わります。フロントエンドの行を指します。ここは一度も変わっていません。",
        "エージェントの話では、「チーム」の下の「エージェント」を指します。",
      ],
      close: {
        engineer: "数えているのはベンダーではなく、つなぎ込むサービスの数です。クラウドアカウントをひとつにまとめても、このリストは短くなりません。",
        architect: "プロジェクトひとつ、コンソールひとつ。行にもファイルにもベクトルにも、ひとつのセキュリティモデルが効きます。ベンダーごとの専門家は要りません。",
        exec: "サービスが6つあれば、運用するものが6つ、誰かが把握し続けなければならない領域が6つあります。これが統合の論点です。証明はこのあとでお見せします。",
      },
    },
    opener: {
      title: "オープナー：スライドではなく、動くコード",
      show: [
        "ライブのカウントを指します。",
        "リストから顧客を2、3社挙げます。",
      ],
      close: {
        engineer: "最初のスライドは SELECT 文です。",
        architect: "このプラットフォームを紹介しているコンソール自体が、このプラットフォームで作られています。これがリファレンスアーキテクチャです。",
        exec: "すでに1,000万人を超える開発者が、この選択をしています。",
      },
    },
    database: {
      title: "Database：1文で、書いていない3つのものが手に入る",
      show: [
        "レバーを引きます。3つのパネルが埋まるまで、話さずに待ちます。",
        "REST のレスポンス、生成された型、拒否された書き込みを順に指します。",
      ],
      close: {
        engineer: "PostgREST も型ジェネレーターもカタログを読むので、古くなる生成コードがそもそもありません。",
        architect: "認可はすべてのアクセス経路の下にあるので、どのクライアントもそれを迂回できません。",
        exec: "チームが作り、その後も保守するはずだった3つのものが、スキーマと一緒に手に入りました。",
      },
    },
    auth: {
      title: "Auth：トークンと、それで開くもの",
      show: [
        "クレームを読み上げます。subject、role、有効期限です。",
        "サインイン方法を指します。",
      ],
      close: {
        engineer: "標準の JWT です。どこでも検証でき、独自のセッション形式はありません。",
        architect: "ユーザー情報とデータがひとつのストアにあるので、認可はネットワーク呼び出しではなく JOIN で済みます。",
        exec: "SSO、MFA、ソーシャルログインはプラットフォームに含まれています。ベンダーも契約もひとつです。Good Tape は Auth0 から移行して、ID 管理のコストを60%削減しました。",
      },
    },
    storage: {
      title: "Storage：すべてのバイトを同じルールで管理",
      show: [
        "商品画像をバケットにドラッグします。",
        "署名付きURLから表示された画像を指し、次にその行を指します。",
      ],
      close: {
        engineer: "Storage のポリシーは objects テーブルに対する RLS です。ポリシーの言語はどこでもひとつです。",
        architect: "行とファイルが同じアクセスモデルを共有するので、監査すべき2つ目のシステムはありません。",
        exec: "1回のセキュリティレビューで、データもファイルもカバーできます。",
      },
    },
    functions: {
      title: "Edge Functions：連携レイヤーをライブで",
      show: [
        "リクエストを実行します。ブラウザ、関数、モデル、Postgres とレールをたどります。",
        "見てもらえるようにクリックしていると伝えます。最後は新しい行で締めます。",
      ],
      close: {
        engineer: "Deno 上の TypeScript です。数秒でデプロイでき、リポジトリと一緒にバージョン管理されます。",
        architect: "シークレットはサーバー側にとどまり、結果は行として書き込まれます。クライアントが不要な認証情報を持つことはありません。",
        exec: "すでに費用を払っている CRM やモデルの呼び出しを、別のサーバーレス基盤を立てずにつなぎ込めます。",
      },
    },
    realtime: {
      title: "Realtime：データベースがブロードキャストする",
      show: [
        "左のカードをドラッグします。カーソルが止まる前に、右でも動きます。",
        "Presence の一覧を指します。",
      ],
      close: {
        engineer: "今のは postgres_changes、つまり WAL をそのままストリームしたものです。保守するトリガーも運用するキューもなく、今ご覧いただいたアプリには publish の呼び出しもありません。",
        architect: "イベントストリームは基幹データから派生しているので、データとずれることがありません。",
        exec: "メッセージブローカーの専任チームなしで、リアルタイムのコラボレーション機能を提供できます。",
      },
    },
    vector: {
      title: "Vector：意味を理解する検索",
      show: [
        "クエリを読み上げ、続けてトップの結果を読み上げます。",
        "呼び出しを指します。SQL 関数ひとつです。",
      ],
      close: {
        engineer: "pgvector と全文検索をひとつの RPC で。2つ目のクエリエンジンは要りません。",
        architect: "同期すべきベクトルデータベースがないので、ずれも生まれず、検索にもひとつのセキュリティモデルが効きます。",
        exec: "すでにお持ちのデータで、すでに運用しているプラットフォームの中で AI 検索ができます。Humata は検索を Postgres に移して、ベクトルデータベースのコストを4分の1にしました。",
      },
    },
    platform: {
      title: "Platform：ボンネットを開ける",
      show: [
        "このプロジェクトの Studio を開きます。tour スキーマが表示されます。",
        "作成したテーブルとそのポリシー、次に Advisors を指します。",
      ],
      close: {
        engineer: "Studio も CLI も、スタック全体がオープンソースです。ローカルでも本番でも同じツールを使えます。",
        architect: "ダッシュボードは、マイグレーションが書き込むのと同じ Postgres のカタログを読んでいます。信頼できる情報源はひとつです。",
        exec: "このプラットフォームが、自分自身のセールスピッチを動かすところをご覧いただきました。これが、信頼性を語る根拠です。",
      },
    },
    composition: {
      title: "構成：ひとつのリクエスト、6つのプロダクト",
      show: [
        "図のステップを矢印キーで進めます。",
        "最後のフレームで止め、締めの一言を伝えます。",
      ],
      close: {
        engineer: "図にあるすべてのプロダクトに、ひとつの SDK とひとつの認証情報でアクセスできます。",
        architect: "Postgres がすべての中心です。すべてのプロダクトがそれを通じて、ひとつのセキュリティモデルのもとで組み合わさります。",
        exec: "この6つのプロダクトをつなぐ作業は、プラットフォームに最初から含まれています。予算を割かなくていい項目です。Shotgun はここに統合して、インフラコストを83%削減しました。",
      },
    },
  },
  aws: {
    "whats-supabase": {
      title: "最初から全部入り：つなぎ込むサービス7つか、プロジェクト1つか",
      show: [
        "サービスごとに → を1回押します。行が表示されるたびに、その用途を口にします。",
        "最後の1回で、7つがひとつの Supabase プロジェクトになります。列を上から、3つの AWS の名前を読み上げます。Lambda、Cognito、Bedrock です。",
        "Compute を指し、プライベートアルファだと伝えます。",
        "「チーム」の下の「エージェント」を指します。同じプロジェクトが、多くの人がすでに使っているツールからも使えます。",
      ],
      close: {
        engineer: "Supabase は Cognito のトークンをサードパーティプロバイダーとして受け付け、Lambda はプーラー経由で Postgres に接続します。AWS 側で書き直すものはありません。",
        architect: "AWS のサービスはそのままです。ひとつの Supabase プロジェクトが、データ、ファイル、ベクトル、イベントをひとつのセキュリティモデルのもとで保持します。",
        exec: "AWS Marketplace で購入できるので、契約するベンダーを増やさずに、すでにある AWS のコミットを消化できます。",
      },
    },
    composition: {
      title: "構成：AWS 上のアプリと、その裏のひとつのデータベース",
      show: [
        "構成図を開き、矢印キーでステップを進めます。",
        "Cognito と Lambda のステップでは、ペアを説明します。AWS のサービスは役割をそのままに、Supabase がデータレイヤーを加えます。",
        "最後のフレームで止め、締めの一言を伝えます。",
      ],
      close: {
        engineer: "リクエストがブラウザから来ても、Edge Function から来ても、Lambda から来ても、Cognito のトークンはひとつ、Postgres のポリシーもひとつです。",
        architect: "AWS のサービスの隣で、Postgres がすべての中心になります。Supabase のすべてのプロダクトがそれを通じて、ひとつのセキュリティモデルのもとで組み合わさります。",
        exec: "AWS への投資はそのまま生きます。アプリの裏の連携作業は、プラットフォームに最初から含まれています。",
      },
    },
    compute: {
      title: "Compute：エージェントのサンドボックスと常時稼働のサービス",
      show: [
        "まずプライベートアルファのタグを指し、ライブで動かさないのはこのチャプターだけだと伝えます。",
        "2枚のカードを読み、次にデプロイコマンドを読みます。",
      ],
      close: {
        engineer: "サービスは Node、Deno、または任意の Dockerfile で動きます。supabase compute deploy でデプロイし、データベースのすぐ隣で実行されます。",
        architect: "エージェントが書いたコードは、信頼できないコードのために作られた短命のサンドボックスで、Postgres と同じリージョン、同じネットワークの中で実行されます。",
        exec: "エージェントのサンドボックスもバックエンドもひとつのプラットフォームで動き、追加のベンダー契約は要りません。",
      },
    },
    multigres: {
      title: "Multigres：高可用性（プライベートアルファ）",
      show: [
        "→ を押してゾーン a を落とします。切断アイコンが表示されてから話し始めます。",
        "もう一度 → を押すと昇格です。ゾーン b がプライマリになります。",
        "図の下のステータス行を指します。",
      ],
      close: {
        engineer: "アプリは標準の Postgres 接続文字列をひとつ持つだけです。プーリングは組み込みで、アプリのコードは一切変えません。",
        architect: "各プロジェクトはアベイラビリティーゾーンをまたいで3つの Postgres ノードを動かし、プライマリが落ちるとレプリカが自動で昇格します。",
        exec: "ゾーン障害が起きても、データベースは止まりません。現在プライベートアルファで、有料プランの組織はアクセスを申請できます。",
      },
    },
  },
};

/** By card id. */
export const JA_EXPLAIN: Record<string, Pick<ExplainCard, "title" | "summary">> = {
  "tour-stack": {
    title: "スタックの代わりに、プロジェクトひとつ",
    summary:
      "あらゆるアプリの裏には、データ、ファイル、認証、検索、ライブ更新と、それらの間で動くコードがあります。どれもつなぎ込む対象であり、見張るコンソールであり、誰かが把握し続けなければならない領域です。ひとつの Supabase プロジェクトがそれらを提供し、このあとの各チャプターがその一部をライブで証明します。",
  },
  "tour-stats": {
    title: "最初のスライドはクエリ",
    summary:
      "ライブのカウントと編集できる見出しは、このプロジェクトの Postgres データベースの行です。自動生成された REST API を通じて取得しています。",
  },
  "tour-table": {
    title: "1つの文から、3つの成果物",
    summary:
      "テーブルを作ったのは素の SQL です。REST のレスポンス、生成された行の型、匿名の書き込みに対する 42501 の拒否は、どれもテーブルができたあとに実際に行った呼び出しで、すべて同じスキーマを読んでいます。テーブルはセッションごとに名前空間が分かれているので、複数のプレゼンターが同時に使っても衝突しません。",
  },
  "tour-jwt": {
    title: "ポリシーはひとつ、ユーザーは2人",
    summary:
      "2人の顧客はどちらも実在の Supabase Auth ユーザーです。レバーを引くとサーバー側でもう一方としてサインインし、本物の JWT を発行します。行の横にあるポリシーはマイグレーションのテキストそのもので、件数は SECURITY DEFINER で集計した合計です。顧客は RLS で隠された行を数えられません。そこがポイントです。",
  },
  "tour-storage": {
    title: "SQL のポリシーで守られたアップロード",
    summary:
      "ファイルは Supabase Storage に送られ、有効期限付きの署名付きURLとして返ってきました。横のパネルは storage.objects に対する SELECT です。一覧は Postgres の行であり、だからこそアクセスルールが Row Level Security なのです。",
  },
  "tour-enrich": {
    title: "連携レイヤーをライブで",
    summary:
      "ひとつのリクエストで、ブラウザがメモと JWT を送り、関数がサーバー側でシークレットを読み、モデルを呼び出し、構造化された結果を Postgres に書き込みました。画面上のリージョン、レイテンシ、行 ID は、関数自身のレスポンスから取得しています。",
  },
  "tour-presence": {
    title: "2つのソケット、ひとつのチャネル、そして WAL",
    summary:
      "各ペインはそれぞれ独立した WebSocket クライアントで、同じチャネルを購読しています。タイルの位置は Broadcast イベントで、Presence はスキャンして参加したスマートフォンも含め、すべてのソケットを数えます。2つ目のステップで現れるカードは別物です。誰も publish していません。tour.orders に INSERT され、各ペインがそれぞれの postgres_changes の購読でそれを知りました。片方に現れてもう片方へミラーされるのではなく、両方のペインにそれぞれ現れるのはそのためです。",
  },
  "tour-vector": {
    title: "セマンティック検索は SQL 関数",
    summary:
      "クエリは入力された言葉を埋め込みに変換し、元の行の隣に保存された pgvector の埋め込みと照合します。ベクトル検索とキーワード検索をひとつの RPC で融合しています。クエリとトップの結果には共通のキーワードがないので、全文検索ではこの一致を説明できません。",
  },
  "tour-studio": {
    title: "Studio も同じカタログを読む",
    summary:
      "ダッシュボードはオープンソースで、まさにこのプロジェクトの Postgres カタログをライブで読んでいます。ツアーがいま作ったテーブル、ポリシー、ログです。",
  },
  "tour-composition": {
    title: "Postgres を通じて組み合わさる",
    summary:
      "最後の図は実際のアーキテクチャです。すべてのプロダクトがひとつの Postgres データベースを通じて、ひとつのセキュリティモデルのもとで組み合わさり、ひとつの SDK からアクセスされます。",
  },
};

/** By the English objection text. */
export const JA_OBJECTIONS: Record<string, ObjectionHandler> = {
  "Is this just Firebase for Postgres?": {
    objection: "これは Postgres 版の Firebase にすぎないのでは？",
    response:
      "その比較では、どちらの良さも伝わりません。Firebase は独自のドキュメントストアですが、こちらは本物の Postgres です。既存の SQL、拡張機能、ツールがそのまま使え、複雑な JOIN、ACID トランザクション、大規模でも効くインデックスも、回避策ではなくネイティブに使えます。今日ご覧いただいたもの（Auth、Storage のポリシー、Realtime）はすべて、データベースそのものの中で表現されています。離れるときは pg_dump ですべてを持ち出せます。Firebase にはそれが言えません。",
  },
  "What happens at enterprise scale?": {
    objection: "エンタープライズ規模ではどうなりますか？",
    response:
      "Postgres と同じ方法でスケールし、その方法はよく知られています。読み取りの多い負荷にはリードレプリカ（最大5つ）、コネクションプーリングは組み込み、コンピュートはプロジェクトごとに個別にサイズを選べ、エンタープライズでは 99.9% の稼働率 SLA があります。データベースブランチングで PR ごとに専用の環境ができるので、規模が大きくなってもチームのスピードは落ちません。実際のワークロードについての誠実な答えは、POC でのベンチマークです。数字は主張するより、お見せしたいと考えています。",
  },
  "Can we self-host? What about lock-in?": {
    objection: "セルフホストはできますか？ロックインはどうですか？",
    response:
      "コア全体がオープンソースで（Postgres、GoTrue、PostgREST、Realtime、Storage、Studio）、セルフホスト版はクラウドと同じコンポーネントで動きます。オール・オア・ナッシングでもありません。BYOC なら、データプレーンをお客様自身の AWS アカウントの中で PrivateLink 経由で動かし、コントロールプレーンは Supabase が管理します。出口は pg_dump であって、独自 API を相手にした移行プロジェクトではありません。ここでのロックインとは Postgres にロックインされることで、多くの企業はむしろそこを目指しています。",
  },
  "How does pricing work at our size?": {
    objection: "私たちの規模だと、料金はどうなりますか？",
    response:
      "コンピュートベースで予測可能です。成功するほど跳ね上がる操作単位の料金ではなく、必要なデータベースインスタンスのサイズを選びます。エグレスとストレージは透明な従量課金です。その規模の組織であれば、POC で実際の使用量をもとに見積もります。請求額は、驚くものではなく計算できるものであるべきです。",
  },
  "Is open source safe for regulated industries?": {
    objection: "オープンソースは規制業界でも安全ですか？",
    response:
      "クラウドプラットフォームは SOC 2 Type II の監査を受けており、対象となるワークロード向けの HIPAA アドオンに加えて、ネットワーク制限、ロールベースのアクセス制御、データベースの監査ログ、DDoS 対策がプラットフォームに含まれています。オープンソースは、その懸念とは逆に働きます。セキュリティチームはブラックボックスを信頼する代わりに、ポリシーを強制しているコードを1行残らず読めます。規制上必要であれば、同じ OSS のコアを当社のクラウドでも、自社の境界の内側でも動かせます。",
  },
};

/** By checkpoint key. */
export const JA_CHECKPOINTS: Record<string, { name: string; description: string }> = {
  "1": {
    name: "オープナー",
    description: "最初のフレームに戻り、スタックのビルドもステップ1に戻します。",
  },
  "2": {
    name: "予備のテーブル",
    description: "ライブでの作成がうまくいかないときに、事前に作成したセッションテーブルを表示します。",
  },
};

/** The composition finale, every room (AWS's extra nodes and steps included). */
export const JA_COMPOSITION: DiagramJa = {
  text: {
    // Nodes
    "Browser / App": "ブラウザ / アプリ",
    "one SDK, one set of keys": "SDK もキーもひとつ",
    "Auto REST + Realtime APIs": "自動生成の REST + Realtime API",
    "PostgREST · generated from schema": "PostgREST · スキーマから生成",
    "GoTrue · JWTs": "GoTrue · JWT",
    "signed URLs · CDN": "署名付きURL · CDN",
    "rows · policies · vectors · events": "行 · ポリシー · ベクトル · イベント",
    "Deno · deployed globally": "Deno · グローバルにデプロイ",
    // Edges
    "one SDK": "ひとつの SDK",
    "RLS on every row": "すべての行に RLS",
    "users are rows": "ユーザーも行",
    "metadata + policies": "メタデータ + ポリシー",
    "same database": "同じデータベース",
    "WAL → live events": "WAL → ライブイベント",
    "WebSocket push": "WebSocket でプッシュ",
    // Gate callouts
    "storage policies are SQL too": "Storage のポリシーも SQL",
    // AWS room
    "Your app on AWS": "AWS 上のアプリ",
    "your user pool": "既存のユーザープール",
    "your services": "既存のサービス",
    "read by RLS": "RLS が読み取る",
    "via pooler": "プーラー経由",
  },
  steps: {
    "One client, one SDK": {
      title: "クライアントひとつ、SDK ひとつ",
      narration:
        "SDK はひとつ、生成される API もひとつ。すべてのリクエストは Postgres に届きます。API はデータの前に置かれた別のサービスではありません。スキーマから生成され、データから直接応答します。",
    },
    "Identity is a row away": {
      title: "ユーザーもただの行",
      narration:
        "サインインすると JWT が発行され、その背後のユーザーは同じデータベースの行です。以降のすべてのクエリは、そのユーザーとして評価されます。",
    },
    "Every byte governed": {
      title: "すべてのバイトを同じルールで管理",
      narration:
        "ファイルのメタデータは Postgres にあるので、ファイルを守るポリシーは、行を守るのと同じ SQL です。アクセスモデルから漏れるものはありません。",
    },
    "Compute beside the data": {
      title: "データの隣で動くコンピュート",
      narration:
        "Edge Functions はクエリではないロジックを実行し、同じデータベースを同じユーザーとして呼び出します。だから認可は、コンピュートの中でも保たれます。",
    },
    "Changes become events": {
      title: "変更がイベントになる",
      narration:
        "書き込みは、先行書き込みログ（WAL）からライブイベントとしてストリームされます。フィードは基幹データから派生しているので、データとずれることはありません。",
    },
    "Six products, one database, zero glue code": {
      title: "6つのプロダクト、ひとつのデータベース、つなぎのコードはゼロ",
      narration:
        "ツアーの全体が、この1画面にあります。Postgres がすべての中心で、ほかのすべてはそれを通じて組み合わさります。これらのプロダクトをつなぐ作業は、プラットフォームに最初から含まれています。",
    },
    // AWS room
    "Your app on AWS, one database behind it": {
      title: "AWS 上のアプリと、ひとつのデータベース",
      narration:
        "ツアーの全体が、この1画面にあります。アプリ、Cognito、Lambda は AWS に残ります。その裏では Postgres がすべての中心となり、Supabase のすべてのプロダクトがそれを通じて組み合わさります。",
    },
    "Cognito signs in, Postgres decides": {
      title: "サインインは Cognito、判断は Postgres",
      narration:
        "Amazon Cognito がユーザーをサインインさせます。Supabase はそのトークンをサードパーティプロバイダーとして受け付けるので、同じ行レベルのポリシーが、各 Cognito ユーザーに何が見えるかを決めます。",
    },
    "Lambda and Edge Functions, one database": {
      title: "Lambda と Edge Functions、データベースはひとつ",
      narration:
        "AWS Lambda は既存のサービスと AWS のイベントハンドラーを実行し、プーラー経由で同じ Postgres に接続します。Edge Functions はデータの隣で動きます。どちらも同じ行を見ています。",
    },
  },
};
