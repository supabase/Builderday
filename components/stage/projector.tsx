'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';

/* The room's screen when the stage runs from this laptop: a window on the projector that plays a live video of the
   wall beside the remote. The wall stays one page, pressed and dragged right here; the projector shows its picture a
   frame later. Chrome captures this tab (the host picks it once in the share prompt) and keeps only the wall
   (Element Capture, Chrome 132; Region Capture before that, which crops to it). With the window permission the window
   opens full screen on the other screen; without it, it opens here, to be dragged over and clicked for full screen. */

type Screen = { availLeft: number; availTop: number; availWidth: number; availHeight: number; isPrimary?: boolean; label?: string };
type Details = { screens: Screen[]; currentScreen: Screen; addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void };
type W = Window & { getScreenDetails?: () => Promise<Details>; RestrictionTarget?: { fromElement: (e: Element) => Promise<unknown> }; CropTarget?: { fromElement: (e: Element) => Promise<unknown> } };
type Track = MediaStreamTrack & { restrictTo?: (t: unknown) => Promise<void>; cropTo?: (t: unknown) => Promise<void> };
type How = 'element' | 'crop' | 'tab';
type State = { t: 'off' } | { t: 'asking' } | { t: 'shared'; how: How } | { t: 'on'; how: How } | { t: 'error'; why: string };

const NAME = 'bd-projector';

/* the projector: the screen that is not this one (the largest, if there are several) */
const otherScreen = (d: Details | null) => d?.screens.filter((s) => s !== d.currentScreen).sort((a, b) => b.availWidth * b.availHeight - a.availWidth * a.availHeight)[0] ?? null;

/* the window's page: black, the video filling it at 16:9, no pointer; a click asks for full screen */
function dress(win: Window, title: string) {
  const d = win.document;
  d.title = title;
  d.documentElement.style.cssText = 'background:#000;height:100%';
  d.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden;cursor:none;font:500 18px/1.4 system-ui,sans-serif;color:#b3b3ae';
  d.body.replaceChildren();
  const v = d.createElement('video');
  v.autoplay = true; v.muted = true; v.playsInline = true;
  v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000';
  /* until it is full screen: a plain sign over the picture. Chrome's sharing bar and the window's own edges go only in
     full screen (a window shorter than 16:9 shows the wall with black sides), and a click or any key is enough */
  const p = d.createElement('p');
  p.style.cssText = 'position:fixed;inset:0;margin:0;display:grid;place-items:center;background:rgba(0,0,0,.55);color:#f4f4f2;font:500 32px/1.3 system-ui,sans-serif;text-align:center;cursor:pointer';
  p.textContent = 'Waiting for the share…';
  d.body.append(v, p);
  const full = () => { if (!d.fullscreenElement) void d.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch((e: Error) => { p.textContent = 'Chrome refused full screen (' + e.message + '). Click again.'; }); };
  d.addEventListener('click', full);
  d.addEventListener('keydown', full);
  const sign = () => { p.style.display = d.fullscreenElement ? 'none' : 'grid'; };
  /* a screen a little off 16:9 (a menu bar that stays in full screen, a 16:10 panel's last rows) fills to the edges,
     losing a sliver top and bottom or left and right; one far off keeps the whole wall with bars (5% is about 27 px of
     a 1080 wall, inside its own margins) */
  const fit = () => {
    const vr = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9, wr = win.innerWidth / Math.max(1, win.innerHeight);
    v.style.objectFit = Math.abs(wr / vr - 1) <= 0.05 ? 'cover' : 'contain';
  };
  win.addEventListener('resize', fit);
  v.addEventListener('loadedmetadata', fit);
  v.addEventListener('resize', fit);
  fit();
  d.addEventListener('fullscreenchange', sign);
  return { v, p };
}

