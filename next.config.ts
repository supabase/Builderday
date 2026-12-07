import type { NextConfig } from 'next';

/* a run-through (lib/day-data.ts RUN): set NEXT_PUBLIC_RUN, or deploy the branch named for it (internal-run, test-run),
   so its preview is the run with no setting changed on the host. Given to the server and the pages alike. */
const BRANCH_RUN: Record<string, string> = { 'internal-run': 'internal', 'test-run': 'test' };
const RUN = process.env.NEXT_PUBLIC_RUN || BRANCH_RUN[process.env.VERCEL_GIT_COMMIT_REF || ''] || '';
/* the site under a base path (supabase.com/builderday): set NEXT_PUBLIC_BASE_PATH on the host; empty on the dev server.
   A run on Vercel lives at supabase.com/builderday/<run>: supabase.com sends /builderday/* to Builder Day, and Builder
   Day sends /internal/* and /test/* on to that run's own deploy (its origin, the domain given to the run's branch). */
const RUNS: Record<string, { site: string; origin: string }> = {
  internal: { site: 'https://supabase.com/builderday/internal', origin: process.env.RUN_ORIGIN_INTERNAL || 'https://builderday-internal.vercel.app' },
  test: { site: 'https://supabase.com/builderday/test', origin: process.env.RUN_ORIGIN_TEST || 'https://builderday-test.vercel.app' },
};
const RUN_SITE = RUN ? RUNS[RUN].site : '';
const RUN_ORIGIN = RUN ? (process.env.RUN_ORIGIN || RUNS[RUN].origin) : '';
const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || (RUN && process.env.VERCEL ? new URL(RUN_SITE).pathname : '')).replace(/\/+$/, '');
/* the host this deploy is served whole on, whose root carries the editor server's sign-in documents (lib/server/oauth.ts):
   none on a dev server (no base), the run's own domain for a run, Builder Day's production host otherwise */
const SELF = !BASE ? '' : RUN ? RUN_ORIGIN : (process.env.MCP_ORIGIN || 'https://builderday.vercel.app');

/* a production build of Builder Day itself must know its base path and address, or its assets, links and cron 404 or point
   at the wrong host with nothing to say so: the build stops and the live site stays as it was */
if (process.env.VERCEL_ENV === 'production' && !RUN && (!BASE || !process.env.SITE_URL)) throw new Error('Set NEXT_PUBLIC_BASE_PATH (/builderday) and SITE_URL on the Production environment before building.');

/* the stand-in sign-in is allowed here: not production, not a run */
const STAND_IN = process.env.VERCEL_ENV !== 'production' && !RUN;
/* a preview of a pull request uses the staging branch of the database (Builder Day's "staging" branch), never the real
   one: STAGING_SUPABASE_URL, STAGING_SUPABASE_ANON_KEY and STAGING_SUPABASE_SERVICE_ROLE_KEY, all three or none. The
   runs are previews too but keep the real database (they are the real thing for the team). */
const STAGING = process.env.VERCEL_ENV === 'preview' && !RUN && !!(process.env.STAGING_SUPABASE_URL && process.env.STAGING_SUPABASE_ANON_KEY && process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY);

/* The old static URLs keep working: /index.html is the home.
   /city.html?city=<id> is handled in proxy.ts, because a redirect here would keep ?city= in the new address. */
