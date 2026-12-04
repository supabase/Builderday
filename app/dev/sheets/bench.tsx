'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { LabPanel, useLabSave, type Group } from '@/components/admin/kit';
import { FM_ACT, FM_F, FM_FORM, FM_H, FM_L, FM_NOTE, FM_P, StillSheet, useSheetId } from '@/components/forms/sheet';
import { ArtLookProvider, forgetPrints, useArtLook } from '@/components/forms/sheet-art';
import { ART_BOUNDS, ART_FACES, ART_HATCHES, ART_MODES, ART_REVEALS, clampArt, type ArtLook } from '@/components/forms/art-config';
import '@/components/forms/forms.css';
import '@/components/air/air.css';

/* The sheets' bench: each sheet as the site draws it (stand-in bodies, the real frame and picture), side by side at
   their real widths, with the stub's knobs. A press on a stub is a new seed; Replay prints them all again; Save writes
   saved/sheet.config.json, which every sheet reads. */

const GROUPS: Group[] = [
  { name: 'Stub', knobs: [
    { k: 'face', kind: 'select', label: 'Face' }, { k: 'mode', kind: 'select', label: 'Frame' }, { k: 'band', kind: 'range', label: 'Height' },
    { k: 'stubText', kind: 'toggle', label: 'Stub words' },
  ] },
  { name: 'Globe', knobs: [
    { k: 'arc', kind: 'range', label: 'Horizon width' }, { k: 'rise', kind: 'range', label: 'Horizon rise' }, { k: 'globeX', kind: 'range', label: 'Across' },
    { k: 'globeSize', kind: 'range', label: 'Field globe size' },
  ] },
  { name: 'Characters', knobs: [
    { k: 'cell', kind: 'range', label: 'Cell' }, { k: 'aspect', kind: 'range', label: 'Cell height' }, { k: 'ink', kind: 'range', label: 'Ink' },
    { k: 'grid', kind: 'range', label: 'Grid every' }, { k: 'gridInk', kind: 'range', label: 'Grid ink' }, { k: 'hatch', kind: 'select', label: 'Hatch' },
  ] },
  { name: 'Print', knobs: [
    { k: 'reveal', kind: 'select', label: 'Reveal' }, { k: 'revealMs', kind: 'range', label: 'Time' }, { k: 'revealDelay', kind: 'range', label: 'Delay' },
  ] },
];
const CHOICES = { face: ART_FACES, mode: ART_MODES, reveal: ART_REVEALS, hatch: ART_HATCHES };

function Head({ children }: { children: ReactNode }) { const id = useSheetId(); return <h2 className={FM_H} id={id + '-h'}>{children}</h2>; }

/* stand-in bodies: the words each sheet says, once */
const SHEETS: { key: string; label: string; wide?: boolean; city: string | null; body: ReactNode }[] = [
  { key: 'signin', label: 'Sign in', city: 'london', body: <>
    <Head>Sign in to Builder Day</Head>
    <p className={FM_P}>One supabase.com account for voting and submitting. No password to make here.</p>
    <div className={FM_FORM}><button className="fm-b g w-full" type="button">Sign in with Supabase</button>
      <div className={FM_ACT}><button className="text-sm underline" type="button">No account? Create one on supabase.com</button></div></div>
  </> },
  { key: 'in', label: 'Sign in', city: null, body: <>
    <Head>That did not sign you in</Head>
    <p className={FM_P}>That link has been used or has run out.</p>
    <div className="mt-6 grid gap-y-4"><button className="fm-b w-full" type="button">Go to Builder Day and sign in</button></div>
  </> },
  { key: 'project', label: 'Rosario', wide: true, city: 'rosario', body: <>
    <Head>Gig map</Head>
    <p className={FM_P}>Every gig in town on one map, updated as venues post.</p>
    <span className="mt-6 block aspect-[16/9] w-full dash-frame" />
    <dl className="oa-cells" style={{ marginTop: 16 }}>
      <div><dt>Place</dt><dd>1st</dd></div><div><dt>Votes</dt><dd>31</dd></div><div><dt>Maker</dt><dd>@ana</dd></div><div><dt>Entered</dt><dd>19:14</dd></div>
    </dl>
  </> },
  { key: 'submit', label: 'Entry · Manta', wide: true, city: 'manta', body: <>
    <Head>Submit your project</Head>
    <p className={FM_P}>Until 11:30 in Manta. You can edit it until then.</p>
    <div className={FM_FORM}>
      <div className={FM_F}><label className={FM_L} htmlFor="b-demo">Link to your app</label><input className="fm-i" id="b-demo" placeholder="https://" /></div>
      <div className={FM_F}><label className={FM_L} htmlFor="b-repo">GitHub repository</label><input className="fm-i" id="b-repo" placeholder="github.com/you/project" /></div>
      <button className="fm-b g w-full" type="button">Submit</button>
    </div>
  </> },
  { key: 'share', label: 'Share', wide: true, city: 'seoul', body: <>
    <Head>Share Gig map</Head>
    <span className="mt-6 block aspect-[1200/630] w-full dash-frame" />
    <div className="mt-4 grid grid-cols-3 gap-2"><button className="fm-b g" type="button">Share on X</button><button className="fm-b" type="button">Copy link</button><button className="fm-b" type="button">Download share card</button></div>
    <p className={FM_NOTE + ' mt-3'}>supabase.com/builderday/city/seoul/p/gig-map</p>
  </> },
];

