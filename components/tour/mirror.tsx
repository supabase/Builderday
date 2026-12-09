'use client';
/* The tour slide on the host's remote, the same as on the wall, and driven from there. The live demo runs only on the
   wall (one session, one set of requests); the wall sends what its slide shows whenever it changes, and the remote's
   copy draws it. The host's pointer on the copy (down, move, up, at its place on the slide) goes back, and the wall
   plays it on its own slide at the same place: a key presses, a picture drags into the bucket, an order moves on the
   board, as if the host stood at the projector.
   Two ways between them:
   - in the same browser (the laptop drives the projector as a second screen, the stage opened from the desk): a
     BroadcastChannel, every frame the wall paints, the pointer as it moves; nothing leaves the machine;
   - anywhere else (a phone): the stage's Realtime channel, ten frames a second, the pointer signed
     (lib/stage/press-client.ts) because that channel is public.
   What comes in is cleaned before it is drawn, and the copy changes only what changed (a picture is never loaded
   again), so it does not flicker. */
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { useWall } from '@/components/stage/use';
import { signer, verify } from '@/lib/stage/press-client';

const GAP = 100, BEAT = 4000, MOVE_GAP = 33, LOCAL_FOR = 3000;
/* a copy asks for the slide every BEAT while it shows; the wall copies and sends only while one asked lately. With no
   copy open (the stage run from the laptop, a phone remote on another scene) the wall serialises nothing: copying the
   whole slide on every frame of its animations and sending it over the channel was what made the tour slides lag. */
const HEARD_FOR = BEAT * 2 + 1000;
const FRAME_STYLE: CSSProperties = { position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 1, touchAction: 'none' };
type Pt = { k: 'down' | 'move' | 'up'; fx: number; fy: number; scene: string };
type Frame = { scene: string; cls: string; html: string };
type Local = { t: 'frame'; f: Frame } | { t: 'pointer'; p: Pt } | { t: 'want'; first?: boolean };
/* the projector's copy, in a window of this same page: the live slide's element by place and scene, and a nudge each
   time it changes, so the copy follows within the same frame (no channel, no cleaning: it is this page's own DOM) */
const LIVE_TOURS = new Map<string, HTMLElement>();
const TOUR_BUS = typeof window === 'undefined' ? null : new EventTarget();
const nudge = (key: string) => TOUR_BUS?.dispatchEvent(new CustomEvent('tour', { detail: key }));

const local = (city: string) => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('bd-stage-' + city));
const isPt = (m: unknown): m is Pt => {
  const p = m as Pt;
  return !!p && (p.k === 'down' || p.k === 'move' || p.k === 'up') && typeof p.scene === 'string' && p.fx >= 0 && p.fx <= 1 && p.fy >= 0 && p.fy <= 1;
};

