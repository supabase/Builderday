import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { backendOn } from '@/lib/server/env';
import { COOKIE_OPTS, runLets } from '@/lib/server/supabase';
import { dayGate, gateKnown, seesEarly } from '@/lib/server/gate';
import { CITY_IDS, RUN } from '@/lib/day-data';
import { DEMO } from '@/lib/demo';
import { unseal } from '@/lib/server/keys';
import { backTo } from '@/lib/signin';

/* Three jobs.
   1. The old city address: /city.html?city=<id>&moment=vote becomes /city/<id>?moment=vote, every other parameter
      kept. Without a city it goes to Berlin, as the old page did.
   2. Back from supabase.com's sign-in: /?back=<city>&p=<slug> becomes that page (lib/signin.ts).
   3. The gate. Before the day pages open, the home (/) shows the preview page under its own address (a rewrite), the
      city pages (a project's own address too) redirect to it with the wheel on that city (/?city=<i>), and the old
      /preview address redirects to /. Once they open, / is the day home, with no change of address. A signed-in host, scout
      or super admin passes; so does ?admin on a site without the backend, and on the local dev server; so does ?demo
      everywhere, since it draws only the seeded day (lib/demo.ts). The desk, the
      stage, /in, the labs and the API are not gated.
   4. A run-through (lib/day-data.ts RUN) is for the Supabase team only: every page shows the team sign-in (app/team,
      under the page's own address) until someone with a team email is signed in. The server signs in nobody else. */
const GATED = /^\/(?:city\/([^/]+)(?:\/p\/[^/]+)?\/?)?$/, PREVIEW = /^\/preview\/?$/;

/* the person signed in, from the session's cookies; refreshed cookies are passed on, as @supabase/ssr asks of a proxy */
type Read = { user: { id: string; email: string } | null; res: NextResponse };
async function signedIn(req: NextRequest): Promise<Read> {
  const r: Read = { user: null, res: NextResponse.next({ request: req }) };
  if (!backendOn() || !req.cookies.getAll().some((c) => c.name.startsWith('sb-'))) return r;
  try {
    const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookieOptions: COOKIE_OPTS,
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          r.res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => r.res.cookies.set(name, value, options));
        },
      },
    });
    /* the token's signature is checked here against the project's published keys (no trip to the Auth server; a token
       that cannot be checked that way is asked of it). Only a user this site signed in (lib/server/auth.ts marks them):
       Auth's own sign-up is open to anyone. */
    const { data } = await sb.auth.getClaims();
    const c = data?.claims, hd = (c?.app_metadata as { hd?: boolean } | undefined)?.hd;
    if (c?.sub && typeof c.email === 'string' && c.email && hd) r.user = { id: c.sub, email: c.email.toLowerCase() };
  } catch { /* the Auth server does not answer: treat as signed out */ }
  return r;
}
const carry = (from: NextResponse, to: NextResponse) => { from.cookies.getAll().forEach((c) => to.cookies.set(c)); return to; };
/* a tester's signed cookie from /try/in (lib/server/test-run.ts ME_COOKIE), still good */
function testerIn(req: NextRequest): boolean {
  const v = req.cookies.get('hd_test_me')?.value;
  const m = v ? unseal<{ x: number }>('test-me', v) : null;
  return !!m && m.x > Date.now();
}
/* in a run, the pages anyone may open: the team sign-in itself, the dev server's stand-in, the code email's link */
const OPEN_IN_RUN = /^\/(?:team|dev\/sign-in|in\/confirm|try\/in)(?:\/|$)/;
/* in a run, what a link preview may read without a team sign-in: every share image, and a project's own page for the
   sites' link fetchers (X, Slack and the rest), the home, a city and a project, so a link shared from a run shows its card
   as on the day. A project's description carries no votes (app/city/[city]/p/[slug]) */
const SHARE_IMAGE = /\/opengraph-image$/, PROJECT_PAGE = /^\/(?:city\/[^/]+(?:\/p\/[^/]+)?)?\/?$/;
const LINK_FETCHER = /Twitterbot|facebookexternalhit|Facebot|Slackbot|Slack-ImgProxy|LinkedInBot|Discordbot|WhatsApp|TelegramBot|Applebot|redditbot|Embedly|Iframely|Pinterestbot|SkypeUriPreview|bluesky|Mastodon/i;
const openToPreview = (req: NextRequest, path: string) => SHARE_IMAGE.test(path) || (PROJECT_PAGE.test(path) && LINK_FETCHER.test(req.headers.get('user-agent') || ''));

