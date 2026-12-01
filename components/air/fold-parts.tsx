'use client';
import { useMemo } from 'react';
import { FoldHow } from '@/components/preview/fold/how';
import { FoldPrizeType } from '@/components/preview/fold/prize-type';
import { FoldShort } from '@/components/preview/fold/short';
import { useSigninOn } from '@/components/forms/supabase';
import { clampFold } from '@/components/preview/fold/config';
import { EVENT, SCHED } from '@/lib/day-data';
import { CODE } from '@/lib/places';
import foldSaved from '@/saved/fold.config.json';

/* The preview's sections on the day pages, so the home, a city and the preview say the rules and the prizes the same
   way, in the same drawings: How Builder Day works (the three panels, as saved), the prizes (type), and, on a city
   that has not opened, the short Get ready. */

type C = { id: string; name: string };
const useFold = () => useMemo(() => clampFold(foldSaved), []);

export function DayHow({ cities, mine }: { cities: C[]; mine: number }) {
  const fold = useFold();
  const list = useMemo(() => cities.map((c) => ({ id: c.id, name: c.name, code: CODE[c.id] ?? c.name.slice(0, 3).toUpperCase() })), [cities]);
  return <FoldHow cfg={fold} cities={list} mine={Math.max(0, mine)} finalists={cities.length * EVENT.finalists} buildMin={SCHED.buildMin} date={EVENT.date} />;
}

export function DayPrizes({ cities }: { cities: number }) {
  const fold = useFold();
  return <FoldPrizeType cities={cities} finalists={cities * EVENT.finalists} auto={fold.arrive === 'tube'} ms={fold.typeMs} step={fold.typeStep} />;
}

export function DayReady({ city }: { city: C }) {
  const fold = useFold(), signin = useSigninOn(fold.signin);
  return <FoldShort city={city.name} cityId={city.id} auto={fold.arrive === 'tube'} step={fold.dryStep} more={fold.readyMore} signin={signin} />;
}
