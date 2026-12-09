'use client';
/* Stage: the city's deck as a list. Add a slide (a speaker, words, a link, or a product; folded away at the top), drag one
   by its grip to its place, move one up or down or to a position (the keys, for the keyboard), hide or show it, delete
   one of your own. The event's own scenes can be hidden, never deleted. */
import { useRef, useState, type FormEvent, type PointerEvent as RPointerEvent } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import type { DeskAct, DeskCity, DeskScene, DeskState } from '@/lib/event/desk';
import { IconOut, More, Pick, Seg, Status, usePress, type Ask } from './parts';
import './lists.css';
import { ImageField } from './image-field';
import { at } from '@/lib/routes';
import { VIDEO_LANGS, isVideoLang, langOf } from '@/lib/stage/video';

const KIND: Record<string, string> = { speaker: 'Speaker', words: 'Words', link: 'Link', product: 'Product', doors: 'Doors', welcome: 'Welcome', question: 'Question', needs: 'What you need',
  tour: 'Tour', supabase: 'Supabase tour', how: 'Timeline', say: 'Say', line: 'Line', deadline: 'Deadline', rules: 'Rules', prizes: 'Prizes', submit: 'Submit', questions: 'Questions', building: 'Live', voting: 'Voting',
  showcase: 'Showcase', top3: 'Top 3', final: 'Final', video: 'Video' };
type Kind = 'speaker' | 'words' | 'link' | 'product';
/* the deck opens with these, in this order, and they stay there: nothing moves them or goes before them */
const PINNED = ['doors', 'video', 'welcome'];
const pinned = (sc: DeskScene) => sc.event && PINNED.includes(sc.kind);
/* a host adds speakers only (owner, 2026-12-08); slides of the other kinds already in a deck stay and can be edited */
const KINDS: Kind[] = ['speaker'];
function sub(sc: DeskScene, city: string): string {
  const d = sc.data as Record<string, string | string[]>;
  if (sc.kind === 'speaker') return String(d.role || (d.name && d.name !== sc.title ? d.name : ''));
  if (sc.kind === 'words') return (Array.isArray(d.lines) ? d.lines : []).join(' · ') || String(d.heading || '');
  if (sc.kind === 'link') return String(d.url || '');
  if (sc.kind === 'product') return String(d.line || d.url || '');
  if (sc.kind === 'video') return 'Captions in ' + (VIDEO_LANGS.find(([l]) => l === (isVideoLang(d.lang) ? d.lang : langOf(city)))?.[1] ?? 'English');
  return '';
}