export function SheetsBench() {
  const saved = useArtLook();
  const [look, setLook] = useState<ArtLook>(saved), [run, setRun] = useState(0);
  const { save, msg, rail } = useLabSave('sheet', 'hackday-sheet-rail');
  const set = (k: string, v: unknown) => setLook((o) => clampArt({ ...o, [k]: k === 'stubText' ? !!v : v }));
  /* the address can set any knob (?face=field&band=88), for stills */
  useEffect(() => {
    const q = new URLSearchParams(location.search), o: Record<string, unknown> = {};
    q.forEach((v, k) => { o[k] = v === 'true' ? true : v === 'false' ? false : Number.isFinite(+v) && v !== '' ? +v : v; });
    if (Object.keys(o).length) setLook((l) => clampArt({ ...l, ...o })); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  const replay = () => { forgetPrints(); setRun((n) => n + 1); };
  const reseed = () => setLook((o) => clampArt({ ...o, seed: 1 + Math.floor(Math.random() * 99998) }));
  const out = (k: string) => { const v = (look as Record<string, unknown>)[k]; return typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v); };
  return (
    <ArtLookProvider value={look}>
      <main className="min-h-dvh bg-ground px-4 py-10 text-ink md:px-8 md:pr-[340px]">
        <h1 className="text-sm text-ink-2">Sheets · seed {look.seed} · press a stub for a new seed</h1>
        <div key={run} className="mt-8 flex flex-wrap items-start gap-10">
          {SHEETS.map((s) => (
            <div key={s.key} className="grid gap-2" onClick={(e) => { if ((e.target as Element).closest('.fm-art')) reseed(); }}>
              <p className="font-mono text-xs text-ink-3">{s.key}{s.city ? ' · ' + s.city : ''}</p>
              <StillSheet label={s.label} wide={s.wide} art={{ word: s.label, city: s.city, lines: ['Builder Day', 'Thu 10 Dec', s.city || 'Fourteen cities'] }}>{s.body}</StillSheet>
            </div>
          ))}
        </div>
      </main>
      <LabPanel tab="Sheets" title="Sheets" cfg={look as unknown as Record<string, unknown>} bounds={ART_BOUNDS} choices={CHOICES} groups={GROUPS} set={set}
        moments={[]} momentIdx={-1} out={out} buttons={[['Save', () => save(look as unknown as Record<string, unknown>), true], ['Replay', replay], ['New seed', reseed]]}
        meter={{ text: '', bad: false }} msg={msg} rail={rail} railLabel={(s) => String(s.face) + ' · ' + String(s.band) + ' · ' + String(s.seed)} apply={(s) => setLook(clampArt(s as Partial<ArtLook>))} />
    </ArtLookProvider>
  );
}
