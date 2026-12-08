import 'server-only';
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

/* The platform tour's own Supabase project: a separate project from Builder Day's, built from tour-project/supabase
   (the console's platform-tour demo, supabase/explain-demo-console demos/platform-tour). It stands in for the console's
   tenant: one project, read from the host's settings, never Builder Day's.
   - TOUR_SUPABASE_URL, TOUR_SUPABASE_PUBLISHABLE_KEY: given to the wall too (the tour's chapters read it live);
   - TOUR_SUPABASE_SECRET_KEY: server only. The tour's routes act as the service role once a Builder Day host is
     checked (lib/tour/server/guard.ts); the tour's SQL lets the service role write (tour._assert_tour_writer). */

export type TourTenant = { slug: string; supabaseUrl: string; publishableKey: string; secretKey: string; projectRef: string | null };

export function tourOn(): boolean {
  return !!(process.env.TOUR_SUPABASE_URL && process.env.TOUR_SUPABASE_PUBLISHABLE_KEY && process.env.TOUR_SUPABASE_SECRET_KEY);
}

/* the tour project's ref, from its address (https://<ref>.supabase.co), for Studio links and the types read */
export function refOf(url: string): string | null {
  const m = /^https:\/\/([a-z0-9]{20})\.supabase\.(co|in)\/?$/.exec(url);
  return m ? m[1] : null;
}

export async function getTenant(): Promise<TourTenant> {
  if (!tourOn()) throw new Error('The platform tour project is not configured (TOUR_SUPABASE_URL, TOUR_SUPABASE_PUBLISHABLE_KEY, TOUR_SUPABASE_SECRET_KEY).');
  const supabaseUrl = process.env.TOUR_SUPABASE_URL!.replace(/\/+$/, '');
  return { slug: 'tour', supabaseUrl, publishableKey: process.env.TOUR_SUPABASE_PUBLISHABLE_KEY!, secretKey: process.env.TOUR_SUPABASE_SECRET_KEY!, projectRef: refOf(supabaseUrl) };
}

/* the browser-safe half, for the wall */
export function publicTour(): { supabaseUrl: string; publishableKey: string; projectRef: string | null } | null {
  if (!tourOn()) return null;
  const supabaseUrl = process.env.TOUR_SUPABASE_URL!.replace(/\/+$/, '');
  return { supabaseUrl, publishableKey: process.env.TOUR_SUPABASE_PUBLISHABLE_KEY!, projectRef: refOf(supabaseUrl) };
}

let admin: SupabaseClient | null = null;
/* the service role on the tour project. Every route calls requirePresenter() first. */
export async function createAdminClient(): Promise<SupabaseClient> {
  if (admin) return admin;
  const t = await getTenant();
  admin = createSupabaseClient(t.supabaseUrl, t.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/* In the console this was the presenter's own session on the instance. Here the presenter is a Builder Day host, who
   has no account on the tour project, so the routes act as the service role after the host check. */
export const createClient = createAdminClient;
