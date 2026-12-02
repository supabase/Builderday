'use client';
import type { ReactNode } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { Picker, Say } from '@/components/day/get-ready';
import { EDITOR_ROOM } from '@/lib/event/rule';
import { SERVER, sayIt } from '@/lib/hackday-server';
import { useFormsState } from './store';

/* The editor way in, folded: an extra beside the browser form, so it sits closed under one row with its state on the
   right ("Optional", or "Connected"). Open, it gives the line for the chosen editor and the sentence to say. Used by
   the submit sheet and the account sheet. */
export function EditorFold({ city, label, connected, url, children, defaultOpen = false, roomNote = true }: {
  city?: string; label: string;
  /** say that a host's check-in comes first (not in the submit sheet, which has shown that step already) */
  roomNote?: boolean;
  /** the editor has called: the row says Connected instead of Optional */
  connected?: boolean;
  /** the person's line; defaults to the signed-in person's */
  url?: string | null;
  /** under the line: what the account says about the connection */
  children?: ReactNode;
  defaultOpen?: boolean;
}) {
  const forms = useFormsState(), line = url !== undefined ? url : forms.editor;
  return (
    <Collapsible className="fm-fold gr" defaultOpen={defaultOpen}>
      <CollapsibleTrigger className="fm-fold-s"><span className="fm-fold-t">{label}</span>{connected || !/^or /i.test(label) ? <span className="fm-fold-k" data-on={connected ? '' : undefined}>{connected ? 'Connected' : 'Optional'}</span> : null}<span className="fm-fold-x" aria-hidden="true" /></CollapsibleTrigger>
      <CollapsiblePanel className="fm-fold-b" hiddenUntilFound>
        <div className="fm-fold-in">
          <Picker live={SERVER.live || !!line} url={line || null} signedIn={forms.signedIn} ours />
          {children}
          <p className="ex-k fm-fold-h">To submit, say</p>
          <Say say={sayIt(city)} />
          <p className="gr-note">{roomNote ? EDITOR_ROOM + ' ' : ''}It checks the repo, sends your entry and replies with its link.</p>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
