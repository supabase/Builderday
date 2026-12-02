'use client';
import { useEffect, useState } from 'react';
import { LabPanel, useLabSave, type Group } from '@/components/admin/kit';
import { at } from '@/lib/routes';
import { CARD_BOUNDS, CARD_GROUNDS, CARD_HATCHES, CARD_MODES, clampCard, type CardLook } from '@/lib/card/look';

/* The share card's bench: the card at its real size for one made-up project, the other three projects under it.
   A press on the big card is a new seed; Save writes saved/card.config.json, which every project's share image reads. */
const GROUPS: Group[] = [
  { name: 'Card', knobs: [
    { k: 'mode', kind: 'select', label: 'Layout' }, { k: 'ground', kind: 'select', label: 'Ground' },
  ] },
  { name: 'Characters', knobs: [
    { k: 'dotW', kind: 'range', label: 'Code dot width' }, { k: 'shadow', kind: 'range', label: 'Print shadow' }, { k: 'hatch', kind: 'select', label: 'Hatch' },
    { k: 'globeRows', kind: 'range', label: 'Globe rows' }, { k: 'glyph', kind: 'range', label: 'Globe size' }, { k: 'globeInk', kind: 'range', label: 'Globe ink' },
    { k: 'grid', kind: 'range', label: 'Grid every' },
  ] },
  { name: 'Says', knobs: [
    { k: 'shot', kind: 'toggle', label: 'Screenshot' }, { k: 'stats', kind: 'toggle', label: 'Place and votes' }, { k: 'by', kind: 'toggle', label: 'Handle and city' },
  ] },
];
const CHOICES = { mode: CARD_MODES, ground: CARD_GROUNDS, hatch: CARD_HATCHES };
const SAMPLES = ['Voting closed: 1st', 'Live, no screenshot yet', 'Live, a long name', 'Voting closed: in the final'];
const src = (l: CardLook, s: number) => at('/dev/card?s=' + s + '&l=' + encodeURIComponent(JSON.stringify(l)));

export function CardsBench({ saved }: { saved: CardLook }) {
  const [look, setLook] = useState<CardLook>(saved), [pick, setPick] = useState(0);
  /* each card is drawn on the server: a slider asks again only once it rests for 250 ms */
  const [shown, setShown] = useState<CardLook>(saved);
  useEffect(() => { const t = window.setTimeout(() => setShown(look), 250); return () => window.clearTimeout(t); }, [look]);
  const { save, msg, rail } = useLabSave('card', 'hackday-card-rail');
  const set = (k: string, v: unknown) => setLook((o) => clampCard({ ...o, [k]: v }));
  const reseed = () => setLook((o) => clampCard({ ...o, seed: 1 + Math.floor(Math.random() * 99998) }));
  const out = (k: string) => { const v = (look as Record<string, unknown>)[k]; return typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v); };
  return (
    <>
      <main className="min-h-dvh bg-ground px-4 py-10 text-ink md:px-8 md:pr-[340px]">
        <h1 className="text-sm text-ink-2">Share card · {look.mode} · seed {look.seed} · press the card for a new seed</h1>
        <button type="button" onClick={reseed} aria-label={"New seed for " + SAMPLES[pick]} className="mt-6 block w-full max-w-[1200px] cursor-pointer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src(shown, pick)} alt="" width={1200} height={630} className="block h-auto w-full" />
        </button>
        <div className="mt-6 grid max-w-[1200px] grid-cols-2 gap-4 md:grid-cols-4">
          {SAMPLES.map((label, i) => (
            <button key={label} type="button" onClick={() => setPick(i)} aria-pressed={pick === i} className={'grid gap-2 text-left ' + (pick === i ? 'outline-2 outline-offset-4 outline-ink-3' : 'hover:outline-1 hover:outline-offset-4 hover:outline-ink-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink')}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src(shown, i)} alt="" width={1200} height={630} loading="lazy" className="block h-auto w-full" />
              <span className="text-xs text-ink-2">{label}</span>
            </button>
          ))}
        </div>
      </main>
      <LabPanel tab="Card" title="Share card" cfg={look as unknown as Record<string, unknown>} bounds={CARD_BOUNDS} choices={CHOICES} groups={GROUPS} set={set}
        moments={[]} momentIdx={-1} out={out} buttons={[['Save', () => save(look as unknown as Record<string, unknown>), true], ['New seed', reseed]]}
        meter={{ text: '', bad: false }} msg={msg} rail={rail} railLabel={(s) => String(s.mode) + ' · ' + String(s.ground) + ' · ' + String(s.seed)} apply={(s) => setLook(clampCard(s as Partial<CardLook>))} />
    </>
  );
}
