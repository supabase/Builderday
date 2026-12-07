'use client';

import { Toast, ToastDescription, ToastRegion, ToastTitle, createToaster } from '@ui-sdk/react/toast';
import './vote-toast.css';

/* said once, when a voter gives the last of their votes in a place; every other press stays quiet */
const toaster = createToaster({ duration: 5000 });

export function tellVote(left: number | null, budget: number | null, city: string) {
  if (left !== 0 || budget == null) return;
  toaster('All ' + budget + ' votes used in ' + city, { id: 'vote', description: 'Take one back to vote for another project.' });
}

export function VoteToasts() {
  return (
    <ToastRegion toaster={toaster} className="vt" side="bottom" align="center" aria-label="Votes">
      {() => (
        <Toast className="vt-t">
          <ToastTitle className="vt-h" />
          <ToastDescription className="vt-p" />
        </Toast>
      )}
    </ToastRegion>
  );
}
