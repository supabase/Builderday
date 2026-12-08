/* A link that leads on to another page: its words underlined, then the site's line arrow (not underlined), which
   steps right on hover. One line under the words only, at 44 px tall. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import './arrow-link.css';

export const IconArrow = () => <svg className="al-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h10.5M9 4l4 4-4 4" /></svg>;

/* back to where the reader came from: the same arrow, turned, before the words, which are not underlined */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link className="al al-back" href={href}><IconArrow /><span>{children}</span></Link>;
}

/* inSite: a path for next/link (it adds the base); otherwise an address used as is */
export function ArrowLink({ href, inSite, children }: { href: string; inSite?: boolean; children: ReactNode }) {
  const body = <><span className="al-t">{children}</span><IconArrow /></>;
  return inSite ? <Link className="al" href={href}>{body}</Link> : <a className="al" href={href}>{body}</a>;
}
