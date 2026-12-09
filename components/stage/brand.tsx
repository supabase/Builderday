import { Fragment, type ReactNode } from 'react';
import { BuilderLogo } from '@/components/wheel/builder-logo';
import { EVENT } from '@/lib/day-data';
import { at } from '@/lib/routes';
import type { Partner } from '@/lib/stage/types';

/* The Builder Day cover's parts, on the wall: the mark (the globe logo and the name in green, never recoloured), the
   cells (mono, a strong rule, shared borders), the hosted-by line along the bottom and the dashed line down the
   middle. Sizes are the cover's, in the wall's pixels. */

export function Mark({ size = 'big' }: { size?: 'big' | 'small' }) {
  return (
    <p className={'stc-mark' + (size === 'small' ? ' stc-mark-s' : '')}>
      <BuilderLogo className="stc-logo" />
      <span>{EVENT.short}</span>
    </p>
  );
}

/* a row of cells; a cell can be lit (green rule) or quiet */
export function Cells({ items, className }: { items: (ReactNode | { v: ReactNode; on?: boolean })[]; className?: string }) {
  return (
    <ul className={'stc-cells' + (className ? ' ' + className : '')}>
      {items.map((x, i) => {
        const c = x && typeof x === 'object' && 'v' in x ? x : { v: x as ReactNode };
        return <li key={i} className="stc-cell" data-on={c.on ? '' : undefined}>{c.v}</li>;
      })}
    </ul>
  );
}

/* Hosted by supabase × each of the place's partners, as the city covers have them. Every logo keeps its own colours
   (owner, 2026-12-04: "same color as in figma ... only thing we can do is change size"); every logo is drawn as tall as
   the Supabase lockup (owner, 2026-12-09: all the same size), so a partner's own `h` is no longer read. */
export function Hosted({ partners = [] }: { partners?: Partner[] }) {
  return (
    <p className="stc-hosted">
      <span>Hosted by</span>
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed brand lockup, drawn at the wall's size */}
      <img className="stc-sb" src={at('/stage/supabase.svg')} alt="Supabase" />
      {/* the light wall's copy: the same lockup with dark letters (stage-cover.css shows one per tone) */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed brand lockup, drawn at the wall's size */}
      <img className="stc-sb stc-sb-ink" src={at('/stage/supabase-ink.svg')} alt="" aria-hidden="true" />
      {partners.map((pt) => (
        <Fragment key={pt.logo}>
          <span className="stc-x" aria-hidden="true">×</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- a partner's logo, any address, in its own colours */}
          <img className="stc-pt" src={pt.logo.startsWith('/') ? at(pt.logo) : pt.logo} alt={pt.name} />
        </Fragment>
      ))}
    </p>
  );
}

export function Guide() {
  return <span className="stc-guide" aria-hidden="true" />;
}
