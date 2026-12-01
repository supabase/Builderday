/* check-view.ts: an entry's stored checks (entry_checks), with its votes' signs added, as the desk shows them and the
   stage's hold reads them. The votes' reason is worked out at read time, since votes keep coming in. */
import { WEIGHT, scoreOf, standingOf, stepsFor, type CommitMark, type Push, type Review, type Signal } from '@/lib/event/checks';
import type { DeskCheck } from '@/lib/event/desk';
import type { Stuffed } from './votes-check';

type Row = Record<string, unknown>;
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);

export function deskCheck(raw: unknown, st?: Stuffed): DeskCheck | null {
  const k = (Array.isArray(raw) ? raw[0] : raw) as Row | null;
  if (!k && !st?.signal) return null;
  const signals = ((k?.signals as Signal[]) || []).slice(), notes = (k?.notes as Signal[]) || [];
  if (st?.signal) signals.push({ id: 'votes', w: WEIGHT.votes, say: st.flagged + ' of ' + st.total + ' votes come from flagged voters' + (st.flags.indexOf('single-votes') >= 0 ? ', and ' + st.single + ' voters voted for this project only' : '') + '.' });
  const score = scoreOf(signals);
  let review = ((k?.review as Review) || null);
  /* a clearing covers the reasons it saw; the votes' reason, new since, brings the entry back */
  if (review === 'cleared' && signals.some((s) => ((k?.review_sig as string[]) || []).indexOf(s.id) < 0)) review = null;
  const by = k?.people as Row | null;
  return {
    score, standing: standingOf(score, review), signals, notes, pushes: (k?.pushes as Push[]) || [], commits: (k?.commits as CommitMark[]) || [],
    checkedAt: ms(k?.checked_at), swept: !!k?.swept_at, review, reviewNote: (k?.review_note as string) || '', reviewBy: (by?.name as string) || (by?.email as string) || '', reviewAt: ms(k?.review_at),
    builderNote: (k?.builder_note as string) || '', steps: stepsFor(signals.map((s) => s.id)),
  };
}
