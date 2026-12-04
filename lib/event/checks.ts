/* checks.ts: what the outside world says about an entry, in words, and how sure it makes us that the entry was not
   built in the room. Each reason has a weight (how sure we would be if it were the only one); the reasons add up as the
   chance that at least one is right: 1 − (1−w₁)(1−w₂)… From 0.3 a host checks the entry in the room; from 0.7 it is
   likely. It is a hold for a person to decide, never a removal.
   Never a reason: how much code there is, or how it was written. In 90 minutes nobody knows every file. The checks read time instead: when GitHub received each push, against the city's start.
   Pure: the server (lib/server/checks.ts) finds the reasons, the desk and the builder's sheet say them. */

export type SignalId =
  | 'old-commits' | 'other-history' | 'big-first' | 'fork-old' | 'own-template' | 'others' | 'late-push' | 'force'
  | 'gone' | 'elsewhere' | 'archived' | 'no-supabase' | 'no-supabase-repo' | 'same' | 'votes';
type NoteId = 'template' | 'supabase-old' | 'key' | 'demo' | 'no-deploys' | 'unchecked' | 'fork';

/* one reason: its weight, the words for the hosts, and where to look */
export type Signal = { id: SignalId | NoteId; w: number; say: string; link?: string };
/* the pushes GitHub received (its own clock) and the commit dates the builder's machine wrote */
export type Push = { at: number; kind: 'push' | 'force' | 'new'; bytes?: number };
export type CommitMark = { at: number; mine: boolean };

export const WEIGHT: Record<SignalId, number> = {
  'old-commits': 0.6, 'other-history': 0.2, 'big-first': 0.35, 'fork-old': 0.6, 'own-template': 0.5, others: 0.4,
  'late-push': 0.35, force: 0.25, gone: 0.6, elsewhere: 0.45, archived: 0.8, 'no-supabase': 0.5, 'no-supabase-repo': 0.3,
  same: 0.7, votes: 0.4,
};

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

/* What to do in the room, for the reasons found. Time, not understanding: the chat history from the start, a live change,
   the dashboards. */
const CHAT = 'Open the chat history in their editor or terminal and scroll to the first message: it should be from after the start, and the work should grow from there.';
const REFLOG = 'In the project folder, run git reflog and git log --reverse --format="%ad %s": the first lines should be from today.';
const DASH = 'Open their Vercel (or Netlify) project: when was its first deploy, and which repository is it linked to?';
const STEP: Partial<Record<SignalId, string[]>> = {
  'old-commits': [CHAT, REFLOG], 'other-history': [REFLOG, 'Ask where the starting code came from. A public starter is fine; their own older project is not.'],
  'big-first': [CHAT, REFLOG], force: [CHAT, REFLOG],
  'fork-old': ['Open the repository it was forked from: what was in it before today?'],
  'own-template': ['Open the template it was made from: it is the builder’s own. What was in it before today?'],
  others: ['Ask who the other committers are. Builder Day is solo: only their own work counts.'],
  'late-push': ['Compare the live page with the picture taken at the close: the work judged is the work at the close.'],
  gone: ['Ask them to make the repository public again.'],
  elsewhere: [DASH], archived: [DASH, 'The Wayback Machine has this address from before the day: open the link and compare.'],
  'no-supabase': ['Open their Supabase dashboard and have them show where the app reads or writes.'],
  'no-supabase-repo': ['Open their Supabase dashboard and have them show where the app reads or writes.'],
  same: ['Find both builders: whose project is it?'],
  votes: ['Look at where the votes came from: the count without the flagged voters is beside it.'],
};
const LIVE = 'Have them make a small visible change the way they built all day, and push it: it should reach the preview and the push timeline within minutes.';
export function stepsFor(ids: string[]): string[] {
  const out: string[] = [];
  ids.forEach((id) => (STEP[id as SignalId] || []).forEach((s) => { if (out.indexOf(s) < 0) out.push(s); }));
  out.push(LIVE);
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
  elsewhere: 'Your preview link is not one your repository deployed to.',
  archived: 'Your preview address was online before today.',
  'no-supabase': 'We saw no Supabase in your page or your repository.',
  'no-supabase-repo': 'We found no Supabase package in your repository.',
  same: 'Another entry has the same repository or preview link.',
  votes: 'Some votes on your entry need a look.',
};
const READY = 'Have your editor open: the host may ask to see your chat history from the start, your git history, and your Vercel and Supabase dashboards.';
export function builderWords(ids: string[]): { reasons: string[]; ready: string } {
  const reasons = ids.map((id) => TELL[id as SignalId]).filter((x): x is string => !!x);
  return { reasons: reasons.filter((r, i) => reasons.indexOf(r) === i), ready: READY };
}

/* Titles a page keeps from its starter: the name still comes from the page, and the builder is asked to give it a real
   one (the name is the page's own, so the page should say it) */
const DEFAULT_TITLES = ['create next app', 'next.js', 'nextjs', 'vite + react', 'vite + react + ts', 'vite + vue', 'vite + vue + ts', 'vite + svelte', 'vite + svelte + ts', 'vite app', 'vite', 'react app', 'svelte app', 'sveltekit', 'nuxt', 'astro', 'astro basics', 'remix', 'untitled', 'document', 'home', 'my app', 'v0 app', 'lovable app', 'lovable generated project', 'bolt', 'expo', 'supabase', 'my v0 project'];
export const defaultTitle = (t: string) => { const s = t.trim().toLowerCase(); return !s || DEFAULT_TITLES.indexOf(s) >= 0; };
