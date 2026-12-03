'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Row } from '@/lib/city';
import { at } from '@/lib/routes';
import { REACTS, sampleReacts, topReacts, type ReactKind } from '@/lib/reactions';
import { Toggle } from '@ui-sdk/react/toggle';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';

/* Reactions for one city's page. Live: your own come from the server (GET /api/react), a press asks for a sign-in
   when needed (as a vote does), shows at once and is sent; the counts are the snapshot's plus your presses since it was
   made. The sample day: seeded counts and your presses kept in this browser. While the counts are hidden every count is
   null and only your own presses show. */
export type Reacts = {
  mine: (no: number) => ReactKind[];
  count: (o: Row, k: ReactKind) => number | null;
  top: (o: Row) => readonly (readonly [ReactKind, number])[];
  /* base: the snapshot's count for it at the press */
  press: (no: number, k: ReactKind, base: number) => void;
  hidden: boolean;
  /* the sample day (no backend): counts and products are seeded */
  sample: boolean;
};
type Mine = Record<number, ReactKind[]>;
const KEY = 'hackday-reacts-';
const read = (k: string): Mine => { try { return JSON.parse(localStorage.getItem(k) || '{}') as Mine; } catch { return {}; } };
const write = (k: string, m: Mine) => { try { localStorage.setItem(k, JSON.stringify(m)); } catch { /* private mode: kept for this visit only */ } };

export function useReacts({ city, live, hidden, ensure }: { city: string; live: boolean; hidden: boolean; snapAt?: number | null; ensure: () => Promise<boolean> }): Reacts {
  const [mine, setMine] = useState<Mine>({});
  /* presses not yet seen in a snapshot: +1 or -1 per entry and kind, with the count shown when it was pressed. A
     snapshot's time says when it was sent, not when its counts were read (a kept one can be a minute older), so a press
     counts until the snapshot's own count has caught up with it, never by time */
  const [since, setSince] = useState<Record<string, [number, number]>>({});
  useEffect(() => {
    let on = true;
    /* both after the first paint: this browser's own presses on the sample day, the server's on a live one */
    const load: Promise<Mine> = live ? fetch(at('/api/react?city=' + encodeURIComponent(city))).then((r) => r.json()).then((j: { mine?: Mine }) => j.mine || {}) : Promise.resolve().then(() => read(KEY + city));
    load.then((m) => { if (on) setMine(m); }).catch(() => {});
    return () => { on = false; };
  }, [city, live]);

  const has = useCallback((no: number, k: ReactKind) => (mine[no] || []).includes(k), [mine]);
  const press = useCallback((no: number, k: ReactKind, base: number) => {
    const on = !has(no, k);
    const flip = (m: Mine, to: boolean): Mine => { const now = (m[no] || []).filter((x) => x !== k); return { ...m, [no]: to ? [...now, k] : now }; };
    const apply = (to: boolean) => {
      setMine((m) => { const n = flip(m, to); if (!live) write(KEY + city, n); return n; });
      setSince((s) => { const key = no + ':' + k, was = s[key]; if (was && was[0] === (to ? -1 : 1)) { const n = { ...s }; delete n[key]; return n; } return { ...s, [key]: [to ? 1 : -1, base] }; });
    };
    if (!live) { apply(on); return; }
    (on ? ensure() : Promise.resolve(true)).then((ok) => {
      if (!ok) return;
      apply(on);
      fetch(at('/api/react'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ city, entry: no, kind: k, on }) })
        .then((r) => { if (!r.ok) apply(!on); }).catch(() => apply(!on));
    });
  }, [has, live, city, ensure]);

  const count = useCallback((o: Row, k: ReactKind): number | null => {
    if (hidden) return null;
    if (!live) return (sampleReacts(o.p.id, o.v)[k] ?? 0) + (has(o.p.id, k) ? 1 : 0);
    const key = o.p.id + ':' + k, base = o.p.reacts?.[k] ?? 0, s = since[key];
    if (!s) return base;
    /* pressed: at least one more than when pressed; taken back: at most one fewer */
    const want = s[1] + s[0];
    return Math.max(0, s[0] > 0 ? Math.max(base, want) : Math.min(base, want));
  }, [hidden, live, has, since]);
  const top = useCallback((o: Row) => (hidden ? [] : topReacts(Object.fromEntries(REACTS.map(([k]) => [k, count(o, k) ?? 0])))), [hidden, count]);
  return { mine: (no) => mine[no] || [], count, top, press, hidden, sample: !live };
}

