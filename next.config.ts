import type { NextConfig } from 'next';

/* a run-through (lib/day-data.ts RUN): set NEXT_PUBLIC_RUN, or deploy the branch named for it (internal-run), so its
   preview is the run with no setting changed on the host. Given to the server and the pages alike. */
const RUN = process.env.NEXT_PUBLIC_RUN || (process.env.VERCEL_GIT_COMMIT_REF === 'internal-run' ? 'internal' : '');
/* the site under a base path (supabase.com/builderday): set NEXT_PUBLIC_BASE_PATH on the host; empty on the dev server.
   A run on Vercel lives at supabase.com/builderday/internal: supabase.com sends /builderday/* to Builder Day, and Builder
   Day sends /internal/* on to the run's own deploy (RUN_ORIGIN, the domain given to the internal-run branch). */
const RUN_SITE = 'https://supabase.com/builderday/internal';
const RUN_ORIGIN = process.env.RUN_ORIGIN || 'https://builderday-internal.vercel.app';
const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || (RUN && process.env.VERCEL ? new URL(RUN_SITE).pathname : '')).replace(/\/+$/, '');

/* The old static URLs keep working: /index.html is the home.
   /city.html?city=<id> is handled in proxy.ts, because a redirect here would keep ?city= in the new address. */
const nextConfig: NextConfig = {
  devIndicators: false,
  /* a run: its base path and address, and the email code as well as the Supabase sign-in (a team email only), for
     whoever opens it off supabase.com */
  env: {
    NEXT_PUBLIC_RUN: RUN, NEXT_PUBLIC_BASE_PATH: BASE,
    ...(RUN ? { NEXT_PUBLIC_EMAIL_SIGNIN: 'on', EMAIL_SIGNIN: 'on' } : {}),
    ...(RUN && process.env.VERCEL ? { SITE_URL: RUN_SITE, NEXT_PUBLIC_SITE_URL: RUN_SITE } : {}),
  },
  ...(BASE ? { basePath: BASE } : {}),
  /* Builder Day hands the run's path to the run's deploy, as supabase.com does for /builderday (its zoneRewrites): a
     prefetch's .segments path goes as the page's path, the root's .rsc as the root */
  ...(BASE && !RUN ? {
    async rewrites() {
      const from = BASE + '/internal', to = RUN_ORIGIN + new URL(RUN_SITE).pathname;
      return [
        { source: from + '/:path(.*)\\.segments/:segment(.*)\\.segment\\.rsc', destination: to + '/:path', basePath: false as const },
        { source: from + '\\.segments/:segment(.*)\\.segment\\.rsc', destination: to, basePath: false as const },
        { source: from + '\\.rsc', destination: to, basePath: false as const },
        { source: from, destination: to, basePath: false as const },
        { source: from + '/:path*', destination: to + '/:path*', basePath: false as const },
      ];
    },
  } : {}),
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
