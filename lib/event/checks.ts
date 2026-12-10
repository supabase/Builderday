/* checks.ts: what the outside world says about an entry, in words, and how sure it makes us that the entry was not
   built in the room. Each reason has a weight (how sure we would be if it were the only one); the reasons add up as the
   chance that at least one is right: 1 − (1−w₁)(1−w₂)… From 0.3 a host checks the entry in the room; from 0.7 it is
   likely. It is a hold for a person to decide, never a removal.
   Never a reason: how much code there is, or how it was written. In 90 minutes nobody knows every file. The checks read time instead: when GitHub received each push, against the city's start.
   Pure: the server (lib/server/checks.ts) finds the reasons, the desk and the builder's sheet say them. */

export type SignalId =
  | 'old-commits' | 'other-history' | 'big-first' | 'fork-old' | 'own-template' | 'others' | 'late-push' | 'force'
  | 'gone' | 'elsewhere' | 'archived' | 'no-supabase' | 'no-supabase-repo' | 'same';
type NoteId = 'template' | 'supabase-old' | 'key' | 'demo' | 'no-deploys' | 'unchecked' | 'fork' | 'tools' | 'late-close';

/* one reason: its weight, the words for the hosts, and where to look */
export type Signal = { id: SignalId | NoteId; w: number; say: string; link?: string };
/* the pushes GitHub received (its own clock) and the commit dates the builder's machine wrote */
export type Push = { at: number; kind: 'push' | 'force' | 'new'; bytes?: number };
export type CommitMark = { at: number; mine: boolean };

export const WEIGHT: Record<SignalId, number> = {
  'old-commits': 0.6, 'other-history': 0.2, 'big-first': 0.35, 'fork-old': 0.6, 'own-template': 0.5, others: 0.4,
  'late-push': 0.35, force: 0.25, gone: 0.6, elsewhere: 0.45, archived: 0.8, 'no-supabase': 0.5, 'no-supabase-repo': 0.3,
  same: 0.7,
};

/* pushes after building closed: up to a minute is a clock's drift and says nothing; up to five minutes is the last
   commit pushed in the rush and is only noted for the hosts; later is a reason (owner, 2026-12-10: all nine late pushes
   on the day came 2 to 5 minutes after the close, and hosts cleared them) */
export const LATE_DRIFT = 60_000, LATE_GRACE = 5 * 60_000;
export function latePushes(times: number[], end: number): { grace: number[]; late: number[] } {
  if (!Number.isFinite(end)) return { grace: [], late: [] };
  return { grace: times.filter((t) => t > end + LATE_DRIFT && t <= end + LATE_GRACE), late: times.filter((t) => t > end + LATE_GRACE) };
}

const CHECK_AT = 0.3, LIKELY_AT = 0.7;
type Tier = 'clear' | 'check' | 'likely';
/* held: a host keeps the entry back by hand, with or without a reason found */
export type Review = 'cleared' | 'removed' | 'held' | null;

export function scoreOf(signals: { w: number }[]): number {
  return 1 - signals.reduce((p, s) => p * (1 - Math.max(0, Math.min(1, s.w))), 1);
}
function tierOf(score: number): Tier { return score >= LIKELY_AT ? 'likely' : score >= CHECK_AT ? 'check' : 'clear'; }
/* where an entry stands: a host's decision wins; a clear entry needs nothing */
export type Standing = 'clear' | 'check' | 'likely' | 'cleared' | 'removed';
export function standingOf(score: number, review: Review): Standing {
  if (review === 'removed') return 'removed';
  const t = tierOf(score);
  if (review === 'held') return t === 'likely' ? 'likely' : 'check';
  return t === 'clear' ? 'clear' : review === 'cleared' ? 'cleared' : t;
}
/* still waiting on a host: flagged and not decided */
export const waiting = (s: Standing) => s === 'check' || s === 'likely';
export const TIER_WORD: Record<Standing, string> = { clear: 'Clear', check: 'Check', likely: 'Likely', cleared: 'Cleared', removed: 'Removed' };
export const pct = (score: number) => Math.round(score * 100) + '%';

/* What to do in the room, for the reasons found: one look each, a few seconds, that settles it. Time, not
   understanding. Nothing when no reason asks for a look. */
