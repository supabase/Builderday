'use client';
import { useEffect, useRef } from 'react';
import { applyScreen, type ScreenHandle } from './apply';
import type { ScreenCfg } from './config';

/* The screen kit as a part a page can use.
   - <Screen cfg> turns the kit on for its page (the lines, the grain, the corners, big type under the lines).
   - The glass globes are [data-globe] elements, drawn by mountGlobes (globe.ts) with one canvas.
   - .fringe, .cell, .cell-open and .cell-closing are classes; the mark and the click come from the wheel. */

export function Screen({ cfg }: { cfg: ScreenCfg }) {
  const h = useRef<ScreenHandle | null>(null);
  useEffect(() => { h.current = applyScreen(document, cfg); return () => { h.current?.off(); h.current = null; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { h.current?.update(cfg); }, [cfg]);
  return null;
}
