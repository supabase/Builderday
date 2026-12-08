'use client';
import { countsIn } from '@/lib/city';
import type { CSSProperties } from 'react';
import type { CityWorld, Row } from '@/lib/city';
import { hhmm, ord } from '@/lib/format';
import { productNames } from '@/lib/reactions';
import { Picture } from '@/components/pictures/picture';
import { useReduced } from './parts';
import './peek.css';

/* A project's preview while a mouse points at it (Just in, the standings' Latest line and rows 4 to 10, an arrival on
   the vote chart). It is the project sheet's poster made small, in the sheet's order: the page (its scroll clip playing,
   muted, never under reduced motion), the name, who made it where and when it came in, the pitch, then its votes and
   place (or when counts show) and what it was built with. It only shows; pressing the thing under it opens the project. */
export function Peek({ o, W, cls = '', style }: { o: Row; W: CityWorld; cls?: string; style?: CSSProperties }) {
  const rm = useReduced(), p = o.p, play = !!p.clip && !rm;
  const n = W.ranked.length, hidden = W.hidden || o.votes == null;
  const stat = hidden ? (W.showAt != null && W.state !== 'done' ? countsIn(W.showAt, W.now) : 'Counts hidden')
    : (o.votes === 1 ? '1 vote' : o.votes + ' votes') + (o.rank ? ' · ' + ord(o.rank) + ' of ' + n : '');
  const built = productNames(p.products);
  return (
    <div className={'oa-peek ' + cls} style={style} aria-hidden="true">
      <span className="oa-peek-pic">
        <Picture p={p} cls="oa-peek-img" />
        {play ? <video key={p.id} src={p.clip} muted loop playsInline autoPlay preload="auto" tabIndex={-1} /> : null}
      </span>
      <span className="oa-peek-body">
        <span className="oa-peek-n">{/* eslint-disable-next-line @next/next/no-img-element -- a 64 px icon from our bucket */}
          {p.favicon ? <img className="oa-fav" src={p.favicon} alt="" width={16} height={16} /> : null}<span>{p.name}</span></span>
        <span className="oa-peek-by">by @{p.handle} · {W.city.name} · in at <span className="oa-tab">{hhmm(o.arrive + W.off)}</span></span>
        {p.pitch ? <span className="oa-peek-pitch">{p.pitch}</span> : null}
        <span className="oa-peek-stat" data-hidden={hidden ? '' : undefined}>{stat}</span>
        {built.length ? <span className="oa-peek-built">Built with {built.join(', ')}</span> : null}
      </span>
    </div>
  );
}
