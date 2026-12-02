/* look.ts: the project share card's look (the image a post shows for a project's link). Every taste decision is here,
   tuned on /dev/cards and saved in saved/card.config.json; the card is a pure function of this look and the project.

   The rules (fixed, not knobs): the site's night or paper ground; Geist and Geist Mono only, beside the Builder Day
   logo; every picture is characters (the text globe facing the project's city, the city's code in 5 by 7 dot matrix,
   the `::|` hatch, the dotted grid); green has one job, the city's [+] and the project's place; the name is said once
   and is the biggest words; the screenshot is set like a print, a hairline round it and a hatched shadow under it;
   the right side is always the globe facing the city with the city's name under it; the place shows only once the
   city's voting has closed (sites cache a card, so anything live would go out of date), and nothing stands in for it.

   Modes, the sub-directions:
   - ticket: the site's sheets as a horizontal ticket; the screenshot fills the body, the stub carries the globe and
     the city, and the place once voting has closed, across a perforation with notches cut in it;
   - globe: the text globe facing the city fills the right half, the name big on the left, the screenshot as a small
     print over the globe's dark side;
   - print: the screenshot large with its hatched shadow on the dotted grid, the globe and the name beside it. */
export type CardMode = 'ticket' | 'globe' | 'print';
export type CardGround = 'night' | 'paper';
export type CardHatch = 'globe' | 'dense' | 'dots';
export type CardLook = {
  mode: CardMode; ground: CardGround; seed: number;
  /* the text globe: its rows, and the size of a character in px */
  globeRows: number; glyph: number;
  /* the dot-matrix code: columns a dot takes; the print's shadow in cells under the code and the screenshot */
  dotW: number; shadow: number; hatch: CardHatch;
  /* the dotted grid behind (a dot every n cells, 0: none) and how strong the globe is (0 to 1) */
  grid: number; globeInk: number;
  /* what the card says: the screenshot, the place and votes, the handle */
  shot: boolean; stats: boolean; by: boolean;
};
export const CARD_MODES: CardMode[] = ['ticket', 'globe', 'print'];
export const CARD_GROUNDS: CardGround[] = ['night', 'paper'];
export const CARD_HATCHES: CardHatch[] = ['globe', 'dense', 'dots'];
export const CARD_DEF: CardLook = {
  mode: 'ticket', ground: 'night', seed: 7,
  globeRows: 15, glyph: 13,
  dotW: 2, shadow: 1, hatch: 'globe',
  grid: 4, globeInk: 0.7,
  shot: true, stats: true, by: true,
};
/* [min, max, step]: every value inside these draws a whole card */
export const CARD_BOUNDS: Record<string, [number, number, number]> = {
  seed: [1, 99999, 1], globeRows: [9, 25, 2], glyph: [10, 18, 1], dotW: [1, 3, 1], shadow: [0, 2, 1], grid: [0, 8, 1], globeInk: [0.3, 1, 0.05],
};
export function clampCard(s: Partial<CardLook> | null | undefined): CardLook {
  const o = { ...CARD_DEF, ...(s || {}) } as CardLook & Record<string, unknown>;
  if (!CARD_MODES.includes(o.mode)) o.mode = CARD_DEF.mode;
  if (!CARD_GROUNDS.includes(o.ground)) o.ground = CARD_DEF.ground;
  if (!CARD_HATCHES.includes(o.hatch)) o.hatch = CARD_DEF.hatch;
  for (const [k, [a, b]] of Object.entries(CARD_BOUNDS)) { const v = Number(o[k]); o[k] = Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : CARD_DEF[k as keyof CardLook]; }
  for (const k of ['seed', 'glyph', 'dotW', 'shadow', 'grid'] as const) o[k] = Math.round(o[k]);
  o.globeRows = Math.round(o.globeRows) | 1;
  o.shot = o.shot !== false; o.stats = o.stats !== false; o.by = o.by !== false;
  return o;
}

/* the grounds in hex (the image renderer knows no oklch), from the sheets' and the email's inks */
export type CardInks = { ground: string; card: string; ink: string; ink2: string; ink3: string; line: string; green: string; art: string; dim: string };
export const CARD_INK: Record<CardGround, CardInks> = {
  night: { ground: '#0e0f0e', card: '#161716', ink: '#edefee', ink2: '#b9bbba', ink3: '#7f8180', line: '#343534', green: '#3ecf8e', art: '#9a9c9b', dim: '#3a3b3a' },
  paper: { ground: '#d9dbdd', card: '#f1f2f3', ink: '#1d1e20', ink2: '#45474a', ink3: '#6b6d70', line: '#c3c5c8', green: '#006942', art: '#55575a', dim: '#c1c3c6' },
};