export function Deck({ s, c, act, ask }: { s: DeskState; c: DeskCity; act: DeskAct; ask: (a: Ask) => void }) {
  const { busy, said, run, say } = usePress(act);
  const [kind, setKind] = useState<Kind>('speaker');
  const [f, setF] = useState<Record<string, string>>({});
  const set = (k: string) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const [moving, setMoving] = useState<string | null>(null);
  /* the desk shows a new order at once (live.tsx), and puts its own back if saving fails */
  const scenes = s.scenes, order = scenes.map((x) => x.id);
  /* an admin changes the order; a host moves speaker slides only (owner, 2026-12-09) */
  const admin = !!(s.can.admin || s.can.super), movable = (x: { kind: string }) => admin || x.kind === 'speaker';
  /* the first place a slide can go: after the fixed ones at the top */
  const first = scenes.findIndex((x) => !pinned(x)) < 0 ? scenes.length : scenes.findIndex((x) => !pinned(x));
  /* dragging a slide by its grip: where it would go (an index in the list, before that slide; the length: at the end) */
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const slotAt = (y: number) => {
    const rows = Array.from(list.current?.children || []) as HTMLElement[];
    const k = rows.findIndex((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2; });
    return Math.max(first, k < 0 ? rows.length : k);
  };
  const grab = (id: string) => (e: RPointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0 || busy) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, to: order.indexOf(id) });
  };
  const drift = (e: RPointerEvent<HTMLSpanElement>) => {
    if (!drag) return;
    const to = slotAt(e.clientY); if (to !== drag.to) setDrag({ ...drag, to });
  };
  const drop = () => {
    if (!drag) return;
    const from = order.indexOf(drag.id), to = drag.to > from ? drag.to - 1 : drag.to;
    setDrag(null);
    if (from < 0 || to === from) return;
    const next = order.filter((x) => x !== drag.id); next.splice(to, 0, drag.id);
    run('s:' + drag.id, 'scene.move', { city: c.id, order: next });
  };
  /* "Move to…": the slide goes to the picked position and the rest close up behind it; focus returns to its More key */
  const moveTo = (id: string, to: number) => {
    const from = order.indexOf(id); setMoving(null);
    if (from < 0 || to === from || to < first) return;
    const next = order.filter((x) => x !== id); next.splice(to, 0, id);
    run('s:' + id, 'scene.move', { city: c.id, order: next }).then(() => requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[data-mv="' + id + ':-1"]')?.closest('.dl-sl')?.querySelector<HTMLElement>('.dk-more-t')?.focus();
    }));
  };
  const move = (id: string, by: -1 | 1) => {
    const i = order.indexOf(id), j = i + by; if (j < first || j >= order.length) return;
    const next = order.slice(); next[i] = order[j]; next[j] = id;
    /* focus stays on the slide that moved: on the same key, or the other one once it reaches an end */
    run('s:' + id, 'scene.move', { city: c.id, order: next }).then(() => requestAnimationFrame(() => {
      const same = document.querySelector<HTMLButtonElement>('[data-mv="' + id + ':' + by + '"]');
      (same && !same.disabled ? same : document.querySelector<HTMLButtonElement>('[data-mv="' + id + ':' + -by + '"]'))?.focus();
    }));
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    const data = kind === 'speaker' ? { name: f.name || '', role: f.role || '', line: f.line || '', picture: f.picture || '' }
      : kind === 'words' ? { heading: f.heading || '', lines: [f.l1, f.l2, f.l3].filter((x): x is string => !!x && !!x.trim()) }
        : kind === 'product' ? { heading: f.heading || '', line: f.line || '', picture: f.picture || '', url: f.url || '' }
          : { url: f.url || '', label: f.label || '' };
    const title = kind === 'speaker' ? f.name : kind === 'words' || kind === 'product' ? f.heading : f.label;
    if (kind === 'link' && !/^https?:\/\//.test(f.url || '')) return say('add', 'Use the full address, starting https://.', true);
    if (kind === 'product' && f.url && !/^https?:\/\//.test(f.url)) return say('add', 'Use the full address for the link, starting https://.', true);
    run('add', 'scene.add', { city: c.id, kind, title, data }, () => { setF({}); return 'Added after Welcome, with the other speakers.'; });
  };
  const stage = at('/city/' + c.id + '/stage');
  return (
    <section className="dk-sec" aria-labelledby="dk-deck">
      <div className="dl-head">
        <h2 className="dk-h2" id="dk-deck">{c.name + '’s deck'}<small>{s.scenes.length + (s.scenes.length === 1 ? ' slide' : ' slides')}</small></h2>
        <div className="dl-head-acts">
          <a className="fm-b is-quiet dl-quiet" href={stage} target="_blank" rel="noreferrer">Open the stage<IconOut /></a>
        </div>
      </div>
      <p className="dk-hint dl-sub">The stage shows these in order. {admin ? 'Hosts can move speaker slides; the rest of the order is yours.' : 'You can move speaker slides; an admin sets the rest of the order.'}</p>

      <Collapsible className="dl-fold">
        <CollapsibleTrigger className="dl-fold-t"><span>Add a speaker</span><small>Their name, title and photo</small><i aria-hidden="true" /></CollapsibleTrigger>
        <CollapsiblePanel className="dl-fold-b" keepMounted>
          <form className="dk-form" onSubmit={add}>
            {KINDS.length > 1 ? <Seg label="Kind of slide" value={kind} items={KINDS.map((k) => ({ value: k, label: KIND[k] }))} onPick={(v) => setKind(v as Kind)} /> : null}
            {kind === 'speaker' ? (
              <>
                <div className="dk-two">
                  <div className="dk-f"><label className="dk-l" htmlFor="dk-sp-n">Name</label><input id="dk-sp-n" className="fm-i" required maxLength={80} autoComplete="off" value={f.name || ''} onChange={set('name')} /></div>
                  <div className="dk-f"><label className="dk-l" htmlFor="dk-sp-r">Title{' '}<small>Optional</small></label><input id="dk-sp-r" className="fm-i" maxLength={120} autoComplete="off" value={f.role || ''} onChange={set('role')} /></div>
                </div>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-sp-l">One line{' '}<small>Optional</small></label><input id="dk-sp-l" className="fm-i" maxLength={120} autoComplete="off" value={f.line || ''} onChange={set('line')} /></div>
                <ImageField city={c.id} kind="picture" id="dk-sp-p" label="Picture" optional value={f.picture || ''} onChange={(v) => setF((o) => ({ ...o, picture: v }))} hint="Upload a photo, or paste its address. Square works best." />
              </>
            ) : kind === 'product' ? (
              <>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-pr-h">Product</label><input id="dk-pr-h" className="fm-i" required maxLength={80} autoComplete="off" placeholder="Edge Functions" value={f.heading || ''} onChange={set('heading')} /></div>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-pr-l">One line{' '}<small>Optional</small></label><input id="dk-pr-l" className="fm-i" maxLength={120} autoComplete="off" value={f.line || ''} onChange={set('line')} /></div>
                <ImageField city={c.id} kind="picture" id="dk-pr-p" label="Picture" optional value={f.picture || ''} onChange={(v) => setF((o) => ({ ...o, picture: v }))} />
                <div className="dk-f"><label className="dk-l" htmlFor="dk-pr-u">Link{' '}<small>Optional</small></label><input id="dk-pr-u" className="fm-i" aria-describedby="dk-pr-u-h" type="url" placeholder="https://" autoComplete="off" spellCheck={false} value={f.url || ''} onChange={set('url')} /></div>
                <p className="dk-hint" id="dk-pr-u-h">The stage shows the link as a QR code the room can scan.</p>
              </>
            ) : kind === 'words' ? (
              <>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-w-h">Heading</label><input id="dk-w-h" className="fm-i" required maxLength={80} autoComplete="off" value={f.heading || ''} onChange={set('heading')} /></div>
                {(['l1', 'l2', 'l3'] as const).map((k, n) => <div key={k} className="dk-f"><label className="dk-l" htmlFor={'dk-w-' + k}>Line {n + 1}{' '}<small>Optional</small></label><input id={'dk-w-' + k} className="fm-i" maxLength={120} autoComplete="off" value={f[k] || ''} onChange={set(k)} /></div>)}
              </>
            ) : (
              <>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-ln-u">Address</label><input id="dk-ln-u" className="fm-i" aria-describedby="dk-ln-u-h" type="url" required placeholder="https://" autoComplete="off" spellCheck={false} value={f.url || ''} onChange={set('url')} /></div>
                <div className="dk-f"><label className="dk-l" htmlFor="dk-ln-l">What it is</label><input id="dk-ln-l" className="fm-i" required maxLength={80} autoComplete="off" value={f.label || ''} onChange={set('label')} /></div>
                <p className="dk-hint" id="dk-ln-u-h">It opens in a new tab on the stage laptop while the stage holds a card with its name.</p>
              </>
            )}
            <div className="dk-acts-row"><button type="submit" className="fm-b" disabled={busy === 'add'} aria-busy={busy === 'add'}>{busy === 'add' ? 'Adding…' : 'Add the speaker'}</button></div>
            <Status said={said} k="add" />
          </form>
        </CollapsiblePanel>
      </Collapsible>

      {scenes.length ? (
        <ol ref={list} className="dk-list dl-list dl-deck" data-dragging={drag ? '' : undefined}>
          {scenes.map((sc, i) => {
            const fixed = pinned(sc), reorder = movable(sc), k = 's:' + sc.id, kind = KIND[sc.kind] || sc.kind, line = sub(sc, c.id);
            return (
              <li key={sc.id} className={'dl-sl' + (sc.hidden ? ' is-off' : '')} data-on={s.onStage === sc.id ? '' : undefined} aria-current={s.onStage === sc.id ? 'step' : undefined}
                data-drag={drag?.id === sc.id ? '' : undefined} data-drop={drag && drag.to === i ? 'before' : drag && drag.to === scenes.length && i === scenes.length - 1 ? 'after' : undefined}>
                {/* the grip: for the mouse, a pen or a finger; the keys on the right do the same for the keyboard */}
                {fixed || !reorder ? <span className="dl-grip is-fixed" aria-hidden="true" /> : (
                  <span className="dl-grip" aria-hidden="true" title="Drag to move" onPointerDown={grab(sc.id)} onPointerMove={drift} onPointerUp={drop} onPointerCancel={() => setDrag(null)}>
                    <svg viewBox="0 0 16 16"><circle cx="6" cy="4" r="1.1" /><circle cx="10" cy="4" r="1.1" /><circle cx="6" cy="8" r="1.1" /><circle cx="10" cy="8" r="1.1" /><circle cx="6" cy="12" r="1.1" /><circle cx="10" cy="12" r="1.1" /></svg>
                  </span>
                )}
                <span className="dl-sl-no" aria-hidden="true">{i + 1}</span>
                <div className="dl-sl-who">
                  <b><span className="sr-only">{'Slide ' + (i + 1) + ': '}</span>{sc.title}</b>
                  <p className="dl-words">
                    {s.onStage === sc.id ? <span className="dl-onstage">On stage now</span> : null}
                    {sc.event ? (kind.toLowerCase() === sc.title.toLowerCase() ? null : <span>{kind}</span>) : <span>{kind}</span>}
                    {line && (!sc.event || sc.kind === 'video') ? <span className="dl-sl-sub">{line}</span> : null}
                    {sc.hidden ? <span className="dk-mark-box">Hidden</span> : null}
                  </p>
                  {moving === sc.id ? (
                    <div className="dl-move">
                      <span className="dk-l" id={'dl-mv-l-' + sc.id}>Move to position</span>
                      <Pick id={'dl-mv-' + sc.id} label={'Move ' + sc.title + ' to position'} labelledBy={'dl-mv-l-' + sc.id} value={String(i + 1)} items={scenes.map((_, n) => ({ value: String(n + 1), label: (n + 1) + (n === i ? ' (now)' : '') })).slice(first)} onPick={(v) => moveTo(sc.id, Number(v) - 1)} />
                      <button type="button" className="dk-t" onClick={() => setMoving(null)}>Cancel</button>
                    </div>
                  ) : null}
                  <Status said={said} k={k} />
                </div>
                <div className="dl-sl-acts">
                  {fixed ? <span className="dl-fixed">Fixed</span> : !reorder ? null : <>
                  <button type="button" className="dl-step" disabled={busy === k || i <= first} data-mv={sc.id + ':-1'} onClick={() => move(sc.id, -1)} aria-label={'Move ' + sc.title + ' up'}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10l4-4 4 4" /></svg></button>
                  <button type="button" className="dl-step" disabled={busy === k || i === scenes.length - 1} data-mv={sc.id + ':1'} onClick={() => move(sc.id, 1)} aria-label={'Move ' + sc.title + ' down'}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg></button>
                  </>}
                  <More label={'More for ' + sc.title} items={[
                    reorder && !fixed && scenes.length - first > 1 ? { label: 'Move to…', off: busy === k, run: () => { setMoving(sc.id); requestAnimationFrame(() => document.getElementById('dl-mv-' + sc.id)?.focus()); } } : null,
                    ...(sc.kind === 'video' ? VIDEO_LANGS.filter(([l]) => l !== (isVideoLang(sc.data.lang) ? sc.data.lang : langOf(c.id))).map(([l, name]) => ({ label: 'Captions in ' + name, off: busy === k, run: () => run(k, 'scene.update', { city: c.id, id: sc.id, data: { ...sc.data, lang: l } }) })) : []),
                    { label: sc.hidden ? 'Show on the stage' : 'Hide from the stage', off: busy === k, run: () => run(k, 'scene.update', { city: c.id, id: sc.id, hidden: !sc.hidden }) },
                    !sc.event ? { label: 'Delete slide…', danger: true, off: busy === k, run: () => ask({ title: 'Delete “' + sc.title + '”?', text: 'It comes off the deck for good.', yes: 'Delete', danger: true, run: () => run(k, 'scene.remove', { city: c.id, id: sc.id }) }) } : null,
                  ]} />
                </div>
              </li>
            );
          })}
        </ol>
      ) : <div className="dk-empty"><b>The deck is empty</b>Add a slide above; the stage shows them in order.</div>}
    </section>
  );
}
