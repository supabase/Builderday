'use client';
import { useFormsState, useMe } from './store';
import { IN_ROOM_NEXT, notListedAnywhere, onOtherAccount } from '@/lib/event/rule';
import { at } from '@/lib/routes';

/* The line under a city page's header, for a signed-in person on a site with the backend: where they are on the list
   (signing out is in the account sheet, opened from the header). Before the day it also says when
   building starts; in another city's page it points to their own. Nothing for anyone not signed in, and nothing on a
   site without the backend (the stand-in has no lists). */
export function YouLine({ city, cityName, date, start, state }: { city: string; cityName: string; date: string; start: string; state: 'next' | 'build' | 'vote' | 'done' }) {
  const s = useFormsState(), me = useMe();
  if (!s.signedIn || !me) return null;
  const pass = me.pass, here = !!pass && pass.city === city;
  let text: React.ReactNode;
  if (here) text = <>You are on the list for <b>{cityName}</b>{state === 'next' ? <>, {date}. Building starts <b>{start}</b>.</> : state === 'build' ? (me.submission?.state === 'checking' ? <>. Your entry is being checked; it shows once every check is done.</> : me.submission?.state === 'held' ? <>. Your entry waits for a host to take a look.</> : me.entry && !me.entry.held ? <>. Your entry: <b>{me.entry.name}</b>.</> : pass.checkedIn ? '. Building is on: submit any time before the end.' : '. ' + IN_ROOM_NEXT) : '.'}</>;
  else if (pass) text = <>You are on the list for <a className="ev-you-a" href={at('/city/' + pass.city)}>{pass.cityName}</a>. You can vote here; you submit in {pass.cityName}.</>;
  else text = <>Signed in as <b>{me.email}</b>. {me.elsewhere ? onOtherAccount(me.elsewhere.cityName, me.elsewhere.account, !me.elsewhere.canMove) : notListedAnywhere}</>;
  return (
    <p className="ev-you">
      <span className="ev-you-t" role="status">{text}</span>
    </p>
  );
}
