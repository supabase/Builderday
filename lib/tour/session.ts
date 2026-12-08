/**
 * Session slugs namespace everything a live tour creates (tour.notes_<slug>,
 * storage under tour/<slug>/), so concurrent presenters never collide.
 *
 * The 8-char lowercase-alphanumeric format is enforced in three places that
 * must agree: this module, the check constraint on tour.sessions.slug, and
 * the validation inside tour.create_session_table / tour.cleanup_session
 * (supabase/migrations/20260717000002_tour.sql). The SQL is the source of
 * truth; tests/unit/tour-session.test.ts pins this port to it.
 */
export const SESSION_SLUG_LENGTH = 8;
export const SESSION_SLUG_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export const SESSION_SLUG_PATTERN = /^[a-z0-9]{8}$/;

/** Port of the slug validation in tour.create_session_table (~ '^[a-z0-9]{8}$'). */
export function isValidSessionSlug(slug: string): boolean {
  return SESSION_SLUG_PATTERN.test(slug);
}

/** Cryptographically random 8-char slug, unbiased via rejection sampling. */
export function generateSessionSlug(): string {
  const alphabet = SESSION_SLUG_ALPHABET;
  // Largest multiple of alphabet.length that fits in a byte — reject above it
  // so every character is equally likely.
  const limit = 256 - (256 % alphabet.length);
  const out: string[] = [];
  while (out.length < SESSION_SLUG_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const byte of bytes) {
      if (byte < limit && out.length < SESSION_SLUG_LENGTH) {
        out.push(alphabet[byte % alphabet.length]);
      }
    }
  }
  return out.join("");
}
