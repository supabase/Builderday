/* repo-key.ts: ending a person's editor line. The key goes up a version, so the old line stops; the link in the email
   does not. Used by the desk (a lost laptop, a line posted somewhere). */
import { admin } from './supabase';
import type { Pass } from './people';

export async function replaceEditorKey(pass: Pass, why: string, by?: string | null): Promise<void> {
  const db = admin();
  await db.from('passes').update({ editor_version: pass.editor_version + 1, editor_seen_at: null }).eq('id', pass.id);
  await db.from('log').insert({ who: by || pass.person, what: why, city: pass.city, target: pass.person });
}
