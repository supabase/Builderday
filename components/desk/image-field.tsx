'use client';
/* A picture for the stage, from a file or an address: a speaker's photo, a product's picture, a partner's logo. Upload
   puts the file in the stage's bucket and fills in its address; the address can still be typed or pasted. A preview
   shows what the wall will draw, in the file's own colours. */
import { useId, useRef, useState } from 'react';
import { at } from '@/lib/routes';

type Props = { city: string; kind: 'picture' | 'logo'; id: string; label: string; value: string; onChange: (v: string) => void; optional?: boolean; hint?: string; clear?: boolean };

export function ImageField({ city, kind, id, label, value, onChange, optional, hint, clear = true }: Props) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null), hintId = useId(), errId = useId();
  const send = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr(null);
    const form = new FormData(); form.set('city', city); form.set('kind', kind); form.set('file', f);
    try {
      const r = await fetch(at('/api/desk/upload'), { method: 'POST', body: form });
      const j = await r.json().catch(() => ({})) as { url?: string; error?: string };
      if (!r.ok || !j.url) setErr(j.error || 'The file did not upload. Try again.');
      else onChange(j.url);
    } catch { setErr('The desk could not be reached. Check the connection and try again.'); }
    setBusy(false);
    if (file.current) file.current.value = '';
  };
  const src = value ? (value.startsWith('/') ? at(value) : value) : '';
  const described = [hint ? hintId : '', err ? errId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="dk-f dk-img" data-kind={kind}>
      <label className="dk-l" htmlFor={id}>{label}{optional ? <>{' '}<small>Optional</small></> : null}</label>
      <div className="dk-img-row">
        <span className="dk-img-see" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- a preview of any address the host gives */}
          {src ? <img src={src} alt="" /> : null}
        </span>
        <input id={id} className="fm-i" type="text" inputMode="url" maxLength={500} autoComplete="off" spellCheck={false} placeholder="https://" value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={described} aria-invalid={err ? true : undefined} />
        <label className={'fm-b is-quiet dk-file' + (busy ? ' is-busy' : '')} aria-busy={busy || undefined}>
          {busy ? 'Uploading…' : 'Upload'}
          <input ref={file} type="file" accept={kind === 'logo' ? 'image/png,image/jpeg,image/webp,image/svg+xml' : 'image/png,image/jpeg,image/webp'} disabled={busy} onChange={(e) => send(e.target.files?.[0])} aria-label={'Upload ' + label.toLowerCase()} />
        </label>
        {value && clear ? <button type="button" className="dk-t" onClick={() => onChange('')}>Remove<span className="sr-only">{' ' + label.toLowerCase()}</span></button> : null}
      </div>
      {hint ? <p className="dk-hint" id={hintId}>{hint}</p> : null}
      {err ? <p className="dk-status is-error" id={errId} role="alert">{err}</p> : null}
    </div>
  );
}
