'use client';
/* The desk's small parts: a press that says how it went, the question before a step that cannot be undone, copying a
   link, and the status line under a control. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@ui-sdk/react/alert-dialog';
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/react/select';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@ui-sdk/react/menu';
import { Toast, ToastAction, ToastDescription, ToastRegion, ToastTitle, toast } from '@ui-sdk/react/toast';
import type { DeskAct, DeskResult } from '@/lib/event/desk';

/* One polite live region for the whole desk, so a list of rows does not carry a live region each. Every press's
   line is spoken through it; the visible line stays under its own control. */
let speak: (t: string) => void = () => {};
export function Announcer() {
  const [t, setT] = useState('');
  useEffect(() => { speak = (x) => { setT(''); requestAnimationFrame(() => setT(x)); }; return () => { speak = () => {}; }; }, []);
  return <p className="sr-only" role="status" aria-live="polite">{t}</p>;
}

/* one control's press: busy while it runs, then a line saying what happened (or why not) */
export function usePress(act: DeskAct) {
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ key: string; text: string; error: boolean } | null>(null);
  const run = useCallback(async (key: string, action: string, p: Record<string, unknown>, done?: (r: DeskResult) => string | void): Promise<DeskResult> => {
    /* the pressed key is disabled while it works, which drops focus to the page; it gets focus back after */
    const from = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    setBusy(key); setSaid(null);
    let r: DeskResult;
    try { r = await act(action, p); } catch { r = { ok: false, error: 'The desk could not be reached. Check the connection and try again.' }; }
    setBusy(null);
    if (from) requestAnimationFrame(() => { if (from.isConnected && (document.activeElement === document.body || document.activeElement == null)) from.focus({ preventScroll: true }); });
    if (!r.ok) { const t = r.error || 'That did not work. Try again.'; setSaid({ key, text: t, error: true }); speak(t); }
    else { const t = done?.(r); if (t) { setSaid({ key, text: t, error: false }); speak(t); } }
    return r;
  }, [act]);
  const say = useCallback((key: string, text: string, error = false) => { setSaid({ key, text, error }); speak(text); }, []);
  return { busy, said, run, say };
}

/* the line under a control; spoken once through the Announcer, so it carries no live region of its own */
export function Status({ said, k }: { said: { key: string; text: string; error: boolean } | null; k: string }) {
  const s = said && said.key === k ? said : null;
  return <p className={'dk-status' + (s?.error ? ' is-error' : '')}>{s ? s.text : ''}</p>;
}

/* The question before a step that cannot be undone: UI SDK's AlertDialog. It traps focus, makes the page inert, starts
   on Cancel, and fades in and out; the last question stays drawn while it fades. */
