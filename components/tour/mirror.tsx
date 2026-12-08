'use client';
/* The tour slide on the host's remote, the same as on the wall, and driven from there. The live demo runs only on the
   wall (one session, one set of requests): the wall sends what its slide shows over the stage's channel whenever it
   changes (ten times a second at most, and again every few seconds for a copy that missed one), and the remote's copy
   draws it. The host's pointer on the copy (down, move, up, at its place on the slide) goes back over the same channel,
   signed (lib/stage/press-client.ts), and the wall plays it on its own slide at the same place: a key presses, a
   picture drags into the bucket, an order moves on the board, as if the host stood at the projector.
   What comes over the channel is cleaned before it is drawn: the channel is public, so nothing in it may run here. */
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { useWall } from '@/components/stage/use';
import { signer, verify } from '@/lib/stage/press-client';

const GAP = 100, BEAT = 4000, MOVE_GAP = 33;
const FRAME_STYLE: CSSProperties = { position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 1, touchAction: 'none' };
type Pt = { k: 'down' | 'move' | 'up'; fx: number; fy: number; scene: string };

/* the wall's side: send the slide as it is now whenever it changes, and play the host's pointer from the remote */
export function useSendTour(ref: RefObject<HTMLDivElement | null>, scene: string, city: string) {
  const { cast, onCast, mirror } = useWall();
  useEffect(() => {
    const el = ref.current;
    if (mirror || !cast || !el) return;
    let last = '', timer = 0, sent = 0;
    const send = (force: boolean) => {
      timer = 0;
      const html = el.innerHTML;
      if (!force && html === last) return;
      last = html; sent = Date.now();
      cast('tour-frame', { scene, cls: el.className, html });
    };
    const soon = () => { if (!timer) timer = window.setTimeout(() => send(false), Math.max(0, GAP - (Date.now() - sent))); };
    const watch = new MutationObserver(soon);
    watch.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
    send(true);
    const offWant = onCast?.('tour-want', () => send(true));
    const beat = window.setInterval(() => send(true), BEAT);

    /* the remote's pointer, checked, in the order it was sent; the element it went down on keeps the move and the up,
       as a captured pointer does */
    let chain = Promise.resolve(), held: Element | null = null, at = { x: 0, y: 0 };
    const play = (p: Pt) => {
      if (p.scene !== scene || !(p.fx >= 0 && p.fx <= 1 && p.fy >= 0 && p.fy <= 1)) return;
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
      chain = chain.then(async () => {
        const m = await verify(city, payload);
        if (m && (m.k === 'down' || m.k === 'move' || m.k === 'up')) play(m as unknown as Pt);
      });
    });
    return () => { watch.disconnect(); window.clearTimeout(timer); window.clearInterval(beat); offWant?.(); offPt?.(); };
  }, [ref, scene, city, cast, onCast, mirror]);
}

const clean = (html: string) => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input', 'textarea', 'select', 'iframe', 'video', 'audio'], FORBID_ATTR: ['href', 'action', 'formaction'] });

/* the remote's side: the wall's slide once it has sent it, with the host's pointer going back to the wall; until the
   first frame, what the wall shows, in words */
export function MirrorTour({ scene, title, city }: { scene: string; title: string; city: string }) {
  const { onCast, cast } = useWall();
  const [frame, setFrame] = useState<{ scene: string; cls: string; html: string } | null>(null);
  const box = useRef<HTMLDivElement>(null), down = useRef(false), lastMove = useRef(0);
  useEffect(() => {
    if (!onCast) return;
    return onCast('tour-frame', (p) => {
      if (typeof p.scene !== 'string' || typeof p.html !== 'string' || p.html.length > 400_000) return;
      setFrame({ scene: p.scene, cls: String(p.cls ?? '').replace(/[^\w\s-]/g, ''), html: clean(p.html) });
    });
  }, [onCast]);
  /* a copy opened late, or moved to this slide, asks the wall for it now; the pass for the pointer is fetched early */
  useEffect(() => {
    cast?.('tour-want', {});
    void signer(city);
    const t = window.setTimeout(() => cast?.('tour-want', {}), 800);
    return () => window.clearTimeout(t);
  }, [scene, city, cast]);

  if (!frame || frame.scene !== scene) return <MirrorNote title={title} />;
  const point = (k: Pt['k'], e: React.PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !cast) return;
    if (k === 'move') {
      if (!down.current) return;
      const now = performance.now();
      if (now - lastMove.current < MOVE_GAP) return;
      lastMove.current = now;
    }
    e.preventDefault();
    const m: Pt = { k, fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height, scene };
    void signer(city).then((f) => f?.(m)).then((s) => { if (s) cast('tour-pointer', s); });
  };
  return (
    <div ref={box} className={frame.cls + ' tour-mirror'} style={FRAME_STYLE}
      onPointerDown={(e) => { down.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a pointer the browser no longer has */ } point('down', e); }}
      onPointerMove={(e) => point('move', e)}
      onPointerUp={(e) => { if (!down.current) return; down.current = false; point('up', e); }}
      onPointerCancel={(e) => { if (!down.current) return; down.current = false; point('up', e); }}
      onClickCapture={(e) => e.preventDefault()}
      dangerouslySetInnerHTML={{ __html: frame.html }} />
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