/* the time this step took and where it ran, as Server-Timing on the answer (read in the browser's network panel) */
type Steps = string[];
async function timed<T>(steps: Steps, name: string, f: () => Promise<T>): Promise<T> { const t = Date.now(); try { return await f(); } finally { steps.push(name + ';dur=' + (Date.now() - t)); } }
export async function proxy(req: NextRequest) {
  const steps: Steps = [], t = Date.now(), out = await route(req, steps);
  try { out.headers.append('Server-Timing', ['proxy;dur=' + (Date.now() - t) + ';desc="' + (process.env.VERCEL_REGION || 'local') + '"', ...steps].join(', ')); } catch { /* a frozen response */ }
  return out;
}

async function route(req: NextRequest, steps: Steps): Promise<NextResponse> {
  /* production with a missing Supabase setting would draw the seeded sample day as if it were real (votes kept in the
     browser, nothing saved): say so plainly instead */
  if (process.env.VERCEL_ENV === 'production' && !backendOn() && !RUN) return new NextResponse('Builder Day is not available right now.', { status: 503, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
  const url = req.nextUrl.clone();
  if (url.pathname === '/city.html') {
    const id = url.searchParams.get('city') || 'berlin';
    url.searchParams.delete('city');
    url.pathname = '/city/' + encodeURIComponent(id);
    return NextResponse.redirect(url, 308);
  }
  /* back from supabase.com's sign-in: the plain values (lib/signin.ts) become the page they name */
  if (url.pathname === '/' && url.searchParams.has('back')) {
    const b = backTo(url.searchParams, CITY_IDS);
    url.pathname = b.path; url.search = b.search;
    return NextResponse.redirect(url, 307);
  }

  let read: Read | null = null;
  if (RUN && !OPEN_IN_RUN.test(url.pathname) && !openToPreview(req, url.pathname)) {
    read = await timed(steps, 'session', () => signedIn(req));
    /* the test run: a tester who chose No account (signed out on purpose) still passes, by their own signed cookie */
    const tester = RUN === 'test' && !read.user && testerIn(req);
    if (!tester && (!read.user || !(await runLets(read.user.email)))) {
      const to = req.nextUrl.clone(); to.pathname = '/team'; to.search = '';
      const out = carry(read.res, NextResponse.rewrite(to, { request: req }));
      out.headers.set('Cache-Control', 'private, no-store'); out.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return out;
    }
  }

  const m = GATED.exec(url.pathname), old = PREVIEW.test(url.pathname);
  if (!m && !old) return read ? read.res : NextResponse.next();
  /* the sample day: seeded numbers only, so it passes on any host; never indexed */
  if (!old && url.searchParams.has(DEMO)) { const r = NextResponse.next(); r.headers.set('X-Robots-Tag', 'noindex, nofollow'); return r; }
  const on = backendOn();
  if (!old && url.searchParams.has('admin') && (!on && process.env.VERCEL_ENV !== 'production' || process.env.NODE_ENV !== 'production')) return read ? read.res : NextResponse.next();
  /* the gate first; for someone signed in, whether they may see the pages early. On a server that has just started
     both are far-away reads, so there they are read side by side (the second is only needed when the gate is shut) */
  const known = read;
  const whoOf = () => timed(steps, 'session', async () => {
    const r = known || await signedIn(req);
    return { r, early: r.user ? await seesEarly(r.user.id, r.user.email) : false };
  });
  const ahead = gateKnown() ? null : whoOf();
  if ((await timed(steps, 'gate', () => dayGate())).open) { void ahead?.catch(() => undefined); return read ? read.res : NextResponse.next(); }
  const w = await (ahead || whoOf());
  read = w.r;
  if (w.early) return read.res;

  const to = req.nextUrl.clone();
  let out: NextResponse;
  if (old) { to.pathname = '/'; out = NextResponse.redirect(to, 307); }
  else if (!m![1]) { to.pathname = '/preview'; out = NextResponse.rewrite(to, { request: req }); }
  else {
    to.pathname = '/';
    to.search = '';
    const i = CITY_IDS.indexOf(decodeURIComponent(m![1]));
    if (i >= 0) to.searchParams.set('city', String(i));
    out = NextResponse.redirect(to, 307);
  }
  return carry(read.res, out);
}

/* every page (a run walls them all; elsewhere the rest pass straight through), never the API, assets or files */
export const config = { matcher: ['/', '/city.html', '/((?!api/|_next/|.*\\.[A-Za-z0-9]+$).*)'] };