/* the wall's side: send the slide as it is now whenever it changes, and play the host's pointer from the remote */
export function useSendTour(ref: RefObject<HTMLDivElement | null>, scene: string, city: string) {
  const { cast, onCast, mirror } = useWall();
  useEffect(() => {
    const el = ref.current;
    if (mirror || !el) return;
    const key = city + ':' + scene;
    LIVE_TOURS.set(key, el); nudge(key);
    const bc = local(city);
    let lastFar = '', lastNear = '', timer = 0, raf = 0, sent = 0, farAt = 0, nearAt = 0, proj = 0;
    const farOn = () => Date.now() - farAt < HEARD_FOR, nearOn = () => Date.now() - nearAt < HEARD_FOR;
    const frame = (): Frame => ({ scene, cls: el.className, html: el.innerHTML });
    const far = (force: boolean) => {
      timer = 0;
      if (!cast || !farOn()) return;
      const f = frame();
      if (!force && f.html === lastFar) return;
      lastFar = f.html; sent = Date.now();
      cast('tour-frame', f);
    };
    const near = (force: boolean) => {
      raf = 0;
      if (!bc || !nearOn()) return;
      const f = frame();
      if (!force && f.html === lastNear) return;
      lastNear = f.html;
      bc.postMessage({ t: 'frame', f } satisfies Local);
    };
    /* the projector's copy in this page follows once a frame, however many changes the frame had */
    const changed = () => {
      if (!proj) proj = window.requestAnimationFrame(() => { proj = 0; nudge(key); });
      if (!raf && nearOn()) raf = window.requestAnimationFrame(() => near(false));
      if (!timer && farOn()) timer = window.setTimeout(() => far(false), Math.max(0, GAP - (Date.now() - sent)));
    };
    const watch = new MutationObserver(changed);
    watch.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
    const offWant = onCast?.('tour-want', (m) => { const fresh = !farOn() || !!m.first; farAt = Date.now(); if (fresh) far(true); });

    /* the remote's pointer; the element it went down on keeps the move and the up, as a captured pointer does */
    let chain = Promise.resolve(), held: Element | null = null, at = { x: 0, y: 0 };
    const play = (p: Pt) => {
      if (p.scene !== scene) return;
      const r = el.getBoundingClientRect(), x = r.left + p.fx * r.width, y = r.top + p.fy * r.height;
      const hit = p.k === 'down' ? document.elementFromPoint(x, y) : held;
      if (!hit || !el.contains(hit)) { if (p.k === 'up') held = null; return; }
      const type = p.k === 'down' ? 'pointerdown' : p.k === 'move' ? 'pointermove' : 'pointerup';
      const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 77, pointerType: 'mouse', isPrimary: true, button: 0, buttons: p.k === 'up' ? 0 : 1 };
      /* a played pointer cannot be captured (the browser has no such pointer): capture is what `held` does here */
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = function () {};
      try { hit.dispatchEvent(new PointerEvent(type, init)); } finally { Element.prototype.setPointerCapture = capture; }
      if (p.k === 'down') { held = hit; at = { x, y }; }
      if (p.k === 'up') {
        /* a press without a drag is a click, as in the browser */
        if (Math.abs(x - at.x) + Math.abs(y - at.y) < 6) (hit as HTMLElement).click?.();
        held = null;
      }
    };
    const offPt = onCast?.('tour-pointer', (payload) => {
      chain = chain.then(async () => { const m = await verify(city, payload); if (isPt(m)) play(m); });
    });
    if (bc) bc.onmessage = (e: MessageEvent<Local>) => {
      if (e.data?.t === 'pointer' && isPt(e.data.p)) play(e.data.p);
      else if (e.data?.t === 'want') { const fresh = !nearOn() || !!e.data.first; nearAt = Date.now(); if (fresh) near(true); }
    };
    return () => {
      if (LIVE_TOURS.get(key) === el) LIVE_TOURS.delete(key);
      watch.disconnect(); window.clearTimeout(timer); window.cancelAnimationFrame(raf); window.cancelAnimationFrame(proj);
      offWant?.(); offPt?.(); bc?.close();
    };
  }, [ref, scene, city, cast, onCast, mirror]);
}

const clean = (html: string) => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input', 'textarea', 'select', 'iframe', 'video', 'audio'], FORBID_ATTR: ['href', 'action', 'formaction'] });

