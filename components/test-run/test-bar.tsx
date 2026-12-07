'use client';
/* The test run's bar, on every page of the test run's deploy: that this is the test run, who this browser is acting as
   and where, and the way back to the console. Read from a plain cookie the console sets (lib/test-run.ts AS_COOKIE). */
import { useEffect, useSyncExternalStore } from 'react';
import { at } from '@/lib/routes';
import { AS_COOKIE, AS_LABEL, REFRESH_EVENT, TEST_CHANNEL, readAs, type TestNews } from '@/lib/test-run';
import { CITIES } from '@/lib/day-data';

const noop = () => () => {};

export function TestBar() {
  /* news from the console in another tab: the numbers changed (read them now), or this browser is someone else now
     (reload, so the page draws for them; the wall on a stage stays as it is) */
  useEffect(() => {
    let c: BroadcastChannel | null = null;
    try { c = new BroadcastChannel(TEST_CHANNEL); } catch { return; }
    c.onmessage = (e: MessageEvent<TestNews>) => {
      if (/\/try\/?$/.test(location.pathname)) { if (e.data?.kind === 'who') location.reload(); return; }
      if (e.data?.kind === 'who' && !/\/stage\/?$/.test(location.pathname)) location.reload();
      else window.dispatchEvent(new Event(REFRESH_EVENT));
    };
    return () => c?.close();
  }, []);
  /* read in the browser only (nothing on the server's first paint): the cookie, and whether this is the console or a stage */
  const seen = useSyncExternalStore(noop, () => {
    if (/\/try\/?$|\/stage\/?$/.test(location.pathname)) return 'hide';
    const v = document.cookie.split('; ').find((c) => c.startsWith(AS_COOKIE + '='));
    return v ? decodeURIComponent(v.slice(AS_COOKIE.length + 1)) : '';
  }, () => 'hide');
  if (seen === 'hide') return null;
  const as = readAs(seen);
  const place = as ? CITIES.find((c) => c.id === as.city)?.name : null;
  return (
    <div className="tr-bar" role="note">
      <b>Test run</b>
      {as ? <span>{as.as === 'me' ? 'You' : AS_LABEL[as.as]}{place ? ' · ' + place : ''}</span> : null}
      <a href={at('/try' + (as ? '?city=' + encodeURIComponent(as.city) : ''))}>Console</a>
    </div>
  );
}