const CHAT = 'Open their agent chat at the first message: it should be from after the start.';
const LOG = 'In their project folder, git log --reverse: the first commit should be from today.';
const DASH = 'Open their Vercel (or other host) project: linked to this repo, first deploy today?';
const BASE = 'Ask what they started from. A public starter is fine; an old project of their own is not.';
const SUPA = 'Open their Supabase dashboard: which tables or functions does the app use?';
const STEP: Partial<Record<SignalId, string[]>> = {
  'old-commits': [CHAT, LOG], 'big-first': [CHAT, LOG], force: [CHAT, LOG],
  'other-history': [LOG, BASE],
  'fork-old': ['Open the repo it was forked from: what was in it before today?'],
  'own-template': ['Open their template: what was in it before today?'],
  others: ['Ask who else committed. Builder Day is solo.'],
  'late-push': ['Compare the live page with the screenshot from the close. The close is what counts.'],
  gone: ['Ask them to make the repo public, then press Check again.'],
  elsewhere: [DASH], archived: [DASH, 'Open the Wayback Machine link: was this app there before today?'],
  'no-supabase': [SUPA], 'no-supabase-repo': [SUPA],
  same: ['Find both builders: whose project is it?'],
};
export function stepsFor(ids: string[]): string[] {
  const out: string[] = [];
  ids.forEach((id) => (STEP[id as SignalId] || []).forEach((s) => { if (out.indexOf(s) < 0) out.push(s); }));
  return out;
}

/* What the builder reads while a host has not decided: the reason in plain words, and what to have ready. Never the
   weights, never the other builder's name. */
const TELL: Partial<Record<SignalId, string>> = {
  'old-commits': 'Some of your commits are dated before building started.',
  'other-history': 'Your repository’s history starts with commits from another project.',
  'big-first': 'Your first push already held a lot of finished code.',
  'fork-old': 'Your repository is a fork of one made before today.',
  'own-template': 'Your repository was made from a template of your own.',
  others: 'Someone else has committed to your repository.',
  'late-push': 'There were pushes after building closed.',
  force: 'Your repository’s history was rewritten (a force push).',
  gone: 'Your repository is private or gone, so it can’t be read.',
  elsewhere: 'Your app’s link is not one your repository deployed to.',
  archived: 'Your app’s address was online before today.',
  'no-supabase': 'We saw no Supabase in your page or your repository.',
  'no-supabase-repo': 'We found no Supabase package in your repository.',
  same: 'Another entry has the same repository or app link.',
};
/* what to have open when the host comes, for each reason; nothing when there is nothing to show */
const HAVE: Partial<Record<SignalId, string>> = {
  'old-commits': 'Your agent chat from the first message, and your git log.',
  'big-first': 'Your agent chat from the first message, and your git log.',
  force: 'Your agent chat from the first message, and your git log.',
  'other-history': 'Your git log, and the starter you began from.',
  'fork-old': 'The repo you forked, and what you changed today.',
  'own-template': 'Your template, and what you changed today.',
  others: 'Who else committed, and why.',
  elsewhere: 'Your Vercel (or other host) project, linked to this repo.',
  archived: 'Your Vercel (or other host) project, with its first deploy.',
  'no-supabase': 'Your Supabase dashboard, open on what your app uses.',
  'no-supabase-repo': 'Your Supabase dashboard, open on what your app uses.',
  same: 'Your repo and your agent chat.',
};
export function builderWords(ids: string[]): { reasons: string[]; ready: string; have: string[]; fix: string } {
  const reasons = ids.map((id) => TELL[id as SignalId]).filter((x): x is string => !!x);
  const have = ids.map((id) => HAVE[id as SignalId]).filter((x): x is string => !!x);
  /* a private repo needs no host: making it public and checking again is the whole fix */
  const fix = ids.indexOf('gone') >= 0 ? 'Make your repo public, then save here again.' : '';
  const list = have.filter((h, i) => have.indexOf(h) === i).map((h) => h.replace(/\.$/, ''));
  const open = list.length ? 'Have open when the host comes: ' + list.map((h) => h.charAt(0).toLowerCase() + h.slice(1)).join('; ') + '.' : '';
  return { reasons: reasons.filter((r, i) => reasons.indexOf(r) === i), ready: [fix, open].filter(Boolean).join(' '), have: list.map((h) => h + '.'), fix };
}

/* Titles a page keeps from its starter: the name still comes from the page, and the builder is asked to give it a real
   one (the name is the page's own, so the page should say it) */
const DEFAULT_TITLES = ['create next app', 'next.js', 'nextjs', 'vite + react', 'vite + react + ts', 'vite + vue', 'vite + vue + ts', 'vite + svelte', 'vite + svelte + ts', 'vite app', 'vite', 'react app', 'svelte app', 'sveltekit', 'nuxt', 'astro', 'astro basics', 'remix', 'untitled', 'document', 'home', 'my app', 'v0 app', 'lovable app', 'lovable generated project', 'bolt', 'expo', 'supabase', 'my v0 project'];
export const defaultTitle = (t: string) => { const s = t.trim().toLowerCase(); return !s || DEFAULT_TITLES.indexOf(s) >= 0; };
