'use client';
import { useEffect, useRef, useState } from 'react';
import { projectURL, shareText, slugOf, type ShareProject } from '@/lib/forms';
import { at } from '@/lib/routes';
import { formsState, meNow, store } from './store';
import { FM_H, FM_P, IconOut, Sheet, useSheet } from './sheet';

/* Share: the project's share card (the image a post shows), its link, a post on X, and the card as a file */

export function fallbackCopy(text: string): boolean {
  const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
  const host = document.querySelector('[data-slot="dialog-content"][data-open]') || document.body; host.appendChild(t); t.select(); let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* no copy */ }
  t.remove(); return ok;
}

export function ShareSheet({ p, done }: { p: ShareProject; done: () => void }) {
  /* Copy link takes focus first: an early Enter should not leave the site */
  const linkRef = useRef<HTMLButtonElement>(null), pic = usePicture(p);
  return (
    <Sheet wide label="Share" cover={<ShareCover p={p} pic={pic} />} ratio={CARD_RATIO} focusRef={linkRef} onDone={done}>
      <ShareBody p={p} pic={pic} linkRef={linkRef} />
    </Sheet>
  );
}

/* the share card's shape (1200 by 630), so the sheet's cover is exactly the image a post shows */
export const CARD_RATIO = 630 / 1200;
/* the image a post shows for the project's link: its share card, drawn by this site */
export const cardSrc = (p: ShareProject, v?: string) => p.city && p.slug ? at('/city/' + p.city + '/p/' + p.slug + '/opengraph-image') + (v ? '?v=' + encodeURIComponent(v.slice(-16)) : '') : '';

/* the project's picture. Right after submitting the screenshot may still be on its way (the card then draws the globe
   and the pitch): look again every 5 s for a minute. The cover and the download both use this one value */
function usePicture(p: ShareProject) {
  const [pic, setPic] = useState(p.picture || '');
  useEffect(() => {
    if (pic || !store.isLive()) return;
    let n = 0;
    const iv = window.setInterval(() => {
      if (++n > 12) { window.clearInterval(iv); return; }
      /* a hidden tab asks nothing; the minute still runs out */
      if (document.visibilityState !== 'visible') return;
      store.refresh().then(() => { const e = meNow()?.entry; if (e && e.slug === p.slug && e.picture) setPic(e.picture); });
    }, 5000);
    return () => window.clearInterval(iv);
  }, [pic, p.slug]);
  return pic;
}

/* the sheet's cover: the project's share card, as a post shows it. A newer card (the screenshot came in) loads under
   the one on show and takes its place once drawn, so the cover is never blank */
export function ShareCover({ p, pic, card }: { p: ShareProject; pic?: string; card?: string }) {
  const src = card || cardSrc(p, pic || p.picture || undefined);
  const [shown, setShown] = useState('');
  if (!src) return <span className="fm-cover-wait">No share card for this project.</span>;
  const alt = 'The share card for ' + (p.name || 'the project') + (pic || p.picture ? ': its name, city and screenshot' : ': its name and city');
  return (
    <>
      {shown ? null : <span className="fm-cover-wait" role="status">Drawing the share card…</span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- the share card, drawn by this site on request */}
      {shown && shown !== src ? <img className="fm-cover-img fm-cover-card" src={shown} alt="" aria-hidden width={1200} height={630} /> : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- the share card, drawn by this site on request */}
      <img key={src} className="fm-cover-img fm-cover-card" data-on={shown === src ? '' : undefined} src={src} alt={alt} width={1200} height={630}
        onLoad={() => setShown(src)} onError={() => setShown(src)} />
    </>
  );
}

export function ShareBody({ p, pic, linkRef }: { p: ShareProject; pic?: string; linkRef: React.RefObject<HTMLButtonElement | null> }) {
  const sh = useSheet(), id = sh.id;
  const [copied, setCopied] = useState<null | boolean>(null), tm = useRef(0);
  useEffect(() => () => clearTimeout(tm.current), []);
  const url = projectURL(p);
  const x = 'https://x.com/intent/post?text=' + encodeURIComponent(shareText(p, formsState().handle)) + '&url=' + encodeURIComponent(url);
  const copy = () => {
    const after = (ok: boolean) => { setCopied(ok); clearTimeout(tm.current); tm.current = window.setTimeout(() => setCopied(null), 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(() => after(true), () => after(fallbackCopy(url)));
    else after(fallbackCopy(url));
  };
  const image = cardSrc(p, pic || p.picture || undefined);
  return (
    <>
      <h2 className={FM_H} id={id + '-h'} tabIndex={-1}>Share this project</h2>
      <p className={FM_P}>{pic || p.picture ? 'Posts on X, Slack and the rest show this card.' : 'Posts show this card. Once the screenshot is in, it takes its place.'}</p>
      <div className="mt-6 grid grid-cols-3 gap-2 phone-window:grid-cols-[minmax(0,1fr)] [&>.fm-b]:px-3">
        <a className="fm-b g" href={x} target="_blank" rel="noopener">Share on X <IconOut /><span className="sr-only"> (opens in a new tab)</span></a>
        <button ref={linkRef} className="fm-b" type="button" data-copy aria-live="polite" onClick={copy}>{copied == null ? 'Copy link' : copied ? 'Link copied' : 'Copy failed'}</button>
        {image ? <a className="fm-b" href={image} download={'supabase-builder-day-' + (p.slug || slugOf(p.name)) + '.png'}>Download image</a> : null}
      </div>
      <p className="mt-3 font-mono text-xs/[1.4] font-medium text-ink-2 wrap-anywhere select-all">{url.replace(/^https?:\/\//, '')}</p>
    </>
  );
}