const nextConfig: NextConfig = {
  devIndicators: false,
  /* a run: its base path and address, and the email code as well as the Supabase sign-in (a team email only), for
     whoever opens it off supabase.com */
  env: {
    NEXT_PUBLIC_RUN: RUN, NEXT_PUBLIC_BASE_PATH: BASE,
    /* the email and six-digit code beside the Supabase sign-in: off (owner, 2026-12-07: a supabase.com account only);
       EMAIL_SIGNIN=on on the host brings it back for an emergency */
    NEXT_PUBLIC_EMAIL_SIGNIN: process.env.EMAIL_SIGNIN === 'on' ? 'on' : 'off', EMAIL_SIGNIN: process.env.EMAIL_SIGNIN === 'on' ? 'on' : 'off',
    /* the stand-in for supabase.com's sign-in (lib/signin.ts STAND_IN): another Supabase project's Auth, the way the
       Launch Week site does it. Only on a dev server and a preview of Builder Day: never production, never a run (both
       are served on supabase.com, where the real login is) */
    NEXT_PUBLIC_STAND_IN_AUTH: STAND_IN ? process.env.STAND_IN_AUTH_URL || '' : '',
    NEXT_PUBLIC_STAND_IN_KEY: STAND_IN ? process.env.STAND_IN_AUTH_KEY || '' : '',
    /* on staging the stand-in's accounts may act as who they say (the data is not real); elsewhere the guard holds
       (lib/server/auth.ts standInGuarded) */
    STAND_IN_GUARD: STAGING ? 'off' : process.env.STAND_IN_GUARD || '',
    ...(STAGING ? {
      NEXT_PUBLIC_SUPABASE_URL: process.env.STAGING_SUPABASE_URL!, NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.STAGING_SUPABASE_ANON_KEY!,
      SUPABASE_SERVICE_ROLE_KEY: process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY!,
    } : {}),
    /* the one install line's address. Builder Day: supabase.com/builderday/mcp, whose sign-in documents live at SELF's
       root (lib/server/oauth.ts, the site door). A run keeps its own domain's root. Empty on a dev server or a preview:
       the page uses its own origin. */
    NEXT_PUBLIC_MCP_URL: process.env.NEXT_PUBLIC_MCP_URL || (RUN && process.env.VERCEL ? RUN_ORIGIN + '/mcp' : process.env.VERCEL_ENV === 'production' && process.env.SITE_URL ? process.env.SITE_URL.replace(/\/+$/, '') + '/mcp' : ''),
    HACKDAY_MCP_ROOT: SELF,
    ...(RUN && process.env.VERCEL ? { SITE_URL: RUN_SITE, NEXT_PUBLIC_SITE_URL: RUN_SITE } : {}),
  },
  ...(BASE ? { basePath: BASE } : {}),
  async rewrites() {
    /* the editor server at the host's root, and the two documents editors read there to sign in (lib/server/oauth.ts):
       one install line for everyone, https://<host>/mcp. The /root routes know the call came this way. */
    /* Next does not rewrite outside the base to a path inside it, so under a base the destination is the deploy's own
       address (the run's, or Builder Day's production host); on a dev server there is no base and a path does */
    const api = SELF + BASE + '/api', out = BASE ? { basePath: false as const } : {};
    const editor = [
      { source: '/mcp', destination: api + '/mcp/root', ...out },
      { source: '/.well-known/oauth-protected-resource', destination: api + '/oauth/resource/root', ...out },
      { source: '/.well-known/oauth-protected-resource/:path*', destination: api + '/oauth/resource/root', ...out },
      { source: '/.well-known/oauth-authorization-server', destination: api + '/oauth/meta/root', ...out },
      { source: '/.well-known/oauth-authorization-server/:path*', destination: api + '/oauth/meta/root', ...out },
      { source: '/.well-known/openid-configuration', destination: api + '/oauth/meta/root', ...out },
      /* the same server under the base (supabase.com/builderday/api/mcp): its documents at the path editors append */
      ...(BASE ? [
        { source: '/.well-known/openid-configuration', destination: '/api/oauth/meta' },
        { source: '/.well-known/oauth-authorization-server', destination: '/api/oauth/meta' },
        /* supabase.com/builderday/mcp: the install line (the site door) */
        { source: '/mcp', destination: '/api/mcp/site' },
      ] : []),
    ];
    /* Builder Day hands the run's path to the run's deploy, as supabase.com does for /builderday (its zoneRewrites): a
       prefetch's .segments path goes as the page's path, the root's .rsc as the root */
    if (!BASE || RUN) return editor;
    const hand = (name: string) => {
      const from = BASE + '/' + name, to = RUNS[name].origin + new URL(RUNS[name].site).pathname;
      return [
        { source: from + '/:path(.*)\\.segments/:segment(.*)\\.segment\\.rsc', destination: to + '/:path', basePath: false as const },
        { source: from + '\\.segments/:segment(.*)\\.segment\\.rsc', destination: to, basePath: false as const },
        { source: from + '\\.rsc', destination: to, basePath: false as const },
        { source: from, destination: to, basePath: false as const },
        { source: from + '/:path*', destination: to + '/:path*', basePath: false as const },
      ];
    };
    return [...editor, ...hand('internal'), ...hand('test')];
  },
  async headers() {
    const base = [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }];
    /* the sign-in approval and the desk are never shown inside another site's frame (a click laid over "Allow") */
    const noFrame = [{ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" }, { key: 'X-Frame-Options', value: 'DENY' }];
    return [
      { source: '/:path*', headers: base },
      { source: '/oauth/:path*', headers: noFrame },
      { source: '/desk/:path*', headers: noFrame },
      { source: '/desk', headers: noFrame },
    ];
  },
  async redirects() {
    return [
      { source: '/index.html', destination: '/', permanent: true },
      /* the host's own root, and the addresses from before the base (links already shared or sent), go under it. Not
         /city/*: a city page that is not found came back through that rule as its own address, again and again */
      ...(BASE ? [
        { source: '/', destination: BASE, basePath: false as const, permanent: false },
        ...['/preview', '/desk', '/desk/:path*', '/in/:path*'].map((source) => ({ source, destination: BASE + source, basePath: false as const, permanent: false })),
      ] : []),
    ];
  },
};

export default nextConfig;
