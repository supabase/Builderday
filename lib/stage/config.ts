/* The stage's look: the direction, the wall's screen, its sizes and every stage-only timing. Saved to
   saved/stage.config.json; the wall and the remote read the same file. Durations that the whole site shares
   (a press, a slide, a flash) stay in saved/motion.config.json; these are the ones only a wall needs, because a wall is
   read from the back of a room and its moves travel further than a page's. Pure. */

export type StageDir = 'tube' | 'board' | 'plain' | 'cover' | 'orbit' | 'print' | 'broadcast' | 'keynote';
export const STAGE_DIRS: [StageDir, string][] = [['broadcast', 'Broadcast'], ['keynote', 'Keynote'], ['cover', 'Cover'], ['orbit', 'Orbit'], ['print', 'Print'], ['tube', 'Tube'], ['board', 'Board'], ['plain', 'Plain']];
/* the directions drawn on the Builder Day cover: the text globe behind, the mark, the cells, the hosted-by line */
export const isCover = (d: StageDir) => d === 'cover' || d === 'orbit' || d === 'print';
/* the 2026-12-04 looks (the stage plan): Broadcast (a scorebug, a timing tower, lower thirds, the globe as the set) and
   Keynote (huge type, one thing at a time); both draw their own scenes (components/stage/v2) */
export const isV2 = (d: StageDir) => d === 'broadcast' || d === 'keynote';

export type StageCfg = {
  dir: StageDir;
  /* the wall's screen: line darkness and pitch (px at 1080), the red and blue step on type (px at 1080), grain */
  lines: number; pitch: number; fringe: number; grain: number;
  /* the safe margin on every side, as a share of the wall */
  safe: number;
  /* the second ink, as OKLCH lightness on the wall's ground (7:1 or better from 0.72 up) */
  ink2: number;
  /* the beam on the wall: its spot (px at 1080) and how bright a line is */
  beam: number; bright: number;
  /* stage-only timings, ms: a step landing, a beam line drawing on, the seven folding into one, the line from
     Prototype to Petabyte, a row overtaking another */
  enterMs: number; drawMs: number; foldMs: number; lineMs: number; glideMs: number;
  /* the ranking re-sorts on a board tick, seconds; the talk timer of the top 3, minutes */
  tick: number; talkMin: number;
  /* how many entries arriving show on Building, and how many rows the ranking has */
  arrivals: number; rows: number;
  /* the cover's globe: its land's grey (0 to 255 on the wall's ground), one turn step every globeStep ms (whole frames
     of the study, 3.6 degrees each), how long it takes to move to the next scene's place (Orbit), its size against
     the cover's (1: as on the cover, the sphere about 1560 px across) */
  globeInk: number; globeStep: number; globeMove: number; globeSize: number;
  /* the dashed line down the middle, and the hosted-by line along the bottom */
  guide: number; hosted: number;
  /* the boards' views (the frame's looks): how long each shows while they take turns, s; a pulse column, min; how
     many hatch characters the leader's bar is */
  viewSec: number; pulseBin: number; barCells: number;
  /* Broadcast's way in: the QR and its address as one piece (plain: the code with the address under it; card: one
     frame, the address in a cell under the code; ticket: the card with the site's perforated stub; plate: the address
     printed on the code's own light plate; spine: the address up the code's side), the code's width (px at 1080), and
     the address on two lines (the site, then the place) */
  door: StageDoor; doorQr: number; doorSplit: number;
};
export type StageDoor = 'plain' | 'card' | 'ticket' | 'plate' | 'spine';
export const STAGE_DOORS: [StageDoor, string][] = [['plain', 'Plain'], ['card', 'Card'], ['ticket', 'Ticket'], ['plate', 'Plate'], ['spine', 'Spine']];

const STAGE_DEF: StageCfg = {
  dir: 'tube',
  lines: 0.26, pitch: 3, fringe: 1.6, grain: 0.035,
  safe: 0.05, ink2: 0.76,
  beam: 1.7, bright: 1,
  enterMs: 420, drawMs: 640, foldMs: 1100, lineMs: 1400, glideMs: 700,
  tick: 10, talkMin: 2,
  arrivals: 5, rows: 10,
  globeInk: 68, globeStep: 420, globeMove: 900, globeSize: 1,
  guide: 1, hosted: 1,
  viewSec: 12, pulseBin: 5, barCells: 30,
  door: 'plain', doorQr: 360, doorSplit: 1,
};

const STAGE_BOUNDS: Record<string, [number, number, number]> = {
  lines: [0, 0.5, 0.01], pitch: [2, 6, 1], fringe: [0, 3, 0.1], grain: [0, 0.1, 0.005],
  safe: [0.03, 0.08, 0.005], ink2: [0.7, 0.86, 0.01],
  beam: [0.6, 4, 0.1], bright: [0.3, 2, 0.05],
  enterMs: [0, 900, 10], drawMs: [0, 1600, 20], foldMs: [0, 2400, 20], lineMs: [0, 3000, 20], glideMs: [0, 1400, 20],
  tick: [2, 60, 1], talkMin: [1, 5, 0.5],
  arrivals: [3, 8, 1], rows: [8, 12, 1],
  globeInk: [30, 150, 1], globeStep: [120, 2000, 10], globeMove: [0, 2000, 20], globeSize: [0.6, 1.4, 0.01],
  viewSec: [5, 40, 1], pulseBin: [2, 15, 1], barCells: [12, 48, 1], doorQr: [240, 440, 10],
};
const TOGGLES = ['guide', 'hosted', 'doorSplit'];

export function clampStage(c: Partial<StageCfg> | Record<string, unknown> | null | undefined): StageCfg {
  const o = { ...STAGE_DEF } as Record<string, unknown>, src = (c || {}) as Record<string, unknown>;
  for (const k of Object.keys(STAGE_DEF)) {
    const v = src[k];
    if (v === undefined) continue;
    if (k === 'dir') { if (STAGE_DIRS.some(([d]) => d === v)) o.dir = v; continue; }
    if (k === 'door') { if (STAGE_DOORS.some(([d]) => d === v)) o.door = v; continue; }
    if (TOGGLES.includes(k)) { o[k] = v ? 1 : 0; continue; }
    const b = STAGE_BOUNDS[k], n = Number(v);
    if (b && Number.isFinite(n)) o[k] = Math.min(b[1], Math.max(b[0], n));
  }
  for (const k of ['pitch', 'tick', 'arrivals', 'rows', 'globeInk', 'globeStep', 'globeMove', 'viewSec', 'pulseBin', 'barCells', 'doorQr']) o[k] = Math.round(o[k] as number);
  return o as StageCfg;
}

/* the wall's custom properties. Under reduced motion every stage timing is 0 (the stylesheet says so too), so each
   step lands without moving. */
export function stageVars(c: StageCfg): Record<string, string> {
  return {
    '--st-lines': String(c.lines), '--st-pitch': String(c.pitch), '--st-fringe': String(c.fringe), '--st-grain': String(c.grain),
    '--st-safe': String(c.safe), '--st-ink2': `oklch(${c.ink2} 0.004 100)`,
    '--st-globe-move': c.globeMove + 'ms', '--st-view': String(c.viewSec),
    '--st-enter': c.enterMs + 'ms', '--st-draw': c.drawMs + 'ms', '--st-fold': c.foldMs + 'ms', '--st-line': c.lineMs + 'ms', '--st-glide': c.glideMs + 'ms',
  } as Record<string, string>;
}
