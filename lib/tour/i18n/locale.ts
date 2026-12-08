/** Presentation language. The tour on the wall is English only. */
export type Locale = "en";

/** A component's strings, keyed by locale. */
export function copy<T>(table: { en: T }): Record<Locale, T> {
  return table;
}
