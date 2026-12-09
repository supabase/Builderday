'use client';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { introUrl, type VideoLang } from '@/lib/stage/video';
import qrcode from 'qrcode-generator';
import type { Project } from '@/lib/data';
import { bare, Pic } from '../parts';
import { Picture } from '@/components/pictures/picture';
import { useWall } from '../use';

/* A project's clip (the top-to-bottom scroll of its page, from the capture), muted and looping, on the wall. Without
   a clip it is the picture; without either, the frame with the name. Reduced motion shows the clip's first frame. */
/* still: its picture only (beside the Reel, where the big clip is the one moving, and the small rows of the chart and
   the ranking, too small to read a scrolling page from the room) */
/* wait: ms before the video starts loading (owner, 2026-12-09: the newest list plays every row): a list of clips loads one
   after another, each over its picture, so the wall never decodes them all in the same frame */
export function Clip({ p, className, still = false, wait = 0 }: { p: Project; className?: string; still?: boolean; wait?: number }) {
  const { reduced } = useWall();
  const [go, setGo] = useState(wait <= 0);
  useEffect(() => {
    if (go || still || !p.clip) return;
    const t = setTimeout(() => setGo(true), wait);
    return () => clearTimeout(t);
  }, [go, still, wait, p.clip]);
  if (!p.clip || still) return <Pic p={p} className={'v3-clip' + (className ? ' ' + className : '')} />;
  return (
    <span className={'v3-clip' + (className ? ' ' + className : '')}>
      {p.image ? <Picture p={p} cls="st-pic-img" /> : null}
      {go ? <Video src={p.clip} poster={p.image} reduced={reduced} /> : null}
    </span>
  );
}

/* The clip's video (owner, 2026-12-09: changing projects "goes then goes away same for replays"):
   - it shows once it has a frame (a fade, on [data-ready]), never as a black box or a poster that jumps to the video;
   - a replay is a dissolve, not a cut from the page's foot to its top: at the end the last frame is copied onto a
     canvas over the video, the video starts again under it, and the canvas fades away (CSS on [data-on]). Drawing a
     cross-origin frame only taints the canvas, which is never read. */
function Video({ src, poster, reduced }: { src: string; poster?: string; reduced: boolean }) {
  const cap = useRef<HTMLCanvasElement>(null);
  const ready = (v: HTMLVideoElement | null) => { if (v && v.readyState >= 2) v.dataset.ready = ''; };
  const again = (v: HTMLVideoElement) => {
    const c = cap.current;
    if (c && v.videoWidth) {
      c.width = v.videoWidth; c.height = v.videoHeight;
      try { c.getContext('2d')?.drawImage(v, 0, 0); c.dataset.on = ''; } catch { /* no copy: a plain restart */ }
    }
    v.currentTime = 0;
    void v.play().catch(() => {});
  };
  const off = () => { const c = cap.current; if (c) delete c.dataset.on; };
  return (
    <>
      <video ref={ready} src={src} poster={poster} muted loop={reduced} playsInline autoPlay={!reduced} preload="auto" aria-hidden="true" disablePictureInPicture
        onLoadedData={(e) => { e.currentTarget.dataset.ready = ''; }} onEnded={(e) => again(e.currentTarget)} onPlaying={off} />
      <canvas ref={cap} className="v3-clip-cap" aria-hidden="true" />
    </>
  );
}

/* a project's own icon, from its page, beside its name wherever the wall names it; nothing when it has none */
export function Fav({ p }: { p: Project }) {
  /* eslint-disable-next-line @next/next/no-img-element -- a project's icon from its own page, any address */
  return p.favicon ? <img className="v3-fav" src={p.favicon} alt="" width={64} height={64} loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null;
}

/* Our own QR (owner, 2026-12-04: "custom QR code to fit aesthetic"): square modules a little apart, the three finders
   drawn as the frames' cells (a ring and a block), and the city's green + in the middle, where the code's highest error
   correction leaves room for it. Dark modules on a light square with its quiet zone: light-on-dark codes fail on many
   phones. */
export function Qr({ url, className }: { url: string; className?: string }) {
  const q = useMemo(() => {
    const c = qrcode(0, 'H'); c.addData(url); c.make();
    const n = c.getModuleCount(), Z = 4, mid = Math.floor(n / 2), hole = n >= 45 ? 0 : n >= 33 ? 3 : 2;  /* from version 7 the centre holds an alignment pattern: no hole, no + */
    const finder = (r: number, k: number) => (r < 7 && k < 7) || (r < 7 && k >= n - 7) || (r >= n - 7 && k < 7);
    let d = '';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
      if (finder(r, k) || (hole > 0 && Math.abs(r - mid) <= hole && Math.abs(k - mid) <= hole) || !c.isDark(r, k)) continue;
      d += `M${k + Z + 0.08} ${r + Z + 0.08}h0.84v0.84h-0.84z`;
    }
    const rings = [[0, 0], [0, n - 7], [n - 7, 0]].map(([r, k]) => ({ x: k + Z, y: r + Z }));
    return { d, size: n + Z * 2, rings, mid: mid + Z + 0.5, arm: hole ? hole - 0.4 : 0 };
  }, [url]);
  return (
    <svg className={'v3-qr' + (className ? ' ' + className : '')} viewBox={`0 0 ${q.size} ${q.size}`} role="img" aria-label={'QR code for ' + bare(url)}>
      <rect width={q.size} height={q.size} className="v3-qr-bg" />
      <path d={q.d} className="v3-qr-fg" />
      {q.rings.map((o, i) => (
        <g key={i} className="v3-qr-fg">
          <path d={`M${o.x} ${o.y}h7v7h-7z M${o.x + 1} ${o.y + 1}v5h5v-5z`} fillRule="evenodd" />
          <rect x={o.x + 2} y={o.y + 2} width={3} height={3} />
        </g>
      ))}
      {q.arm ? <path d={`M${q.mid - 0.5} ${q.mid - q.arm}h1v${2 * q.arm}h-1z M${q.mid - q.arm} ${q.mid - 0.5}h${2 * q.arm}v1h-${2 * q.arm}z`} className="v3-qr-plus" /> : null}
    </svg>
  );
}

