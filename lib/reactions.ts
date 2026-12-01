/* Reactions on a project: six kinds, one of each per person, pressed again to take back. They never count as votes and
   never move the ranking. While a city's vote counts are hidden their counts are hidden too (they would show which
   entries are liked); your own presses always show. The words are what a screen reader says. */
export const REACTS = [
  ['fire', '🔥', 'Fire'],
  ['mind', '🤯', 'Mind blown'],
  ['love', '😍', 'Love it'],
  ['lol', '😂', 'Funny'],
  ['clap', '👏', 'Applause'],
  ['ship', '🚀', 'Ship it'],
] as const;
export type ReactKind = (typeof REACTS)[number][0];
export type ReactCounts = Partial<Record<ReactKind, number>>;
export const REACT_KINDS = REACTS.map((r) => r[0]) as ReactKind[];
export const isReact = (k: unknown): k is ReactKind => typeof k === 'string' && (REACT_KINDS as string[]).includes(k);
export const glyphOf = (k: ReactKind) => REACTS.find((r) => r[0] === k)![1];
export const wordOf = (k: ReactKind) => REACTS.find((r) => r[0] === k)![2];

/* the Supabase products a project's page called, by key, in this order, with the names people know */
export const PRODUCT_NAMES: Record<string, string> = { database: 'Database', auth: 'Auth', realtime: 'Realtime', storage: 'Storage', functions: 'Edge Functions' };
export const productNames = (keys: readonly string[] | undefined) => (keys ?? []).filter((k) => PRODUCT_NAMES[k]).map((k) => PRODUCT_NAMES[k]);

/* the sample day: counts that grow with an entry's votes, seeded by its id, so every visit shows the same */
const hash = (n: number) => { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
export function sampleReacts(id: number, votes: number): ReactCounts {
  const out: ReactCounts = {};
  REACT_KINDS.forEach((k, j) => { const w = hash(id * 7 + j); const n = Math.round(votes * w * w * (j === 0 ? 0.55 : 0.3)); if (n > 0) out[k] = n; });
  return out;
}
export function sampleProducts(id: number): string[] {
  const keys = Object.keys(PRODUCT_NAMES), out = ['database'];
  keys.slice(1).forEach((k, j) => { if (hash(id * 13 + j) < (j === 0 ? 0.6 : 0.35)) out.push(k); });
  return out;
}
/* the two most given, for a ranking row */
export const topReacts = (c: ReactCounts | undefined, n = 2) => REACT_KINDS.map((k) => [k, c?.[k] ?? 0] as const).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n);
