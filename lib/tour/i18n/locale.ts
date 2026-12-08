/**
 * Presentation language. A presenter picks it in the M menu (the tour's
 * `language` setting, presenter-only: never a room default), so two people
 * sharing an instance can present in different languages.
 *
 * English is the source. Japanese lives beside it: in a `.ja.ts` sibling for
 * data modules (chapters, stack rows, the world), and in a `copy({ en, ja })`
 * table for a component's own strings. `copy` makes the compiler refuse a
 * Japanese table that misses a key, so a new English string cannot ship
 * untranslated by accident.
 *
 * Product and service names stay in English in both languages (Supabase,
 * Postgres, Edge Functions, Row Level Security, Amazon Cognito), the way
 * Japanese developer docs write them.
 */

export const LOCALES = ["en", "ja"] as const;
export type Locale = (typeof LOCALES)[number];

export function isLocale(v: unknown): v is Locale {
  return LOCALES.includes(v as Locale);
}

/** The ?lang= override for one link, then the presenter's setting, then English. */
export function resolveLocale(
  param: string | null | undefined,
  setting: string | undefined
): Locale {
  if (isLocale(param)) return param;
  return isLocale(setting) ? setting : "en";
}

/** A component's strings in every locale; the Japanese table must match the English one. */
export function copy<T>(table: { en: T; ja: NoInfer<T> }): Record<Locale, T> {
  return table;
}

/** Pick one value per locale: `pick(locale, "Rows", "行")`. For one-off strings outside a copy table. */
export function pick<T>(locale: Locale, en: T, ja: T): T {
  return locale === "ja" ? ja : en;
}

/**
 * Overlay a locale's partial translation onto English records, matched by an
 * id. Anything the table leaves out stays English: the room-specific
 * variants (Vercel, Claude) are translated only where Japanese rooms use them.
 */
export function overlay<T, K extends string>(
  items: T[],
  idOf: (item: T) => K,
  table: Partial<Record<K, Partial<T>>> | undefined
): T[] {
  if (!table) return items;
  return items.map((item) => {
    const t = table[idOf(item)];
    return t ? { ...item, ...t } : item;
  });
}
