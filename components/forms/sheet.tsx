'use client';
import clsx from 'clsx';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Dialog, DialogBackdrop, DialogContent } from '@ui-sdk/react/dialog';
import { LABEL } from '@/components/shared/page-parts';
import type { ArtSubject } from './art-config';
import { SheetArt, useArtLook } from './sheet-art';

/* The sheet: UI SDK's Dialog. Every form (sign-in, submit, share) is one of these. It mounts open and calls
   onDone once it has closed; it animates in and out on data-starting-style and data-ending-style (forms.css has the
   motion), keeps Tab inside, closes on Escape and on a press outside (not while busy), locks the page behind it and
   gives focus back to whatever opened it. Under 720 px it is our own bottom sheet (forms.css), kept above the
   keyboard by the library's --keyboard-inset. */

/* timers cannot read CSS variables: a duration is read from its token when it is needed */
export function token(name: string): number { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); const n = parseFloat(v) || 0; return /ms$/.test(v) ? n : n * 1000; }
function isTouch(): boolean { return window.matchMedia('(pointer: coarse)').matches; }

type SheetValue = { id: string; close: () => void; busy: RefObject<boolean>; focus: (el?: HTMLElement | null) => void; open: RefObject<boolean> };
const SheetContext = createContext<SheetValue | null>(null);
export function useSheet(): SheetValue { const v = useContext(SheetContext); if (!v) throw new Error('useSheet outside a Sheet'); return v; }
/* the sheet's id, for the heading that names it; null outside a sheet (a lab drawing the body on the page) */
export function useSheetId(): string | null { return useContext(SheetContext)?.id ?? null; }

/* the sheets' recurring class strings. The field, the code boxes, the checkbox, the picture drop and the button (fm-i,
   fm-code, fm-chk, fm-pic, fm-b) keep their rules in forms.css: each has too many states to read well inline. */
export const FM_H = 'fm-h text-h2 leading-[1.15] font-regular tracking-tight text-balance wrap-anywhere focus:outline-none phone-window:text-xl';   /* the sheet's heading; also the focus target on touch */
export const FM_P = 'mt-2 text-ink-2 text-pretty wrap-anywhere [&_b]:font-medium [&_b]:text-ink';
export const FM_FORM = 'mt-6 grid gap-y-6';
export const FM_F = 'grid min-w-0 gap-y-2';   /* a field: label, input, error */
export const FM_L = 'type-label flex items-baseline justify-between gap-3 text-ink-2 [&>span]:whitespace-nowrap [&_small]:[font:inherit] [&_small]:text-ink-3 [&_small]:text-right';
export const FM_ACT = 'flex flex-wrap items-center gap-2 phone-window:[&>.fm-b]:flex-auto';
export const FM_DONE = 'mt-6 grid gap-y-4';
export const FM_NOTE = 'text-sm text-ink-2 text-pretty';
/* a quiet text action: underlined, with a 44px hit area */
export const FM_T = 'inline-flex min-h-11 cursor-pointer touch-manipulation items-center font-sans text-sm/[1.2] font-regular text-ink underline-link disabled:cursor-default disabled:text-ink-3 disabled:no-underline';
const SVG_LINE = 'fill-none stroke-current stroke-(length:--line-thick)';

const IconX = ({ className }: { className?: string }) => <svg className={className} viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>;
const IconErr = () => <svg className={clsx('mt-0.5 size-3.5 flex-none', SVG_LINE)} viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" /><path d="M7 3.8v3.8M7 9.9v.2" /></svg>;
export const IconOut = () => <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M5 3h6v6M11 3 3 11" /></svg>;
/* a field's error line: hidden while there is nothing to say */
export function ErrBox({ id, msg, live }: { id: string; msg: string; live?: boolean }) {
  const box = <p className="flex items-start gap-2 text-sm leading-[1.4] text-ink text-pretty" id={id} hidden={!msg}><IconErr /><span>{msg}</span></p>;
  /* live: for a field that usually already has focus when the error comes (a code typed and sent with Enter), so
     focusing it again would say nothing; the wrapper stays in the page and reads the message out when it appears */
  /* empty, the wrapper is taken out of the flow (sr-only), so it adds no gap to the grid it sits in */
  return live ? <div aria-live="assertive" aria-atomic="true" className={msg ? undefined : 'sr-only'}>{box}</div> : box;
}

