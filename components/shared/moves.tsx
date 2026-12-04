'use client';
/* moves.tsx: lists whose rows change places, and parts that leave. Everything else moves in CSS.
   The timing is never written here: it comes from the same tokens the CSS reads (saved/motion.config.json, or the
   stage's own config on its wall), so a tuned value reaches both. Reduced motion: MotionConfig "user" turns every
   move and exit into an instant change, and times() gives every duration as 0, as globals.css does for the CSS. */
import { LazyMotion, MotionConfig, animate, useIsPresent, type AnimationPlaybackControls, type Transition } from 'motion/react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

const features = () => import('./moves-features').then((r) => r.default);

export function Moves({ children }: { children: ReactNode }) {
  return <LazyMotion features={features} strict><MotionConfig reducedMotion="user">{children}</MotionConfig></LazyMotion>;
}

type Bez = [number, number, number, number];
const BEZ: Record<string, Bez> = { out: [0.23, 1, 0.32, 1], move: [0.77, 0, 0.175, 1] };

function read(name: string, el?: Element | null): string {
  if (typeof window === 'undefined') return '';
  return getComputedStyle(el ?? document.documentElement).getPropertyValue(name).trim();
}
/* a duration token in seconds (motion's unit); the fallback when the token is missing */
export function secs(name: string, fallbackMs: number, el?: Element | null): number {
  const v = read(name, el), n = parseFloat(v);
  if (!isFinite(n)) return fallbackMs / 1000;
  return /ms$/.test(v) ? n / 1000 : /s$/.test(v) ? n : n / 1000;
}
/* an easing token ("cubic-bezier(a, b, c, d)") as motion's four numbers */
export function bez(name: string, fallback: keyof typeof BEZ, el?: Element | null): Bez {
  const m = /cubic-bezier\(([^)]+)\)/.exec(read(name, el));
  const n = m ? m[1].split(',').map(Number) : [];
  return n.length === 4 && n.every(isFinite) ? (n as Bez) : BEZ[fallback];
}

/* the three timings a list needs: a row moving on screen (ease-in-out), a row coming in (ease-out), a row leaving
   (on the exit curve, about 30% quicker than it came) */
export type Times = { move: Transition; enter: Transition; exit: Transition };
const still = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export function times(el?: Element | null, o: { move?: string; enter?: string } = {}): Times {
  /* reduced motion: nothing moves or fades, as in the CSS */
  const r = still() ? 0 : 1;
  const move = r * secs(o.move ?? '--dur-slide', 240, el), enter = r * secs(o.enter ?? '--dur-panel', 220, el);
  return {
    move: { duration: move, ease: bez('--ease-move', 'move', el) },
    enter: { duration: enter, ease: bez('--ease-out', 'out', el) },
    exit: { duration: enter * 0.7, ease: bez('--ease-exit', 'out', el) },
  };
}

/* the root's timings for a component, read once a second at most (a live page re-renders every second; tokens only
   change when someone tunes them) */
let kept: { at: number; t: Times } | null = null;
export function rootTimes(): Times {
  if (typeof window === 'undefined') return times();
  const now = Date.now();
  if (!kept || now - kept.at > 1000) kept = { at: now, t: times() };
  return kept.t;
}

/* the stage wall's timings: its tokens sit on the wall (.sw), set from saved/stage.config.json; rows move and come in
   at the wall's enter time, a broadcast pace */
let keptWall: { at: number; t: Times } | null = null;
export function wallTimes(): Times {
  if (typeof window === 'undefined') return times(null, { move: '--st-enter', enter: '--st-enter' });
  const now = Date.now();
  if (!keptWall || now - keptWall.at > 1000) keptWall = { at: now, t: times(document.querySelector('.sw'), { move: '--st-enter', enter: '--st-enter' }) };
  return keptWall.t;
}

/* a list row that changes places slides there on the move curve; one that comes in fades up, one that drops out fades
   away. Spread on an m.li inside <AnimatePresence initial={false} mode="popLayout"> (its list needs position: relative).
   order: the list's order (its ids joined); rows are measured only when it changes, so a page that re-renders every
   second measures nothing, and a shift above the list (a card, a fold) never sets the rows gliding.
   enter: false where the list keeps its own CSS entrance (two entrances fight: the CSS one wins and hides motion's) */
export function moving(t: Times, order: string, enter = true) {
  return {
    layout: 'position' as const, layoutDependency: order, transition: t.move, exit: { opacity: 0, transition: t.exit },
    ...(enter ? { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0, transition: t.enter } } : {}),
  };
}

/* Grow: a box whose content is swapped for other content (a form for its result, a list losing a row) eases to its new
   height on the move curve instead of jumping; the sheet around it follows. Only when `step` changes: growth while
   someone types (a field's message, a textarea) stays instant. It can be caught mid-way: the next change starts from
   the height shown. */
export function Grow({ step, children, className }: { step: string; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), shown = useRef<number | null>(null), was = useRef(step), run = useRef<AnimationPlaybackControls | null>(null);
  useLayoutEffect(() => {
    const el = box.current, inn = inner.current; if (!el || !inn) return;
    if (was.current === step) return;
    was.current = step;
    /* the height people see now: mid-glide, the glide's; otherwise the content's last height */
    const from = run.current ? el.offsetHeight : shown.current, to = inn.offsetHeight;
    const t = rootTimes().move;
    if (from == null || Math.abs(from - to) <= 1 || !t.duration) return;
    run.current?.stop();
    el.style.overflow = 'clip'; el.style.overflowClipMargin = '6px';
    const a = animate(el, { height: [from + 'px', to + 'px'] }, t);
    run.current = a;
    a.then(() => { if (run.current !== a) return; run.current = null; el.style.height = ''; el.style.overflow = ''; el.style.overflowClipMargin = ''; });
  });
  /* the content's height between swaps, so a swap starts from what is on screen */
  useLayoutEffect(() => {
    const inn = inner.current; if (!inn) return;
    const ro = new ResizeObserver(() => { shown.current = inn.offsetHeight; });
    ro.observe(inn); shown.current = inn.offsetHeight;
    return () => ro.disconnect();
  }, []);
  return <div ref={box} className={className}><div ref={inner}>{children}</div></div>;
}

/* words that are leaving (inside an exit) are hidden from a screen reader, so a heading caught mid-fade reads once */
export function Said({ children }: { children: ReactNode }) {
  const here = useIsPresent();
  return <span aria-hidden={here ? undefined : true}>{children}</span>;
}
