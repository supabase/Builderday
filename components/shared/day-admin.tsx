'use client';
import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { LabPanel, LayoutPicker, togglePanel, useLabSave } from '@/components/admin/kit';
import { measure, type Contrast } from '@/components/admin/contrast';
import { clampScreen } from '@/components/screen/config';
import screenCfg from '@/saved/screen.config.json';

/* The day pages' ?admin chrome in one piece: the panel, the layout picker, Save, the keys (\ panel, S save) and the
   contrast meter. The day pages load it only under ?admin or ?demo, so a visitor's page never carries its code. */

type PanelProps = ComponentProps<typeof LabPanel>;
export default function DayAdmin({ name, storeKey, saveOut, measureKey, now, layout, children, ...panel }: Omit<PanelProps, 'msg' | 'rail' | 'meter' | 'buttons' | 'children'> & {
  /* Save: the file's name and the history's key, and the config to write */
  name: string; storeKey: string; saveOut: () => Record<string, unknown>;
  /* the meter measures again whenever this changes */
  measureKey: string;
  /* the Now button (and Save beside it); absent on the sample day, which has no buttons */
  now?: () => void;
  layout: { modes: [string, string][]; mode: string; setMode: (m: string) => void; replay: () => void } | null;
  children?: ReactNode;
}) {
  const { save, msg, rail } = useLabSave(name, storeKey);
  const doSave = useCallback(() => save(saveOut()), [save, saveOut]);
  const [res, setRes] = useState<Contrast | null>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; if (e.metaKey || e.ctrlKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName))) return; if (e.key === '\\') togglePanel(); else if (e.key === 's' || e.key === 'S') doSave(); };
    document.addEventListener('keydown', on); return () => document.removeEventListener('keydown', on);
  }, [doSave]);
  /* the meter: small text against the ground with the lines on */
  useEffect(() => {
    const id = window.setTimeout(() => setRes(measure(document, clampScreen(screenCfg))), 700);
    return () => window.clearTimeout(id);
  }, [measureKey]);
  const meter = res ? { text: `Small text: ${res.n} pieces, lowest ${res.min.toFixed(1)}:1, ${res.under} under 7:1 with the lines on${res.under ? ': ' + res.worst.filter((w) => w.ratio < 7).slice(0, 4).map((w) => '“' + w.text.slice(0, 24) + '” ' + w.ratio.toFixed(1)).join(', ') : ''}.`, bad: res.under > 0 } : { text: 'Measuring…', bad: false };
  return (
    <>
      <LabPanel {...panel} meter={meter} msg={msg} rail={rail} buttons={now ? [['Now', now], ['Save', doSave, true]] : []}>{children}</LabPanel>
      {layout ? <LayoutPicker {...layout} /> : null}
    </>
  );
}
