'use client';

import { useEffect } from 'react';
import { Toast, ToastRegion, ToastTitle, createToaster } from '@ui-sdk/react/toast';
import { useVoteSaid } from '@/components/forms/store';
import './vote-toast.css';

/* why a vote did not go through (sayVote in the store: all votes used, voting closed, your own project, the server's
   reason), as one toast at the foot of the screen; every vote that goes through stays quiet. One at a time: a new
   reason replaces the last */
const toaster = createToaster({ duration: 5000 });

export function VoteToasts() {
  const said = useVoteSaid();
  useEffect(() => { if (said) toaster(said.text, { id: 'vote' }); }, [said]);
  return (
    <ToastRegion toaster={toaster} className="vt" side="bottom" align="center" aria-label="Votes">
      {() => (
        <Toast className="vt-t">
          <ToastTitle className="vt-h" />
        </Toast>
      )}
    </ToastRegion>
  );
}