/* The address split where a person would read it: the site, then the place (supabase.com/builderday, /city/london) */
function lines(addr: string, split: boolean): string[] {
  if (!split) return [addr];
  const base = addr.match(/^[^/]+\/builderday(?=\/)/)?.[0] ?? addr.match(/^[^/]+(?=\/.)/)?.[0];
  return base ? [base, addr.slice(base.length)] : [addr];
}

/* the QR with its address (or a label), the way every v3 scene shows a way in. Outside the plain look the code and
   its address are one piece, as wide as the code, the address sized to fit that width. */
export function Door({ url, label, addr = true, className }: { url: string; label?: string; addr?: boolean; className?: string }) {
  const { cfg } = useWall(), mode = addr ? cfg.door : 'plain';
  if (mode === 'plain') return (
    <div className={'v3-door' + (className ? ' ' + className : '')}>
      <Qr url={url} />
      {label ? <p className="v3-l">{label}</p> : null}
      {addr ? <p className="v3-door-a">{bare(url)}</p> : null}
    </div>
  );
  const ls = lines(bare(url), !!cfg.doorSplit), ch = Math.max(...ls.map((l) => l.length));
  return (
    <div className={'v3-door' + (className ? ' ' + className : '')}>
      <div className={'v3-piece v3-piece-' + mode} style={{ '--qw': cfg.doorQr, '--ch': ch } as CSSProperties}>
        <Qr url={url} />
        <p className="v3-piece-a" data-lines={ls.length}>{ls.map((l, i) => <span key={i}>{l}</span>)}</p>
      </div>
      {label ? <p className="v3-l">{label}</p> : null}
    </div>
  );
}

/* The QR cut (the remote's QR key) on Broadcast: over the whole slide between the bands, the code big on the left in
   our own drawing (Qr above: square modules, the finder rings, the green +), what it is for on the right, the address
   split where a person reads it. The scene stays underneath; Back to the slide is the same key again. */
export function QrCut({ url, submit, vote }: { url: string; submit: string; vote: string | null }) {
  const ls = url ? lines(bare(url), true) : [];
  return (
    <div className="v3-qrcut" role="region" aria-label="QR code to the city page">
      {url ? <div className="v3-qrcut-code"><Qr url={url} /></div> : null}
      <div className="v3-qrcut-t">
        <p className="v3-l"><span className="v3-dot v3-dot-on" aria-hidden="true" />Scan with your phone</p>
        <h1 className="v3-two v3-d">{vote ? <><span>To submit</span><span className="v3-g">and to vote.</span></> : <span>To submit.</span>}</h1>
        {ls.length ? <p className="v3-qrcut-a">{ls.map((l, i) => <span key={i}>{l}</span>)}</p> : null}
        <p className="v3-b">{submit}</p>
        {vote ? <p className="v3-b v3-g">{vote}</p> : null}
      </div>
    </div>
  );
}

/* The founders' intro message (lib/stage/video.ts): it plays on its own when the slide comes up (a moment after, once the slide
   is in), with sound, to its end, where it holds the last frame; Next moves on whenever the host presses it. A browser that will not play sound before anyone has clicked
   the wall plays it muted and says so: one click on the wall turns the sound on. */
export function IntroVideo({ lang }: { lang: VideoLang }) {
  const v = useRef<HTMLVideoElement>(null), [muted, setMuted] = useState(false);
  useEffect(() => {
    const el = v.current; if (!el) return;
    const t = window.setTimeout(() => {
      el.muted = false;
      el.play().catch(() => { el.muted = true; setMuted(true); el.play().catch(() => {}); });
    }, 500);
    return () => { window.clearTimeout(t); el.pause(); };
  }, [lang]);
  const sound = () => { const el = v.current; if (el && el.muted) { el.muted = false; setMuted(false); } };
  return (
    <div className="v3-sc v3-video" onClick={sound}>
      <video ref={v} src={introUrl(lang)} preload="auto" playsInline disablePictureInPicture controls={false} />
      {muted ? <p className="v3-video-note">Click the screen to turn the sound on</p> : null}
    </div>
  );
}
