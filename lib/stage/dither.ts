/* Builder Day · B/W Dither: the photo style of the Figma file (Speaker photo · Seoul, effect "Builder Day/Photo ·
   B&W dither"), worked out on the CPU so every browser draws it the same way. Line for line the effect's own shader:
   the picture cut into cells, each cell's light read at four points, pushed by contrast and brightness, put on a few
   grey levels by a 4 × 4 ordered (Bayer) pattern, and drawn as a dash with a dark gap on its right. Pure. */

export type Ink = { r: number; g: number; b: number };
export type DitherLook = {
  cellWidth: number; cellHeight: number; // css px at the Figma frame's size
  gap: number; levels: number; contrast: number; brightness: number;
  shadow: Ink; highlight: Ink; // 0 to 1
};

/* the values on the Figma frame, which is 320 px square */
export const FIGMA_FRAME = 320;
/* Figma's render of the effect is this soft (a blur, in px at the frame's size): the dither below plus this blur
   matches Figma's own render of the Seoul speaker photo to about 1.6 levels in 255 on average (2026-12-09) */
export const FIGMA_BLUR = 0.5;
export const FIGMA_LOOK: DitherLook = {
  cellWidth: 3,
  cellHeight: 1,
  gap: 0.22999998927116394,
  levels: 3,
  contrast: 1.3399999141693115,
  brightness: -0.029999999329447746,
  shadow: { r: 0.0820000022649765, g: 0.0820000022649765, b: 0.0820000022649765 },
  highlight: { r: 0.9490000009536743, g: 0.9490000009536743, b: 0.9409999847412109 },
};

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/* src: the picture already drawn at the output's size (RGBA, w × h). cw, ch: one cell in output pixels.
   Returns the dithered RGBA, same size. */
export function dither(src: Uint8ClampedArray, w: number, h: number, cw: number, ch: number, look: DitherLook): Uint8ClampedArray<ArrayBuffer> {
  cw = Math.max(1, cw); ch = Math.max(1, ch);
  const out = new Uint8ClampedArray(w * h * 4);
  const cols = Math.ceil(w / cw), rows = Math.ceil(h / ch);
  const steps = Math.max(2, Math.round(look.levels)) - 1;

  /* the light at a point (in pixels); ImageData is already unpremultiplied, which the shader undoes by hand.
     Nothing there reads as dark */
  const lum = (x: number, y: number) => {
    const px = Math.min(w - 1, Math.max(0, Math.floor(x))), py = Math.min(h - 1, Math.max(0, Math.floor(y)));
    const i = (py * w + px) * 4;
    if (src[i + 3] <= 0) return 0;
    return (0.2126 * src[i] + 0.7152 * src[i + 1] + 0.0722 * src[i + 2]) / 255;
  };

  /* one grey level per cell */
  const q = new Float32Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const bx = cx * cw, by = cy * ch;
    let l = (lum(bx + cw * 0.25, by + ch * 0.25) + lum(bx + cw * 0.75, by + ch * 0.25)
      + lum(bx + cw * 0.25, by + ch * 0.75) + lum(bx + cw * 0.75, by + ch * 0.75)) * 0.25;
    l = clamp01((l - 0.5) * look.contrast + 0.5 + look.brightness);
    const t = (BAYER[(cy & 3) * 4 + (cx & 3)] + 0.5) / 16;
    q[cy * cols + cx] = clamp01(Math.floor(l * steps + t) / steps);
  }

  /* every pixel takes its cell's level, dark in the dash's gap; alpha passes through (ImageData is unpremultiplied,
     so the ink is written whole where the shader multiplies it by alpha) */
  const s = look.shadow, hi = look.highlight;
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5, cy = Math.floor(yc / ch);
    for (let x = 0; x < w; x++) {
      const xc = x + 0.5, cx = Math.floor(xc / cw);
      const local = xc / cw - cx;
      const v = local > 1 - look.gap ? 0 : q[cy * cols + cx];
      const i = (y * w + x) * 4;
      out[i] = Math.round((s.r + (hi.r - s.r) * v) * 255);
      out[i + 1] = Math.round((s.g + (hi.g - s.g) * v) * 255);
      out[i + 2] = Math.round((s.b + (hi.b - s.b) * v) * 255);
      out[i + 3] = src[i + 3];
    }
  }
  return out;
}
