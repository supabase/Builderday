'use client';
import { useEffect, useRef } from 'react';
import type { SceneRow, StageAction } from '@/lib/stage/types';
import { toggleTone } from './tone';

/* The keys a laptop drives the wall with, the ones people already know from slides:
   Right, Space, Page Down or N for next (so a clicker works); Left, Page Up or P for back; a number then Enter to jump;
   B to blank; Q for the QR; ? for the list; F for full screen and L for light or dark (anyone may press F or L, even on
   a wall that is not driven: both belong to the screen, not the day).
   A press that asks first (Start building, Close voting) waits for Enter, and Esc cancels it. Keys are never animated:
   each one is a cut or a step. In a framed wall (the lab) the keys are taken only while nothing else has focus. */

/* a tour slide's main keys, numbered 1 to 9 on the wall (tour.css): not a row's own small keys, not the invite; on the
   first wall only (the bench draws two) */
const TOUR_KEY = '.tour-key:not([data-size="xs"]):not([data-variant="outline"])';
export function tourKey(n: number): HTMLButtonElement | null {
  const wall = document.querySelector('.sw .tour-keys');
  /* only keys on screen, as the wall's numbers count them (a hidden key gets no number) */
  return wall ? ([...wall.querySelectorAll<HTMLButtonElement>(TOUR_KEY)].filter((k) => k.offsetParent !== null)[n - 1] ?? null) : null;
}
/* the slide's key for a digit, pressed now; true when there is one (the bench, which has no jumps) */
export function pressTourKey(e: KeyboardEvent): boolean {
  if (!/^[1-9]$/.test(e.key)) return false;
  const k = tourKey(Number(e.key));
  if (!k) return false;
  e.preventDefault();
  if (!k.disabled && !e.repeat) k.click();
  return true;
}

export function useStageKeys(o: {
  on: boolean; framed: boolean; deck: SceneRow[];
  onAction: (a: StageAction) => void; onList: () => void;
  ask: unknown; onConfirm: () => void; onCancel: () => void;
  /* the number typed so far ('' when none), for the wall to show */
  onNum?: (n: string) => void;
}) {
  const ref = useRef(o), num = useRef(''), drop = useRef(0), press = useRef(0);
  useEffect(() => { ref.current = o; });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const c = ref.current;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      /* a field, a select or a button of the lab keeps its own keys */
      if (t && t.closest('input, textarea, select, [contenteditable], .lab, .rm')) return;
      if ((e.key === 'f' || e.key === 'F') && !c.framed) {
        e.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => {});
        return;
      }
      if ((e.key === 'l' || e.key === 'L') && !e.repeat) { e.preventDefault(); toggleTone(); return; }
      if (!c.on) return;
      if (c.ask) {
        if (e.key === 'Enter') { e.preventDefault(); c.onConfirm(); }
        /* a clicker has no Esc: its Back cancels the question too */
        else if (['Escape', 'ArrowLeft', 'PageUp', 'p', 'P'].includes(e.key)) { e.preventDefault(); c.onCancel(); }
        return;
      }
      const setNum = (v: string) => { num.current = v; window.clearTimeout(drop.current); if (v) drop.current = window.setTimeout(() => setNum(''), 2000); ref.current.onNum?.(v); };
      /* a tour slide's keys: 1 to 9 press the slide's own numbered keys (components/tour/button.tsx), so a host runs
         the live demo from the laptop without aiming a mouse at the projector. Only when no jump number is being
         typed and the slide has a key with that number; otherwise digits build a jump as before. */
      /* on a tour slide a lone digit presses that key, but only once nothing follows it for a moment: a second digit or
         Enter makes it a jump, so typing 12 Enter still jumps and never fires a live request on the way */
      window.clearTimeout(press.current);
      const armed = document.querySelector('.tour-key[data-armed]');
      armed?.removeAttribute('data-armed');
      /* the same digit again while it waits: the host means the key, press it now */
      if (armed && num.current === e.key) { num.current = ''; if (!(armed as HTMLButtonElement).disabled) (armed as HTMLButtonElement).click(); e.preventDefault(); return; }
      if (/^[1-9]$/.test(e.key) && !num.current && tourKey(Number(e.key))) {
        const n = Number(e.key), k = tourKey(n)!;
        /* the key lights at once (armed), so the host sees the press land; it fires once nothing follows for a moment,
           and the wall's jump prompt shows only once a second digit or Enter makes it a jump */
        num.current = e.key;
        k.setAttribute('data-armed', '');
        press.current = window.setTimeout(() => { k.removeAttribute('data-armed'); if (num.current === String(n)) { num.current = ''; if (!k.disabled) k.click(); } }, 600);
        e.preventDefault();
        return;
      }
      if (/^[0-9]$/.test(e.key)) { setNum((num.current + e.key).slice(-2)); return; }
      if (e.key === 'Enter' && num.current) { e.preventDefault(); c.onAction({ t: 'jump', i: Number(num.current) - 1 }); setNum(''); return; }
      if (num.current) setNum('');
      if (e.repeat) return;
      switch (e.key) {
        case 'ArrowRight': case ' ': case 'PageDown': case 'n': case 'N': e.preventDefault(); c.onAction({ t: 'next' }); break;
        case 'ArrowLeft': case 'PageUp': case 'p': case 'P': e.preventDefault(); c.onAction({ t: 'back' }); break;
        case 'b': case 'B': case '.': e.preventDefault(); c.onAction({ t: 'blank' }); break;
        case 'q': case 'Q': e.preventDefault(); c.onAction({ t: 'qr' }); break;
        case '?': e.preventDefault(); c.onList(); break;
        case 'Escape': c.onCancel(); break;
      }
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); window.clearTimeout(drop.current); window.clearTimeout(press.current); };
  }, []);
}
