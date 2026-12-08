import { Fragment, type CSSProperties, type ReactNode } from 'react';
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
   (owner, 2026-12-04: "same color as in figma ... only thing we can do is change size"); the band sets one height. */
export function Hosted({ partners = [] }: { partners?: Partner[] }) {
  return (
    <p className="stc-hosted">
      <span>Hosted by</span>
      {/* the wordmark in white on the dark wall, in near-black on the light one; the symbol keeps its own green */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed brand lockup, drawn at the wall's size */}
      <img className="stc-sb stc-sb-dark" src={at('/stage/supabase.svg')} alt="Supabase" />
      {/* eslint-disable-next-line @next/next/no-img-element -- the same lockup for the light wall */}
      <img className="stc-sb stc-sb-light" src={at('/stage/supabase-light.svg')} alt="" aria-hidden="true" />
      {partners.map((pt) => (
        <Fragment key={pt.logo}>
          <span className="stc-x" aria-hidden="true">×</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- a partner's logo, any address, in its own colours */}
          <img className="stc-pt" src={pt.logo.startsWith('/') ? at(pt.logo) : pt.logo} alt={pt.name} style={{ '--h': pt.h ?? 32 } as CSSProperties} />
        </Fragment>
      ))}
    </p>
  );
}

export function Guide() {
  return <span className="stc-guide" aria-hidden="true" />;
}