export function useProjector(target: RefObject<HTMLElement | null>, title: string) {
  const [state, setState] = useState<State>({ t: 'off' });
  const [details, setDetails] = useState<Details | null>(null);
  const [extended, setExtended] = useState(false);
  const [canPlace, setCanPlace] = useState<'granted' | 'prompt' | 'denied' | 'none'>('none');
  const live = useRef<{ track: Track | null; stream: MediaStream | null; win: Window | null; poll: number }>({ track: null, stream: null, win: null, poll: 0 });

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

  const end = (why?: string) => {
    const l = live.current;
    window.clearInterval(l.poll);
    l.track?.stop(); l.track = null; l.stream = null;
    if (l.win && !l.win.closed) l.win.close();
    l.win = null;
    setState(why ? { t: 'error', why } : { t: 'off' });
  };
  useEffect(() => () => end(), []);

  /* the window permission, asked on its own press: placing the window has to happen in the same press as the share */
  const find = async () => {
    const w = window as W;
    if (!w.getScreenDetails) return;
    try { setDetails(await w.getScreenDetails()); setCanPlace('granted'); } catch { setCanPlace('denied'); }
  };

  const feat = () => {
    const o = otherScreen(details);
    return { o, f: o ? `popup,fullscreen,left=${o.availLeft},top=${o.availTop},width=${o.availWidth},height=${o.availHeight}` : 'popup,width=1280,height=720' };
  };
  /* the shared picture into the projector's window */
  const attach = (win: Window, how: How, placed: boolean) => {
    const l = live.current;
    if (!l.stream) return;
    const page = dress(win, title);
    l.win = win;
    page.v.srcObject = l.stream;
    void page.v.play().catch(() => {});
    page.p.textContent = placed ? 'Click anywhere for full screen' : 'Drag this window to the projector, then click anywhere for full screen';
    window.clearInterval(l.poll);
    l.poll = window.setInterval(() => { if (win.closed) end(); }, 1000);
    setState({ t: 'on', how });
  };

  /* the second press, when the browser did not let the first one open the window too */
  const open = () => {
    if (state.t !== 'shared') return;
    const { o, f } = feat(), win = window.open('', NAME, f);
    /* blocked: Chrome says so in the address bar; the share stands, so allowing pop-ups and pressing again is enough */
    if (!win) return;
    attach(win, state.how, !!o);
  };

  const show = () => {
    const el = target.current, md = navigator.mediaDevices as MediaDevices & { getDisplayMedia?: (o: object) => Promise<MediaStream> };
    if (!el || !md?.getDisplayMedia) { setState({ t: 'error', why: 'This browser cannot share a tab. Use Chrome on a computer.' }); return; }
    if (live.current.win && !live.current.win.closed) { live.current.win.focus(); return; }
    setState({ t: 'asking' });
    /* both in the same press: the share prompt first (it does not use up the press), then the window. If the browser
       blocks the window anyway, the share stands and the key becomes "Open the projector window". */
    let asked: Promise<MediaStream>;
    try {
      asked = md.getDisplayMedia({
        video: { frameRate: { ideal: 60 }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false,
        preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude', monitorTypeSurfaces: 'exclude',
      });
    } catch { end('Chrome would not share this tab. Try again.'); return; }
    const { o, f } = feat(), win = window.open('', NAME, f);
    if (win) dress(win, title);
    void (async () => {
      let stream: MediaStream;
      try { stream = await asked; } catch { if (win && !win.closed) win.close(); setState({ t: 'off' }); return; }
      const track = stream.getVideoTracks()[0] as Track;
      live.current.track = track; live.current.stream = stream;
      const w = window as W;
      let how: How = 'tab';
      try {
        if (w.RestrictionTarget && track.restrictTo) { await track.restrictTo(await w.RestrictionTarget.fromElement(el)); how = 'element'; }
        else if (w.CropTarget && track.cropTo) { await track.cropTo(await w.CropTarget.fromElement(el)); how = 'crop'; }
      } catch {
        /* the host picked another tab or window: only this tab can be cut down to the wall */
        if (win && !win.closed) win.close();
        end('Pick this tab in the share prompt (the one named for the stage), then try again.');
        return;
      }
      track.addEventListener('ended', () => end());
      if (!win || win.closed) { setState({ t: 'shared', how }); return; }
      attach(win, how, !!o);
    })();
  };

  return { state, show, open, stop: () => end(), find, extended, canPlace, screen: otherScreen(details) };
}

/* the bar over the wall: one key, and a line that says where the picture goes */
export function ProjectorBar({ target, title }: { target: RefObject<HTMLElement | null>; title: string }) {
  const p = useProjector(target, title), s = p.state;
  const line = s.t === 'on' ? (s.how === 'tab' ? 'On the projector (the whole tab: update Chrome to show the wall alone)' : 'On the projector')
    : s.t === 'asking' ? 'Pick this tab in the share prompt'
    : s.t === 'shared' ? 'Shared. Now open the window for the projector (allow pop-ups if Chrome asks)'
    : s.t === 'error' ? s.why
    : p.screen ? 'Projector found: ' + (p.screen.label || p.screen.availWidth + ' × ' + p.screen.availHeight)
    : p.extended ? 'A second screen is connected' : 'No second screen found: the window opens here, drag it over';
  return (
    <div className="sp-proj" data-on={s.t === 'on' ? '' : undefined}>
      {s.t === 'on'
        ? <button type="button" className="rm-k" onClick={p.stop}>Stop the projector</button>
        : s.t === 'shared' ? <button type="button" className="rm-k" data-pri="" onClick={p.open}>Open the projector window</button>
        : <button type="button" className="rm-k" data-pri="" disabled={s.t === 'asking'} onClick={p.show}>Show on projector</button>}
      {s.t !== 'on' && p.extended && p.canPlace === 'prompt' ? <button type="button" className="rm-k" onClick={() => void p.find()}>Find the projector</button> : null}
      <p className="sp-proj-l" role="status">{line}</p>
    </div>
  );
}
