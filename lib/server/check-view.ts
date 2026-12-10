/* check-view.ts: an entry's stored checks (entry_checks), as the desk shows them and the
   stage's hold reads them. */
import { scoreOf, standingOf, stepsFor, type CommitMark, type Push, type Review, type Signal } from '@/lib/event/checks';
import type { DeskCheck } from '@/lib/event/desk';

type Row = Record<string, unknown>;
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);

export function deskCheck(raw: unknown): DeskCheck | null {
  const k = (Array.isArray(raw) ? raw[0] : raw) as Row | null;
  if (!k) return null;
  const signals = ((k?.signals as Signal[]) || []).slice(), notes = (k?.notes as Signal[]) || [];
  const score = scoreOf(signals);
  let review = ((k?.review as Review) || null);
  /* a clearing covers the reasons it saw; a new reason since brings the entry back */
  if (review === 'cleared' && signals.some((s) => ((k?.review_sig as string[]) || []).indexOf(s.id) < 0)) review = null;
  const by = k?.people as Row | null;
  return {
    score, standing: standingOf(score, review), signals, notes, pushes: (k?.pushes as Push[]) || [], commits: (k?.commits as CommitMark[]) || [],
    checkedAt: ms(k?.checked_at), swept: !!k?.swept_at, review, reviewNote: (k?.review_note as string) || '', reviewBy: (by?.name as string) || (by?.email as string) || '', reviewAt: ms(k?.review_at),
    builderNote: (k?.builder_note as string) || '', steps: stepsFor(signals.map((s) => s.id)),
  };
}
