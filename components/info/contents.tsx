'use client';
/* The page's contents: every section, the one being read marked (green, the site's "you are here"). The mark follows
   the section whose heading last passed the top third of the window; a press jumps there and sets it at once. */
import { useEffect, useState } from 'react';

export function InfoContents({ parts }: { parts: { id: string; title: string }[] }) {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const heads = parts.map((p) => document.getElementById(p.id)).filter((x): x is HTMLElement => !!x);
    if (!heads.length) return;
    /* a shared address (#a-question): the page streams in after the browser looked for it, so go there now */
    const aim = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    if (aim && window.scrollY === 0) aim.scrollIntoView({ block: 'start', behavior: 'instant' });
    let raf = 0;
    const pick = () => {
      raf = 0;
      const line = window.innerHeight / 3;
      let cur: string | null = heads[0].id;   /* above the first section: the first one */
      for (const h of heads) { if (h.getBoundingClientRect().top <= line) cur = h.id; else break; }
      /* at the very end of the page the last section counts, however short it is */
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = heads[heads.length - 1].id;
      /* only beside the text (from 1100 px) does the list follow the reading; above it on a phone it marks nothing */
      setNow(window.matchMedia('(min-width: 1100px)').matches ? cur : null);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(pick); };
    pick();
    window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (raf) cancelAnimationFrame(raf); };
  }, [parts]);
  return (
    <nav className="inf-toc" aria-label="On this page">
      <p className="inf-toc-h">On this page</p>
      <ul>
        {parts.map((p) => (
          <li key={p.id}><a href={'#' + p.id} aria-current={now === p.id ? 'location' : undefined} onClick={() => setNow(p.id)}>{p.title}</a></li>
        ))}
      </ul>
    </nav>
  );
}
