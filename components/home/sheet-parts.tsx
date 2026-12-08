'use client';
import type { HomeCity } from '@/lib/home';

/* The Sheet's parts the final still draws: whether a city is live. The votes show as one number, with no scouts' share
   (owner, Dec 3 call). */

export function liveOf(x: HomeCity): boolean { return x.state === 'build' || x.state === 'vote'; }
