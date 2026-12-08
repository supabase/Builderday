import type { DiagramJa } from "./types";

/**
 * MULTIGRES_DIAGRAM in Japanese, applied with `localizeDiagram`. The claims
 * are the private alpha post's, unchanged: three nodes across zones, automatic
 * promotion within seconds, requests held during failover, one connection
 * string. Sharding is still not drawn.
 */
export const JA_MULTIGRES: DiagramJa = {
  text: {
    "zone a": "ゾーン a",
    "zone b": "ゾーン b",
    "zone c": "ゾーン c",
    "Your app": "アプリ",
    "one Postgres connection string": "Postgres の接続文字列は1つ",
    "Multigres gateway": "Multigres ゲートウェイ",
    "pooling built in": "プーリング内蔵",
    Primary: "プライマリ",
    Replica: "レプリカ",
    replication: "レプリケーション",
    "holding requests": "リクエストを保留中",
    "Former primary": "元プライマリ",
    promoted: "昇格",
  },
  steps: {
    "Three nodes across zones": {
      title: "ゾーンをまたぐ3ノード",
      narration:
        "各プロジェクトは、1つのリージョン内の複数のアベイラビリティーゾーンにまたがって、3つの Postgres ノードで動きます。書き込みはプライマリが受け付けます。",
    },
    "Zone a goes down": {
      title: "ゾーン a がダウン",
      narration:
        "プライマリのゾーンがダウンします。レプリカが引き継ぐまでの間、ゲートウェイはリクエストを保留できます。",
    },
    "A replica takes over": {
      title: "レプリカが引き継ぐ",
      narration:
        "ゾーン b のレプリカが数秒以内に自動で昇格します。アプリの接続文字列は同じままで、コードの変更は不要です。",
    },
  },
};
