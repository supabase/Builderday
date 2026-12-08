'use server';
/* The stage's presses and reads from a browser: the remote's keys, a laptop's keys on the wall, and the wall's door
   counts. Every press is checked on the server (a host of the city, signed in at the desk) before anything is
   written; see lib/stage/server.ts. */
import saved from '@/saved/stage.config.json';
import { clampStage, type StageCfg } from '@/lib/stage/config';
import { drive, loadStage, type DriveOut } from '@/lib/stage/server';
import { BOARD_VIEWS, LIVE_VIEWS, type CityLive, type Seen, type StageAction } from '@/lib/stage/types';

const KINDS = new Set(['next', 'back', 'jump', 'blank', 'qr', 'chart', 'start', 'add', 'close', 'talk', 'view', 'show', 'live', 'pick', 'press']);
const LIVE = new Set(LIVE_VIEWS.map(([v]) => v));
const VIEWS = new Set(BOARD_VIEWS.map(([v]) => v));
const talkMin = clampStage(saved as Partial<StageCfg>).talkMin;

export async function stageDrive(city: string, a: StageAction, seen?: Seen): Promise<DriveOut> {
  if (!a || typeof a !== 'object' || !KINDS.has(a.t)) return { ok: false, why: 'That key does nothing.' };
  if (a.t === 'jump' && !Number.isInteger(a.i)) return { ok: false, why: 'That scene is not in the deck.' };
  if (a.t === 'add' && ![1, 5].includes(a.min)) return { ok: false, why: 'Add one or five minutes.' };
  if (a.t === 'view' && a.v !== null && !VIEWS.has(a.v)) return { ok: false, why: 'That view is not on the board.' };
  if (a.t === 'show' && ![-1, 0, 1].includes(a.d)) return { ok: false, why: 'One project on or back.' };
  if (a.t === 'live' && !LIVE.has(a.v)) return { ok: false, why: 'That view is not on the wall.' };
  if (a.t === 'pick' && a.id !== null && (typeof a.id !== 'string' || !/^\d{1,6}$/.test(a.id))) return { ok: false, why: 'That project is not in this city.' };
  if (a.t === 'press' && !(Number.isInteger(a.n) && a.n >= 1 && a.n <= 9)) return { ok: false, why: 'That key is not on the slide.' };
  const at = seen && typeof seen === 'object' && Number.isInteger(seen.step) ? { scene: typeof seen.scene === 'string' ? seen.scene : null, step: seen.step } : undefined;
  return drive(String(city), a, talkMin, at);
}

/* the city's times and door counts again (the clock is not carried by Realtime) */
export async function stageCity(city: string): Promise<{ city: CityLive; at: number } | null> {
  const s = await loadStage(String(city), { hidden: false });
  return s ? { city: s.city, at: Date.now() } : null;
}
