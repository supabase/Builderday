/* The session cookies' names, the same on the server (lib/server/session.ts) and in the page. The session itself is
   httpOnly; beside it sits a marker the page can see: with none, the visitor is signed out for certain and the page says
   so at once; with one, it waits for /api/me before showing who is signed in. A run-through lives under Builder Day's
   path (supabase.com/builderday/internal), so Builder Day's cookies reach it: its own have their own names. */
import { RUN } from '@/lib/day-data';
import { BASE } from '@/lib/routes';

export const SESSION_COOKIE = RUN ? 'hd_session_' + RUN : 'hd_session';
export const SIGNED_IN_COOKIE = RUN ? 'hd_in_' + RUN : 'hd_in';
export const ME_URL = BASE + '/api/me';

export function hasSessionCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split('; ').some((c) => c.startsWith(SIGNED_IN_COOKIE + '='));
}

/* the script in <head>, before first paint: with a session cookie, mark <html> data-me="wait" (what depends on the
   person stays blank, its room kept) and ask /api/me now, before the page's code has loaded; the store takes that answer.
   Signed out or no answer: the mark lifts at once (or after four seconds). Signed in: it holds until the page's code
   shows the account (on a slow line that can be later than four seconds), fifteen at most. */
export function meHeadScript(): string {
  const n = JSON.stringify(SIGNED_IN_COOKIE), u = JSON.stringify(ME_URL);
  return '(function(){try{var n=' + n + ',c=document.cookie.split("; "),h=false;for(var i=0;i<c.length;i++){if(c[i].indexOf(n+"=")===0){h=true;break}}'
    + 'if(!h)return;var d=document.documentElement;d.setAttribute("data-me","wait");'
    + 'var y=false,off=function(){d.removeAttribute("data-me")};'
    + 'window.__hdMe=fetch(' + u + ',{credentials:"same-origin",cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(m){if(m&&m.signedIn){y=true;setTimeout(off,15000)}else off();return m}).catch(function(){off();return null});'
    + 'setTimeout(function(){if(!y)off()},4000)}catch(e){}})()';
}
