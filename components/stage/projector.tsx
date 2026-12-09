'use client';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/* The room's screen when the stage runs from this laptop: a window on the projector that this same page draws into.
   It holds a second wall on the same driver and the same numbers, so a press changes both in the same frame, and the
   tour slide is copied from the laptop's live one as it changes (components/tour/mirror.tsx ProjectorTour). Nothing
   is shared or recorded, so Chrome shows no sharing bar and asks nothing, and the projector draws at its own size.
   With the window permission it opens full screen on the other screen; without it, it opens here, to be dragged over
   and clicked for full screen. */

type Screen = { availLeft: number; availTop: number; availWidth: number; availHeight: number; left?: number; top?: number; width?: number; height?: number; label?: string };
type Details = { screens: Screen[]; currentScreen: Screen; addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void };
type W = Window & { getScreenDetails?: () => Promise<Details> };

const NAME = 'bd-projector';
const noop = () => () => {};
const COPIED = 'data-from-stage';

/* the projector: the screen that is not this one (the largest, if there are several) */
const otherScreen = (d: Details | null) => d?.screens.filter((s) => s !== d.currentScreen).sort((a, b) => b.availWidth * b.availHeight - a.availWidth * a.availHeight)[0] ?? null;

/* the window's page: this page's styles and fonts, black, no pointer; the wall goes in `root`; a sign over it until it is
   full screen (a click or any key) */
function dress(win: Window, title: string, placed: boolean) {
  const d = win.document;
  d.title = title;
  for (const a of ['class', 'lang', 'data-paper']) { const v = document.documentElement.getAttribute(a); if (v !== null) d.documentElement.setAttribute(a, v); }
  const copy = () => {
    d.head.querySelectorAll('[' + COPIED + ']').forEach((n) => n.remove());
    for (const n of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
      const c = n.cloneNode(true) as HTMLElement;
      c.setAttribute(COPIED, '');
      /* full addresses: a blank window's own address is not this page's in every browser */
      if (c instanceof HTMLLinkElement || n instanceof HTMLLinkElement) c.setAttribute('href', (n as HTMLLinkElement).href);
      d.head.appendChild(c);
    }
  };
  copy();
  /* styles that arrive later (a page's chunk, the dev server's reloads) */
  let t = 0;
  const watch = new MutationObserver(() => { window.clearTimeout(t); t = window.setTimeout(copy, 120); });
  watch.observe(document.head, { childList: true, subtree: true, characterData: true });
  d.body.className = document.body.className;
  d.body.style.cssText = 'margin:0;background:#000;overflow:hidden;cursor:none';
  d.body.replaceChildren();
  const root = d.createElement('div');
  const sign = d.createElement('p');
  sign.style.cssText = 'position:fixed;inset:0;z-index:20;margin:0;display:grid;place-items:center;background:rgba(0,0,0,.55);color:#f4f4f2;font:500 32px/1.3 system-ui,sans-serif;text-align:center;padding:24px;cursor:pointer';
  sign.textContent = placed ? 'Click anywhere for full screen' : 'Drag this window to the projector, then click anywhere for full screen';
  d.body.append(root, sign);
  /* Safari before 16.4 has only the webkit names */
  const wd = d as Document & { webkitFullscreenElement?: Element | null }, we = d.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const isFull = () => !!(d.fullscreenElement ?? wd.webkitFullscreenElement);
  const full = () => {
    if (isFull()) return;
    if (!d.documentElement.requestFullscreen) { we.webkitRequestFullscreen?.(); return; }
    void d.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch((e: Error) => { sign.textContent = 'The browser refused full screen (' + e.message + '). Click again.'; });
  };
  const shown = () => { sign.style.display = isFull() ? 'none' : 'grid'; };
  d.addEventListener('click', full);
  d.addEventListener('keydown', full);
  d.addEventListener('fullscreenchange', shown);
  d.addEventListener('webkitfullscreenchange', shown);
  shown();
  return { root, stop: () => { watch.disconnect(); window.clearTimeout(t); } };
}

