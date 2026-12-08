'use client';
/* The tour slide on the host's remote, the same as on the wall. The live demo runs only on the wall (one session, one
   set of requests); the wall sends what its slide shows over the stage's channel whenever it changes (five times a
   second at most, and again every few seconds for a copy that missed one), and the remote's copy draws it. A key
   pressed on the copy goes to the server like Next does (a host of the city only), and the wall presses its own key.
   What comes over the channel is cleaned before it is drawn: the channel is public, so nothing in it may run here. */
import { type CSSProperties, type RefObject, useEffect, useState } from 'react';
import DOMPurify from 'dompurify';
import { useWall } from '@/components/stage/use';
import { TOUR_KEY } from '@/components/stage/keys';

const GAP = 200, BEAT = 4000;
const FRAME_STYLE: CSSProperties = { position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 1 };

/* the wall's side: send the slide as it is now, whenever it changes */
export function useSendTour(ref: RefObject<HTMLDivElement | null>, scene: string) {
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
    const off = onCast?.('tour-want', () => send(true));
    const beat = window.setInterval(() => send(true), BEAT);
    return () => { watch.disconnect(); window.clearTimeout(timer); window.clearInterval(beat); off?.(); };
  }, [ref, scene, cast, onCast, mirror]);
}

const clean = (html: string) => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input', 'textarea', 'select', 'iframe', 'video', 'audio'], FORBID_ATTR: ['href', 'action', 'formaction'] });

/* the remote's side: the wall's slide once it has sent it; until then, what the wall shows, in words */
export function MirrorTour({ scene, title }: { scene: string; title: string }) {
  const { onCast, cast, press } = useWall();
  const [frame, setFrame] = useState<{ scene: string; cls: string; html: string } | null>(null);
  useEffect(() => {
    if (!onCast) return;
    const off = onCast('tour-frame', (p) => {
      if (typeof p.scene !== 'string' || typeof p.html !== 'string' || p.html.length > 400_000) return;
      setFrame({ scene: p.scene, cls: String(p.cls ?? '').replace(/[^\w\s-]/g, ''), html: clean(p.html) });
    });
    return off;
  }, [onCast]);
  /* a copy opened late, or moved to this slide, asks the wall for it now */
  useEffect(() => { cast?.('tour-want', {}); const t = window.setTimeout(() => cast?.('tour-want', {}), 800); return () => window.clearTimeout(t); }, [scene, cast]);

  if (!frame || frame.scene !== scene) return <MirrorNote title={title} />;
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const key = (e.target as HTMLElement).closest<HTMLButtonElement>('.tour-key');
    if (!key || !press) return;
    e.preventDefault();
    const keys = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(TOUR_KEY)].filter((k) => k.offsetParent !== null);
    const n = keys.indexOf(key) + 1;
    if (n >= 1 && n <= 9 && !key.disabled) press(n);
  };
  return <div className={frame.cls + ' tour-mirror'} style={FRAME_STYLE} onClickCapture={onClick} dangerouslySetInnerHTML={{ __html: frame.html }} />;
}

/* the tour slide's title on the remote while the wall has sent nothing yet */
export function MirrorNote({ title }: { title: string }) {
  return (
    <div className="tour-root dark" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: '0 var(--sx)', zIndex: 1 }}>
      <div className="text-center">
        <p className="font-mono text-[calc(var(--px)*28)] uppercase tracking-[0.08em] text-muted-foreground">Live on the wall</p>
        <p className="mt-6 text-[calc(var(--px)*64)] leading-[1.1] tracking-[-0.02em]">{title}</p>
      </div>
    </div>
  );
}