/* change `to` into `from` in place, touching only what differs, so pictures and positions stay where they are */
function morph(to: Node, from: Node) {
  const a = to.childNodes, b = from.childNodes;
  for (let i = 0; i < b.length; i++) {
    const x = a[i], y = b[i];
    if (!x) { to.appendChild(y.cloneNode(true)); continue; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { to.replaceChild(y.cloneNode(true), x); continue; }
    if (x.nodeType === Node.TEXT_NODE || x.nodeType === Node.COMMENT_NODE) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
    const xe = x as Element, ye = y as Element;
    for (const n of [...xe.attributes]) if (!ye.hasAttribute(n.name)) xe.removeAttribute(n.name);
    for (const n of [...ye.attributes]) if (xe.getAttribute(n.name) !== n.value) xe.setAttribute(n.name, n.value);
    morph(x, y);
  }
  while (a.length > b.length) to.removeChild(to.lastChild!);
}

/* the remote's side: the wall's slide once it has sent it, with the host's pointer going back to the wall; until the
   first frame, what the wall shows, in words */
export function MirrorTour({ scene, title, city }: { scene: string; title: string; city: string }) {
  const { onCast, cast } = useWall();
  const [shown, setShown] = useState<{ scene: string; cls: string } | null>(null);
  const box = useRef<HTMLDivElement>(null), down = useRef(false), lastMove = useRef(0);
  const nearAt = useRef(0), bc = useRef<BroadcastChannel | null>(null), pending = useRef<Frame | null>(null);

  /* draw a frame: the slide's class at once, the inside changed in place */
  const draw = (f: Frame) => {
    if (typeof f?.scene !== 'string' || typeof f.html !== 'string' || f.html.length > 400_000) return;
    const cls = String(f.cls ?? '').replace(/[^\w\s-]/g, '');
    setShown((s) => (s && s.scene === f.scene && s.cls === cls ? s : { scene: f.scene, cls }));
    pending.current = f;
    const el = box.current;
    if (el) { const t = document.createElement('template'); t.innerHTML = clean(f.html); morph(el, t.content); pending.current = null; }
  };
  /* the frame that came before the box was there */
  useEffect(() => {
    const f = pending.current, el = box.current;
    if (f && el) { const t = document.createElement('template'); t.innerHTML = clean(f.html); morph(el, t.content); pending.current = null; }
  });
  useEffect(() => {
    const ch = local(city);
    bc.current = ch;
    if (ch) ch.onmessage = (e: MessageEvent<Local>) => { if (e.data?.t === 'frame') { nearAt.current = Date.now(); draw(e.data.f); } };
    const off = onCast?.('tour-frame', (p) => { if (Date.now() - nearAt.current > LOCAL_FOR) draw(p as unknown as Frame); });
    return () => { off?.(); ch?.close(); bc.current = null; };
  }, [onCast, city]);
  /* a copy opened late, or moved to this slide, asks the wall for it now; the pass for the pointer is fetched early */
  useEffect(() => {
    const want = (first = false) => { cast?.('tour-want', first ? { first: true } : {}); bc.current?.postMessage({ t: 'want', first } satisfies Local); };
    want(true);
    void signer(city);
    const t = window.setTimeout(() => want(true), 800), beat = window.setInterval(() => want(), BEAT);
    return () => { window.clearTimeout(t); window.clearInterval(beat); };
  }, [scene, city, cast]);

  const point = (k: Pt['k'], e: React.PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const near = Date.now() - nearAt.current < LOCAL_FOR && bc.current;
    if (k === 'move') {
      if (!down.current) return;
      const now = performance.now();
      if (!near && now - lastMove.current < MOVE_GAP) return;
      lastMove.current = now;
    }
    e.preventDefault();
    const m: Pt = { k, fx: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), fy: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), scene };
    if (near) { bc.current!.postMessage({ t: 'pointer', p: m } satisfies Local); return; }
    if (cast) void signer(city).then((f) => f?.(m)).then((s) => { if (s) cast('tour-pointer', s); });
  };
  const on = !!shown && shown.scene === scene;
  return (
    <>
      {on ? null : <MirrorNote title={title} />}
      <div ref={box} className={(shown?.cls ?? 'tour-root dark') + ' tour-mirror'} style={{ ...FRAME_STYLE, visibility: on ? 'visible' : 'hidden' }}
        onPointerDown={(e) => { down.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer has */ } point('down', e); }}
        onPointerMove={(e) => point('move', e)}
        onPointerUp={(e) => { if (!down.current) return; down.current = false; point('up', e); }}
        onPointerCancel={(e) => { if (!down.current) return; down.current = false; point('up', e); }}
        onClickCapture={(e) => e.preventDefault()} />
    </>
  );
}

/* the tour slide's title on the remote while the wall has sent nothing yet */
export function MirrorNote({ title }: { title: string }) {
  return (
    <div className="tour-root dark" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: '0 var(--sx)', zIndex: 1 }}>
      <div className="text-center">
        <p className="font-mono text-xs uppercase tracking-[0.04em] text-muted-foreground">Live on the wall</p>
        <p className="mt-4 text-[calc(var(--px)*72)] leading-[1.05] tracking-[-0.025em]">{title}</p>
      </div>
    </div>
  );
}

/* the projector's window: the laptop's live slide, copied as it changes (only what changed, so pictures stay put and the
   slide's own transitions play here too) */
export function ProjectorTour({ scene, city }: { scene: string; city: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = city + ':' + scene;
    const draw = () => {
      const from = LIVE_TOURS.get(key), to = box.current;
      if (!from || !to) return;
      if (to.className !== from.className) to.className = from.className;
      morph(to, from);
    };
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === key) draw(); };
    TOUR_BUS?.addEventListener('tour', on);
    draw();
    return () => TOUR_BUS?.removeEventListener('tour', on);
  }, [scene, city]);
  return <div ref={box} style={FRAME_STYLE} aria-hidden="true" />;
}
