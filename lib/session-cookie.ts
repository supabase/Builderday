/* The session cookie's name, the same on the server (lib/server/supabase.ts) and in the page. The page cannot read the
   session (the server checks it), but it can see whether the cookie is there: with none, the visitor is signed out for
   certain and the page says so at once; with one, it waits for /api/me before showing who is signed in. */
import { RUN } from '@/lib/day-data';
import { BASE } from '@/lib/routes';

const ref = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').hostname.split('.')[0]; } catch { return ''; } })();
/* @supabase/ssr names it sb-<project ref>-auth-token (split into .0, .1… when long); a run names its own */
export const SESSION_COOKIE = RUN ? 'sb-' + RUN + '-auth-token' : 'sb-' + ref + '-auth-token';
export const ME_URL = BASE + '/api/me';

export function hasSessionCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split('; ').some((c) => c.startsWith(SESSION_COOKIE + '=') || c.startsWith(SESSION_COOKIE + '.0='));
}

/* the script in <head>, before first paint: with a session cookie, mark <html> data-me="wait" (what depends on the
   person stays blank, its room kept) and ask /api/me now, before the page's code has loaded; the store takes that answer.
   Signed out or no answer: the mark lifts at once (or after four seconds). Signed in: it holds until the page's code
   shows the account (on a slow line that can be later than four seconds), fifteen at most. */
export function meHeadScript(): string {
  const n = JSON.stringify(SESSION_COOKIE), u = JSON.stringify(ME_URL);
  return '(function(){try{var n=' + n + ',c=document.cookie.split("; "),h=false;for(var i=0;i<c.length;i++){if(c[i].indexOf(n+"=")===0||c[i].indexOf(n+".0=")===0){h=true;break}}'
    + 'if(!h)return;var d=document.documentElement;d.setAttribute("data-me","wait");'
    + 'var y=false,off=function(){d.removeAttribute("data-me")};'
    + 'window.__hdMe=fetch(' + u + ',{credentials:"same-origin",cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(m){if(m&&m.signedIn){y=true;setTimeout(off,15000)}else off();return m}).catch(function(){off();return null});'
    + 'setTimeout(function(){if(!y)off()},4000)}catch(e){}})()';
}
