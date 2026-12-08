'use client';
import { useSyncExternalStore } from 'react';

/* The wall's tone: dark (the default) or light, for a room where a dark wall washes out. It belongs to the screen, not
   the day: each wall keeps its own in localStorage and L flips it (like F, anyone at the screen may press it). The
   tour's slides follow it (dark, or the console's light projector theme). */

export type Tone = 'dark' | 'light';
const KEY = 'bd-stage-tone', EV = 'bd-stage-tone';

function read(): Tone {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
}
export function toggleTone(): void {
  try { localStorage.setItem(KEY, read() === 'light' ? 'dark' : 'light'); } catch { /* private mode: no tone kept */ }
  window.dispatchEvent(new Event(EV));
}
function subscribe(cb: () => void) {
  window.addEventListener(EV, cb); window.addEventListener('storage', cb);
  return () => { window.removeEventListener(EV, cb); window.removeEventListener('storage', cb); };
}
export function useTone(): Tone {
  return useSyncExternalStore(subscribe, read, () => 'dark');
}

/* a canvas's ink: the wall's --ink where the canvas sits, so a drawing follows the tone */
export function inkOf(el: Element | null, name = '--ink', fallback = '#f4f4f2'): string {
  if (!el) return fallback;
  return getComputedStyle(el).getPropertyValue(name).trim() || fallback;
}
