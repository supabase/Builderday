import "server-only";
import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { getCastMember, type WorldCastMember } from "@/lib/tour/world";
import { getTenant } from "@/lib/tour/server/supabase";

/**
 * The Auth chapter's identities — real Supabase Auth users, real JWTs.
 *
 * Deliberately parallel to `lib/supabase/persona.ts` rather than reusing it:
 * that module resolves against `lib/personas.ts`, whose cast (a compliance
 * admin and a field agent) belongs to the pack-aware demos. The tour runs a
 * fixed world with its own two customers, so it resolves against
 * `lib/tour/world.ts`.
 *
 * The cache is keyed by instance AND cast member, for the same reason the
 * persona cache is: a session minted against one project is meaningless
 * against another, and a key on the name alone would hand a warm client for
 * one instance to a request for a different one.
 */
const cache = new Map<string, { client: SupabaseClient; token: string; expiresAt: number }>();

/**
 * PERSONA_PASSWORD has no default. A fallback here would let an instance seed
 * the tour cast with one password while the app signs in with another — the
 * instance would report "ready" and then fail the first tour sign-in with an
 * opaque "Invalid login credentials".
 */
function requirePersonaPassword(): string {
  const password = process.env.TOUR_PERSONA_PASSWORD;
  if (!password) {
    throw new Error(
      "TOUR_PERSONA_PASSWORD is not set — persona sign-in cannot work without it."
    );
  }
  return password;
}

export interface TourIdentity {
  client: SupabaseClient;
  token: string;
  member: WorldCastMember;
}

export async function createTourIdentity(castKey: string): Promise<TourIdentity> {
  const member = getCastMember(castKey);
  if (!member) throw new Error(`Unknown tour cast member: ${castKey}`);

  const tenant = await getTenant();
  const cacheKey = `${tenant.slug}:${castKey}`;

  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return { client: cached.client, token: cached.token, member };
  }

  // <explain:tour-identity>
  // Each customer on the tour is a real Supabase Auth user. Signing in mints
  // a real JWT, and every query made with the resulting client is evaluated
  // by row-level security as that user — so the rows on screen are the rows
  // the policy allows, not a filtered copy the UI chose to show.
  const client = createSupabaseClient(tenant.supabaseUrl, tenant.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await client.auth.signInWithPassword({
    email: member.email,
    password: requirePersonaPassword(),
  });
  // </explain:tour-identity>
  if (error || !data.session) {
    throw new Error(`Tour sign-in failed for ${castKey}: ${error?.message}`);
  }

  cache.set(cacheKey, {
    client,
    token: data.session.access_token,
    expiresAt: (data.session.expires_at ?? 0) * 1000,
  });
  return { client, token: data.session.access_token, member };
}

/**
 * The claims the chapter puts on screen, read out of the token itself rather
 * than out of the sign-in response — the point of the beat is that this is a
 * standard JWT anyone can decode.
 */
export function decodeClaims(token: string): Record<string, string> {
  const payload = JSON.parse(
    Buffer.from(token.split(".")[1], "base64").toString("utf8")
  ) as Record<string, unknown>;
  return {
    sub: String(payload.sub ?? ""),
    email: String(payload.email ?? ""),
    role: String(payload.role ?? ""),
    exp: new Date(Number(payload.exp) * 1000).toLocaleTimeString("en-US"),
  };
}
