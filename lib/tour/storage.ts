import type { SupabaseClient } from "@supabase/supabase-js";

const BUCKET = "ingest";

/**
 * Recursively remove every object under `prefix` in the private ingest
 * bucket (tour uploads live at tour/<slug>/...). Storage list() is one level
 * deep and returns folders as entries with a null id, so recurse into those.
 * Best-effort: returns the number of files removed; errors count as zero.
 */
export async function removeStoragePrefix(
  client: SupabaseClient,
  prefix: string
): Promise<number> {
  const { data: entries, error } = await client.storage
    .from(BUCKET)
    .list(prefix, { limit: 1000 });
  if (error || !entries) return 0;

  let removed = 0;
  const files: string[] = [];
  for (const entry of entries) {
    // Folders come back with id === null (typed as string in supabase-js).
    if ((entry as { id: string | null }).id === null) {
      removed += await removeStoragePrefix(client, `${prefix}/${entry.name}`);
    } else {
      files.push(`${prefix}/${entry.name}`);
    }
  }
  if (files.length > 0) {
    const { error: removeError } = await client.storage
      .from(BUCKET)
      .remove(files);
    if (!removeError) removed += files.length;
  }
  return removed;
}