/* focusRef: what takes focus when the sheet opens; onDone runs once, after the sheet has closed */
export function Sheet({ label, wide, art, cover, ratio, focusRef, onDone, children }: { label: string; wide?: boolean; art?: ArtSubject; cover?: ReactNode; ratio?: number; focusRef?: RefObject<HTMLElement | null>; onDone: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), id = 'fm-' + useId().replace(/[^a-z0-9]/gi, '');
  const [shown, setShown] = useState(true);
  const busy = useRef(false), isOpen = useRef(true), own = useRef(false);
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; }, [onDone]);

  /* close(): our own close (the close key, a form that has finished) always closes, busy or not */
  const close = useCallback(() => { own.current = true; setShown(false); }, []);
  /* modals take focus: the given field on a pointer device; the heading on touch, so the keyboard does not jump up */
  const focus = useCallback((el?: HTMLElement | null) => {
    const dlg = ref.current; if (!dlg) return;
    const h = dlg.querySelector<HTMLElement>('.fm-h');
    if (el && !isTouch()) el.focus({ preventScroll: true }); else if (h) h.focus({ preventScroll: true }); else dlg.focus();
  }, []);
  const first = useCallback(() => (!isTouch() && focusRef?.current && !(focusRef.current as HTMLButtonElement).disabled && focusRef.current) || ref.current?.querySelector<HTMLElement>('.fm-h') || ref.current, [focusRef]);

  /* Escape, a press outside and a swipe down: refused while a form is sending */
  const onOpenChange = (o: boolean, d: { cancel: () => void }) => {
    if (!o && busy.current && !own.current) { d.cancel(); return; }
    setShown(o);
  };
  const onDoneOpen = (o: boolean) => { isOpen.current = o; if (!o) doneRef.current(); };
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => { if ((e.target as Element).closest('[data-close]')) close(); };

  const value = useMemo(() => ({ id, close, busy, focus, open: isOpen }), [id, close, focus]);
  const look = useArtLook(), mode = cover ? 'pass' : art ? look.mode : 'none';
  return (
    <Dialog open={shown} onOpenChange={onOpenChange} onOpenChangeComplete={onDoneOpen}>
      <DialogBackdrop className="fm-bd" />
      <DialogContent ref={ref} data-sk-skip="" className={shellClass(mode, wide, !!cover)} style={shellStyle(mode, look, !!cover, ratio)} aria-labelledby={id + '-h'} initialFocus={first} onClick={onClick}>
        <SheetShell label={label} art={mode === 'none' ? undefined : art} cover={mode === 'none' ? undefined : cover} value={value}>{children}</SheetShell>
      </DialogContent>
    </Dialog>
  );
}

const CloseKey = () => <button className="fm-x -mr-3 grid size-11 cursor-pointer touch-manipulation place-items-center text-ink transition-[background-color] duration-hover ease-(--ease-out) [-webkit-tap-highlight-color:transparent] hover:bg-tint-1" type="button" data-close aria-label="Close"><IconX className={clsx('size-4', SVG_LINE)} /></button>;
/* the sheet's frame, shared by the dialog and the lab's still frames. data-sk-skip: the screen's lines and colour
   fringe stay off the sheet's big type (its titles), as on every small text */
function shellClass(mode: string, wide?: boolean, cover?: boolean) { return 'fm' + (wide ? ' is-wide' : '') + (mode !== 'none' ? ' has-art is-' + mode + (cover ? ' has-cover' : '') : ''); }
/* a cover sets its own band (16:9 of the sheet, in forms.css) */
function shellStyle(mode: string, look: { band: number; side: number }, cover?: boolean, ratio?: number) { return mode === 'none' ? undefined : ({ ...(cover ? (ratio ? { '--fm-ratio': String(ratio) } : {}) : { '--fm-band': look.band + 'px' }), '--fm-side': look.side + 'px' } as unknown as React.CSSProperties); }
function SheetShell({ label, art, cover, value, still, children }: { label: string; art?: ArtSubject; cover?: ReactNode; value: SheetValue; still?: boolean; children: ReactNode }) {
  /* with a picture the small label gives way to it (the heading still names the sheet); the close key sits over it */
  const body = (
    <div className="fm-in px-8 pt-6 phone-window:px-4 phone-window:pt-3">
        <div className="fm-top sticky top-0 z-1 -mt-2 mb-3 flex min-h-11 items-center justify-between bg-ground"><p className={LABEL}>{label}</p>
          {art || cover || still ? null : <CloseKey />}</div>
        <div data-body><SheetContext.Provider value={value}>{children}</SheetContext.Provider></div>
    </div>
  );
  /* a cover (the project's own picture) takes the stub's place, at its own 16:9 height, with the same cut under it */
  if (cover) return <div className="fm-card">{still ? null : <div className="fm-xr"><CloseKey /></div>}<div className="fm-art fm-cover">{cover}</div>{body}</div>;
  if (!art) return body;
  /* with a picture the sheet's face is a card inside the dialog: the card carries the ground, the hairline and (pass)
     the notches cut through it, and it scrolls with the content, so the cuts stay on the perforation */
  return <div className="fm-card">{still ? null : <div className="fm-xr"><CloseKey /></div>}<SheetArt subject={art} kind={label} />{body}</div>;
}
/* a sheet drawn open on the page, for the labs: the same frame and picture, no dialog, nothing to close */
export function StillSheet({ label, wide, art, cover, ratio, children }: { label: string; wide?: boolean; art?: ArtSubject; cover?: ReactNode; ratio?: number; children: ReactNode }) {
  const look = useArtLook(), mode = cover ? 'pass' : art ? look.mode : 'none', id = 'fm-' + useId().replace(/[^a-z0-9]/gi, '');
  const busy = useRef(false), open = useRef(true);
  const value = useMemo<SheetValue>(() => ({ id, close: () => {}, busy, focus: () => {}, open }), [id]);
  return <div data-sk-skip="" className={shellClass(mode, wide, !!cover) + ' is-still'} style={shellStyle(mode, look, !!cover, ratio)} data-state="open" role="group" aria-labelledby={id + '-h'}><SheetShell label={label} art={mode === 'none' ? undefined : art} cover={mode === 'none' ? undefined : cover} value={value} still>{children}</SheetShell></div>;
}
