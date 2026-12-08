/* The tour's constants, from the console's lib/config.ts. */

/** Embeddings for the vector chapter, through the Vercel AI Gateway (AI_GATEWAY_API_KEY). */
export const EMBEDDING_MODEL = 'openai/text-embedding-3-small';
/** The enrich-note edge function's model (set on the tour project as ENRICH_MODEL). */
export const ENRICH_MODEL = 'openai/gpt-4o-mini';

/** Studio for a project ref: "lift the hood" opens the tour project's dashboard. */
export function studioBaseUrl(projectRef: string): string {
  return `https://supabase.com/dashboard/project/${projectRef}`;
}

/** Studio for the tour project wherever it runs: the dashboard for a hosted project, or a local stack's own Studio
 *  (the CLI serves it two ports above the API: tour-project/supabase/config.toml has 58421 and 58423). Null when
 *  neither can be told from the address. */
export function studioFor(supabaseUrl: string, projectRef: string | null): string | null {
  if (projectRef) return studioBaseUrl(projectRef);
  const m = /^http:\/\/(127\.0\.0\.1|localhost):(\d+)\/?$/.exec(supabaseUrl);
  return m ? `http://${m[1]}:${Number(m[2]) + 2}/project/default` : null;
}