export type Ask = { title: string; text: string; yes: string; danger?: boolean; run: () => void };
export function useAsk() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [shown, setShown] = useState<Ask | null>(null);
  if (ask && ask !== shown) setShown(ask);
  const back = useRef<HTMLElement | null>(null);
  const open = useCallback((a: Ask) => { back.current = document.activeElement as HTMLElement | null; setAsk(a); }, []);
  /* focus goes back to the key that asked; when that key is gone (its row was removed), to the section's heading */
  const close = () => {
    if (!ask) return;
    setAsk(null);
    const from = back.current, sec = from?.closest('.dk-sec')?.querySelector<HTMLElement>('.dk-h2');
    requestAnimationFrame(() => {
      if (from && from.isConnected) return from.focus();
      if (sec && sec.isConnected) { sec.tabIndex = -1; sec.focus(); }
    });
  };
  const a = ask || shown;
  const node = (
    <AlertDialog open={ask != null} onOpenChange={(o) => { if (!o && ask) close(); }}>
      <AlertDialogBackdrop className="dk-ask-bd" />
      <AlertDialogContent className="dk-ask">
        {a ? (
          <>
            <AlertDialogTitle>{a.title}</AlertDialogTitle>
            <AlertDialogDescription>{a.text}</AlertDialogDescription>
            <div className="dk-acts-row">
              <AlertDialogClose className="fm-b">Cancel</AlertDialogClose>
              <AlertDialogClose className={'fm-b' + (a.danger ? ' is-danger' : ' is-go')} onClick={() => { const r = a.run; close(); r(); }}>{a.yes}</AlertDialogClose>
            </div>
          </>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
  return { ask: open, node };
}

/* copy a link; when the clipboard is refused, the link is shown to copy by hand */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function Sec({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="dk-sec" aria-labelledby={id}>
      <h2 className="dk-h2" id={id}>{title}{aside ? <small>{aside}</small> : null}</h2>
      {children}
    </section>
  );
}

export const IconGo = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /></svg>;
export const IconOut = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4h8v8M16 4 5 15" /></svg>;

/* how long ago, in plain words */
export function ago(ms: number | null, now: number): string {
  if (ms == null) return '';
  const m = Math.round((now - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' h ago';
  return Math.round(h / 24) + ' d ago';
}

/* Unsaved work on a form (Format, a place's settings): the form says so while it has edits, and the desk asks before
   another tab or level would throw them away. One form at a time is open, so one name is enough. */
let unsavedName: string | null = null;
export const unsavedNow = () => unsavedName;
/* a form that has just saved lets go at once, before the move it makes next */
export const clearUnsaved = () => { unsavedName = null; };
export function useUnsaved(name: string, changed: boolean) {
  useEffect(() => {
    if (!changed) return;
    unsavedName = name;
    const stay = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', stay);
    return () => { if (unsavedName === name) unsavedName = null; window.removeEventListener('beforeunload', stay); };
  }, [name, changed]);
}

/* ---------- the desk's controls, on UI SDK parts ---------- */

const Chevron = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>;
const Check = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>;

/* a select: the trigger shows the choice, the list opens in place above the page */
export type Opt = { value: string; label: string };
/* Typing on the closed trigger steps through the choices; that choice waits for Enter, leaving the field or the
   list closing, so the desk does not load every place on the way. A pick in the open list goes at once. */
export function Pick({ id, label, labelledBy, value, items, onPick, wide, disabled }: { id?: string; label: string; labelledBy?: string; value: string; items: Opt[]; onPick: (v: string) => void; wide?: boolean; disabled?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const open = useRef(false);
  const commit = (v: string | null) => { setDraft(null); if (v != null && v !== value) onPick(v); };
  return (
    <Select value={draft ?? value} items={items} disabled={disabled}
      onOpenChange={(o) => { open.current = o; if (!o && draft != null) commit(draft); }}
      onValueChange={(v) => { if (typeof v !== 'string') return; if (open.current) commit(v); else setDraft(v); }}>
      <SelectTrigger id={id} aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy} className={'dk-sw-t' + (wide ? ' dk-sel-t' : '')}
        onKeyDown={(e) => { if (e.key === 'Enter' && draft != null) { e.preventDefault(); commit(draft); } }} onBlur={() => { if (draft != null && !open.current) commit(draft); }}>
        <SelectValue />
        <Chevron />
      </SelectTrigger>
      <SelectContent className="dk-menu">
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value} className="dk-opt">
            {o.label}
            <SelectItemIndicator><Check /></SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/* a few choices in a row: the chosen one gets the ink block, which slides to the next choice */
export function Seg({ label, value, items, onPick }: { label: string; value: string; items: (Opt & { off?: boolean })[]; onPick: (v: string) => void }) {
  return (
    <SegmentedControl aria-label={label} value={value} onValueChange={(v) => { if (typeof v === 'string') onPick(v); }} className="dk-segc">
      <SegmentedControlIndicator className="dk-segc-i" />
      {items.map((o) => <SegmentedControlItem key={o.value} value={o.value} disabled={o.off} className="dk-segc-o">{o.label}</SegmentedControlItem>)}
    </SegmentedControl>
  );
}

/* an on/off switch; the change goes to the server, so the switch shows what the server says */
/* it moves at once; when the server says no, it goes back (the next read) and the status line says why */
export function Tog({ on, label, onFlip, disabled }: { on: boolean; label: string; onFlip: (next: boolean) => void; disabled?: boolean }) {
  const [want, setWant] = useState<boolean | null>(null), [was, setWas] = useState(on);
  if (was !== on) { setWas(on); setWant(null); }
  const shown = disabled && want != null ? want : on;
  return (
    <Switch checked={shown} aria-label={label} disabled={disabled} onCheckedChange={(next) => { setWant(!!next); onFlip(!!next); }} className="dk-tog">
      <SwitchThumb className="dk-tog-t" />
    </Switch>
  );
}

/* "More" on a row: the rare and the destructive actions, out of the thumb's way. A destructive item sits last, after
   a rule, in red; it should still go through ask() for anything that cannot be undone. */
export type MoreItem = { label: string; run?: () => void; href?: string; newTab?: boolean; danger?: boolean; off?: boolean };
export function More({ label, items }: { label: string; items: (MoreItem | null | false)[] }) {
  const list = items.filter(Boolean) as MoreItem[];
  if (!list.length) return null;
  const safe = list.filter((i) => !i.danger), bad = list.filter((i) => i.danger);
  const item = (i: MoreItem) => i.href
    ? <MenuItem key={i.label} className="dk-mi" disabled={i.off} render={<a href={i.href} target={i.newTab ? '_blank' : undefined} rel={i.newTab ? 'noreferrer' : undefined} />}>{i.label}{i.newTab ? <IconOut /> : null}</MenuItem>
    : <MenuItem key={i.label} className="dk-mi" disabled={i.off} destructive={i.danger} onSelect={() => i.run?.()}>{i.label}</MenuItem>;
  return (
    <Menu>
      <MenuTrigger className="dk-more-t" aria-label={label}><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="10" r="1.4" /><circle cx="10" cy="10" r="1.4" /><circle cx="15" cy="10" r="1.4" /></svg></MenuTrigger>
      <MenuContent className="dk-menu">
        {safe.map(item)}
        {safe.length && bad.length ? <MenuSeparator className="dk-msep" /> : null}
        {bad.map(item)}
      </MenuContent>
    </Menu>
  );
}

/* Toasts: what a press did, with Undo where it can be taken back. One region for the desk, at the bottom. */
export { toast };
export function Toasts() {
  return (
    <ToastRegion className="dk-toasts" side="bottom" align="center">
      {() => (
        <Toast className="dk-toast">
          <div className="dk-toast-txt"><ToastTitle className="dk-toast-h" /><ToastDescription className="dk-toast-p" /></div>
          <ToastAction className="dk-toast-a" />
        </Toast>
      )}
    </ToastRegion>
  );
}