/* the picker: six toggles, each with its count (or none while hidden); a pressed one is yours */
export function ReactPicker({ o, r, label, done, own }: { o: Row; r: Reacts; label: string; done?: () => void; own?: boolean }) {
  const mine = r.mine(o.p.id);
  return (
    <div className="oa-reacts" role="group" aria-label={'React to ' + label}>
      {REACTS.map(([k, g, w]) => {
        const n = r.count(o, k), on = mine.includes(k);
        return (
          <Toggle key={k} className="oa-react" pressed={on} disabled={own} onPressedChange={() => { r.press(o.p.id, k, o.p.reacts?.[k] ?? 0); done?.(); }}
            aria-label={w + (n == null ? '' : ', ' + n)}>
            <span className="oa-react-g" aria-hidden="true">{g}</span>
            {!n ? null : <span className="oa-react-n" aria-hidden="true">{n}</span>}
          </Toggle>
        );
      })}
    </div>
  );
}

/* a ranking row's reactions (and the project sheet's): every kind given so far (yours too, while counts are hidden),
   each a toggle pressed in place, in the picker's order so a press never moves one; the add key at the end opens all
   six in a popover (also on a phone: six keys fit, and the library's bottom sheet slides on its own clock, slow and
   deaf to reduced motion), and a pick closes it. A kind nobody has given any
   more goes: taking back the only reaction of a kind removes its chip, and focus moves to the add key */
/* own: the builder's own project shows its reactions but cannot add to them (the server refuses it too) */
export function RowReacts({ o, r, label, own }: { o: Row; r: Reacts; label: string; own?: boolean }) {
  const [open, setOpen] = useState(false), line = useRef<HTMLSpanElement>(null), refocus = useRef(false);
  const mine = r.mine(o.p.id);
  const shown = REACTS.map(([k, g, w]) => ({ k, g, w, n: r.count(o, k), on: mine.includes(k) })).filter((x) => x.on || (x.n ?? 0) > 0);
  /* the chip just taken back has gone: focus goes to the add key, not to the page */
  useEffect(() => {
    if (!refocus.current) return; refocus.current = false;
    const el = line.current; if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>('.oa-rr-add')?.focus();
  }, [shown.length]);
  return (
    <span className="oa-rr-line" ref={line} role="group" aria-label={'Reactions to ' + label}>
      {shown.map(({ k, g, w, n, on }) => (
        <Toggle key={k} className="oa-rr" pressed={on} disabled={own} title={own ? 'You cannot react to your own project' : undefined} onPressedChange={() => { if (on && (n ?? 1) <= 1) refocus.current = true; r.press(o.p.id, k, o.p.reacts?.[k] ?? 0); }} aria-label={w + (n == null ? '' : ', ' + n)}>
          <span className="oa-rr-g" aria-hidden="true">{g}</span>{n == null ? null : <span className="oa-rr-n" aria-hidden="true">{n}</span>}
        </Toggle>
      ))}
      {own ? null : shown.length < REACTS.length ? <Popover open={open} onOpenChange={setOpen} presentation="popover">
        <PopoverTrigger className="oa-rr oa-rr-add" aria-label={'Add a reaction to ' + label}><span aria-hidden="true">+</span></PopoverTrigger>
        <PopoverContent className="oa-rr-pop" aria-label={'React to ' + label} side="bottom" align="start" sideOffset={8} collisionPadding={16}>
          <p className="oa-rr-h" aria-hidden="true">React to {label}</p>
          <ReactPicker o={o} r={r} label={label} done={() => setOpen(false)} />
        </PopoverContent>
      </Popover> : null}
    </span>
  );
}
