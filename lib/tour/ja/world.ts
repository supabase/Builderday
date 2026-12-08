/**
 * The tour's fictional world, in Japanese: only what the audience reads.
 *
 * Everything the database stores or matches stays as `lib/tour/world.ts`
 * declares it: emails, SKUs, file names, order refs, status values, and the
 * product names (they are what `tour.orders.product` holds and what the corpus
 * text names, so a Japanese room can match a result card to its passage).
 * Cast and brand names stay in Latin script for the same reason.
 *
 * The ops notes and the vector query are glosses, not replacements: the
 * English text is what the function and the search actually receive, and
 * booth offline mode replays recordings keyed by that exact English text.
 */

/** Cast titles by cast key (`WORLD_CAST`, `WORLD_OTHER_CUSTOMERS`). */
export const JA_CAST_TITLES: Record<string, string> = {
  dana: "オレゴン州ポートランドの顧客",
  mira: "コロラド州ボルダーの顧客",
  arlo: "顧客",
  nina: "顧客",
  theo: "顧客",
  rosa: "顧客",
};

/** Product blurbs by SKU (`WORLD_CATALOG`). Names stay as the catalog spells them. */
export const JA_PRODUCT_BLURBS: Record<string, string> = {
  "KS-1042": "真空二重構造のフラスク。24時間の保温・保冷。",
  "KS-2210": "3レイヤーの防水シェル。全シームをシーリング加工。",
  "KS-3308": "フローティング式の雨蓋を備えた40リットルのアルパインパック。",
  "KS-4165": "充電式の600ルーメンランタン。連続40時間点灯。",
  "KS-5501": "不安定な路面に強い深いラグのトレイルランニングシューズ。",
  "KS-6720": "マイナス7℃対応のダウン寝袋。",
  "KS-1108": "こぼれにくい蓋付きの真空断熱マグ。",
  "KS-1215": "ソフトタイプのクーラー。氷を36時間保持。",
  "KS-1330": "750ml フラスクにぴったりの断熱キャリー。",
};

/** Glosses of `WORLD_OPS_NOTES`, same order. Shown beside the English note the function receives. */
export const JA_OPS_NOTE_GLOSSES: string[] = [
  "「注文 KS-1042 が蓋のへこんだ状態で届いた。顧客は返金ではなく、14日までの交換を希望。」",
  "「Ridgeline Shell のサイズについての質問。M と L で迷っていて、サイズガイドでは判断できない。」",
  "「卸売の問い合わせ：大学のアウトドアプログラム向けに Summit Pack を400個、2回に分けて納品。」",
];

/**
 * Order status as displayed (`WORLD_ORDER_STATUSES`; the stored value stays
 * English). "準備中" rather than the warehouse term "ピッキング": the
 * Realtime board tile is w-32 and carries the order ref on the same line,
 * and "ピッキング" wrapped it onto two lines at 1280x720.
 */
export const JA_ORDER_STATUS: Record<string, string> = {
  picking: "準備中",
  packed: "梱包済み",
  shipped: "発送済み",
};

/** Gloss of `WORLD_VECTOR_QUERY`. */
export const JA_VECTOR_QUERY_GLOSS = "ハイキング中に飲み物を冷たく保てるもの";

/** `WORLD_BRAND.what`. */
export const JA_BRAND_WHAT = "アウトドア用品の D2C ブランド";
