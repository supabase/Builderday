'use server';
/* The stage's presses and reads from a browser: the remote's keys, a laptop's keys on the wall, and the wall's door
   counts. Every press is checked on the server (a host of the city, signed in at the desk) before anything is
   written; see lib/stage/server.ts. */
import saved from '@/saved/stage.config.json';
import { clampStage, type StageCfg } from '@/lib/stage/config';
import { drive, loadStage, stageRights, type DriveOut } from '@/lib/stage/server';
import { pressPass, pressPublicKey } from '@/lib/stage/press-server';
import { BOARD_VIEWS, LIVE_VIEWS, type CityLive, type Seen, type StageAction } from '@/lib/stage/types';

const KINDS = new Set(['next', 'back', 'to', 'jump', 'blank', 'qr', 'chart', 'start', 'add', 'close', 'talk', 'view', 'show', 'live', 'pick']);
const LIVE = new Set(LIVE_VIEWS.map(([v]) => v));
const VIEWS = new Set(BOARD_VIEWS.map(([v]) => v));
const talkMin = clampStage(saved as Partial<StageCfg>).talkMin;

export async function stageDrive(city: string, a: StageAction, seen?: Seen): Promise<DriveOut> {
  if (!a || typeof a !== 'object' || !KINDS.has(a.t)) return { ok: false, why: 'That key does nothing.' };
  if (a.t === 'jump' && !Number.isInteger(a.i)) return { ok: false, why: 'That scene is not in the deck.' };
  if (a.t === 'to' && (typeof a.scene !== 'string' || !Number.isInteger(a.step))) return { ok: false, why: 'That scene is not in the deck.' };
  if (a.t === 'add' && ![1, 5].includes(a.min)) return { ok: false, why: 'Add one or five minutes.' };
  if (a.t === 'view' && a.v !== null && !VIEWS.has(a.v)) return { ok: false, why: 'That view is not on the board.' };
  if (a.t === 'show' && ![-1, 0, 1].includes(a.d)) return { ok: false, why: 'One project on or back.' };
  if (a.t === 'live' && !LIVE.has(a.v)) return { ok: false, why: 'That view is not on the wall.' };
  if (a.t === 'pick' && a.id !== null && (typeof a.id !== 'string' || !/^\d{1,6}$/.test(a.id))) return { ok: false, why: 'That project is not in this city.' };
  const at = seen && typeof seen === 'object' && Number.isInteger(seen.step) ? { scene: typeof seen.scene === 'string' ? seen.scene : null, step: seen.step } : undefined;
  return drive(String(city), a, talkMin, at);
}

/* the city's times and door counts again (the clock is not carried by Realtime) */
export async function stageCity(city: string): Promise<{ city: CityLive; at: number } | null> {
  const s = await loadStage(String(city), { hidden: false });
  return s ? { city: s.city, at: Date.now() } : null;
}

/* a pass for this remote's presses on a tour slide, which go straight to the wall (lib/stage/press-server.ts): a host
   of the city only */
export async function stagePressPass(city: string, key: { x: string; y: string }): Promise<{ pass: string; sig: string } | null> {
  if (!key || typeof key.x !== 'string' || typeof key.y !== 'string' || key.x.length > 64 || key.y.length > 64) return null;
  const who = await stageRights(String(city));
  return who.drive ? pressPass(String(city), { x: key.x, y: key.y }) : null;
}
/* the key the wall checks those passes with (public) */
export async function stagePressKey(): Promise<JsonWebKey> {
  return pressPublicKey();
}
