'use client';

import { Toast, ToastDescription, ToastRegion, ToastTitle, createToaster } from '@ui-sdk/react/toast';
import './vote-toast.css';

/* what a vote leaves: said once in a corner, so a voter learns the budget where they press, not only by the ranking.
   Three moments only (the first vote in a place, the last one, a refused one); every other press stays quiet, since a
   voter may press ten times in a minute */
type Note = { left: number; budget: number; city: string; kind: 'first' | 'last' | 'out' };
const toaster = createToaster({ duration: 5000 });
const told = (key: string) => 'hd-vote-told:' + key;

/* after a vote went in: key is the store's vote key (city:seed), left the votes left after it */
export function tellVote(key: string, left: number | null, budget: number | null, city: string) {
  if (left == null || budget == null) return;
  let first = false;
  try { first = !window.localStorage.getItem(told(key)); if (first) window.localStorage.setItem(told(key), '1'); } catch { /* private mode: say it each time */ first = true; }
  if (left === 0) { toaster('That was your last vote in ' + city, { id: 'vote', description: 'Take one back to vote for another project.', data: { left, budget, city, kind: 'last' } }); return; }
  if (first) toaster(left + ' of ' + budget + ' votes left in ' + city, { id: 'vote', description: 'One per project. Press Vote again to take it back.', data: { left, budget, city, kind: 'first' } });
}
/* a press refused because the budget is spent */
export function tellNoVotes(budget: number, city: string) {
  toaster('No votes left in ' + city, { id: 'vote', description: 'You have used all ' + budget + '. Take one back to vote for this project.', data: { left: 0, budget, city, kind: 'out' }, priority: 'assertive' });
}

function Meter({ n }: { n: Note }) {
  const used = n.budget - n.left;
  return (
    <span className="vt-meter" aria-hidden="true" style={{ ['--vt-n' as string]: n.budget }}>
      {Array.from({ length: n.budget }, (_, k) => <i key={k} data-on={k < used ? '' : undefined} data-new={n.kind !== 'out' && k === used - 1 ? '' : undefined} />)}
    </span>
  );
}

export function VoteToasts() {
  return (
    <ToastRegion toaster={toaster} className="vt" side="bottom" align="center" aria-label="Votes">
      {(t) => {
        const n = t.data as Note | undefined;
        return (
          <Toast className="vt-t" data-kind={n?.kind}>
            {n && n.budget <= 20 ? <Meter n={n} /> : null}
            <ToastTitle className="vt-h" />
            <ToastDescription className="vt-p" />
          </Toast>
        );
      }}
    </ToastRegion>
  );
}
