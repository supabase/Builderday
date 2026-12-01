'use client';
import type { CSSProperties, ReactNode } from 'react';
import type { Row } from '@/lib/city';
import { Picture } from '@/components/pictures/picture';
import { useReduced } from './parts';
import './peek.css';

/* A project's preview, shown while a mouse points at it (Just in on the home, an arrival on the vote chart): its page
   big enough to read, playing its scroll clip when it has one (muted, never under reduced motion), then its name and
   a line or two of facts. It only shows; pressing the thing under it opens the project. */
export function Peek({ p, kicker, lines, cls = '', style }: { p: Row['p']; kicker?: ReactNode; lines?: ReactNode; cls?: string; style?: CSSProperties }) {
  const rm = useReduced(), play = !!p.clip && !rm;
  return (
    <div className={'oa-peek ' + cls} style={style} aria-hidden="true">
      <span className="oa-peek-pic">
        <Picture p={p} cls="oa-peek-img" />
        {play ? <video key={p.id} src={p.clip} muted loop playsInline autoPlay preload="auto" tabIndex={-1} /> : null}
      </span>
      {kicker ? <span className="oa-peek-k">{kicker}</span> : null}
      <span className="oa-peek-n">{/* eslint-disable-next-line @next/next/no-img-element -- a 64 px icon from our bucket */}
        {p.favicon ? <img className="oa-fav" src={p.favicon} alt="" width={16} height={16} /> : null}<span>{p.name}</span></span>
      {lines ? <span className="oa-peek-m">{lines}</span> : null}
    </div>
  );
}