/* the projector's window and its key; `wall` is the second wall to draw there */
export function ProjectorBar({ title, wall }: { title: string; wall: ReactNode }) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [details, setDetails] = useState<Details | null>(null);
  const [extended, setExtended] = useState(false);
  const [canPlace, setCanPlace] = useState<'granted' | 'prompt' | 'denied' | 'none'>('none');
  const [why, setWhy] = useState('');
  /* can this browser see other screens (Chrome and Edge); the server's page assumes so */
  const sees = useSyncExternalStore(noop, () => 'getScreenDetails' in window, () => true);
  const live = useRef<{ win: Window | null; poll: number; stop: () => void }>({ win: null, poll: 0, stop: () => {} });

  /* is a second screen there, and may this page place windows on it (asked only when the host presses) */
  useEffect(() => {
    const w = window as W, s = window.screen as unknown as { isExtended?: boolean; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
    const ext = () => setExtended(!!s.isExtended);
    ext(); s.addEventListener?.('change', ext);
    if (!w.getScreenDetails) return () => s.removeEventListener?.('change', ext);
    let stop = false, d: Details | null = null;
    const changed = () => { if (d) setDetails({ ...d, screens: [...d.screens] }); };
    void navigator.permissions.query({ name: 'window-management' as PermissionName }).then(async (p) => {
      if (stop) return;
      setCanPlace(p.state);
      p.onchange = () => setCanPlace(p.state);
      if (p.state === 'granted') { d = await w.getScreenDetails!(); if (!stop) { setDetails(d); d.addEventListener('screenschange', changed); } }
    }).catch(() => setCanPlace('none'));
    return () => { stop = true; s.removeEventListener?.('change', ext); d?.removeEventListener('screenschange', changed); };
  }, []);

  const end = () => {
    const l = live.current;
    window.clearInterval(l.poll); l.stop();
    if (l.win && !l.win.closed) l.win.close();
    l.win = null; l.stop = () => {};
    setRoot(null);
  };
  /* leaving or reloading this page closes the projector's window: it has nothing to draw without this page */
  useEffect(() => {
    window.addEventListener('pagehide', end);
    return () => { window.removeEventListener('pagehide', end); end(); };
  }, []);

  const find = async () => {
    const w = window as W;
    if (!w.getScreenDetails) return;
    try { setDetails(await w.getScreenDetails()); setCanPlace('granted'); } catch { setCanPlace('denied'); }
  };

  const show = () => {
    setWhy('');
    if (live.current.win && !live.current.win.closed) { live.current.win.focus(); return; }
    const o = otherScreen(details);
    const feat = o ? `popup,fullscreen,left=${o.left ?? o.availLeft},top=${o.top ?? o.availTop},width=${o.width ?? o.availWidth},height=${o.height ?? o.availHeight}` : 'popup,width=1280,height=720';
    const win = window.open('', NAME, feat);
    if (!win) { setWhy('Chrome blocked the window. Allow pop-ups for this site, then press again.'); return; }
    const page = dress(win, title, !!o);
    live.current = { win, poll: window.setInterval(() => { if (win.closed) end(); }, 1000), stop: page.stop };
    setRoot(page.root);
  };

  const on = !!root, o = otherScreen(details);
  const line = why || (on ? 'On the projector' : o ? 'Projector found: ' + (o.label || o.availWidth + ' × ' + o.availHeight)
    : extended ? 'A second screen is connected'
    /* Safari and Firefox cannot see other screens: the window opens here either way */
    : !sees ? 'The window opens here: drag it to the projector, then click it'
    : 'No second screen found: the window opens here, drag it over');
  return (
    <div className="sp-proj" data-on={on ? '' : undefined}>
      {on
        ? <button type="button" className="rm-k" onClick={end}>Close the projector</button>
        : <button type="button" className="rm-k" data-pri="" onClick={show}>Show on projector</button>}
      {!on && extended && canPlace === 'prompt' ? <button type="button" className="rm-k" onClick={() => void find()}>Find the projector</button> : null}
      <p className="sp-proj-l" role="status">{line}</p>
      {root ? createPortal(<main className="sp">{wall}</main>, root) : null}
    </div>
  );
}
