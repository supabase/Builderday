'use client';
import { useEffect, useRef, useState } from 'react';
import { dither, FIGMA_BLUR, FIGMA_FRAME, FIGMA_LOOK } from '@/lib/stage/dither';

/* A person's picture in Builder Day's black and white dither (lib/stage/dither.ts), drawn once into a canvas, so it
   looks the same in every browser. The Figma frame is 320 px with dashes 3 by 1: a bigger picture scales the cells
   with it. Until the canvas is drawn, or where the picture cannot be read (another site that does not allow it),
   the plain picture shows, in grey. */
export function DitherPhoto({ src, className }: { src: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState(0);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = cv.current;
    if (!canvas || size <= 0) return;
    let live = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (!live) return;
      try {
        const dpr = Math.min(3, window.devicePixelRatio || 1), n = Math.round(size * dpr);
        const work = document.createElement('canvas');
        work.width = n; work.height = n;
        const wx = work.getContext('2d', { willReadFrequently: true });
        if (!wx) return;
        /* object-fit: cover, centred */
        const s = Math.max(n / img.naturalWidth, n / img.naturalHeight);
        const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
        wx.drawImage(img, (n - dw) / 2, (n - dh) / 2, dw, dh);
        const k = (size / FIGMA_FRAME) * dpr;
        const px = dither(wx.getImageData(0, 0, n, n).data, n, n, FIGMA_LOOK.cellWidth * k, FIGMA_LOOK.cellHeight * k, FIGMA_LOOK);
        canvas.width = n; canvas.height = n;
        canvas.getContext('2d')?.putImageData(new ImageData(px, n, n), 0, 0);
        setDone(src + '@' + size);
      } catch {
        /* a picture from a site that does not allow reading it: the grey one stays */
      }
    };
    img.src = src;
    return () => { live = false; img.onload = null; };
  }, [src, size]);

  const ready = done === src + '@' + size;
  return (
    <div ref={box} className={className} data-dither={ready ? 'on' : 'off'}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture from the deck, any address */}
      <img className="dp-img" src={src} alt="" />
      {/* Figma's own render of the effect is soft by about half a pixel on its 320 px frame (measured against it) */}
      <canvas ref={cv} className="dp-cv" aria-hidden style={{ filter: `blur(${((FIGMA_BLUR * size) / FIGMA_FRAME).toFixed(3)}px)` }} />
    </div>
  );
}
