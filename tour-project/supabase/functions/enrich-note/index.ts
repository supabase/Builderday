/**
 * enrich-note edge function — the functions chapter's live proof.
 *
 * The integration tier in one request: reads the model key from its own
 * env (secured server-side, never shipped to the browser), calls the
 * Vercel AI Gateway (OpenAI model), validates the structured reply, and
 * INSERTs the result into tour.enrichments next to the rest of the demo's
 * data. Returns the row plus region, timing, and the secret's NAME (never
 * its value) for the on-screen receipt.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildMessages, parseEnrichment } from "./contract.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const SECRET_NAME = "AI_GATEWAY_API_KEY";
const MODEL = Deno.env.get("ENRICH_MODEL") ?? "openai/gpt-4o-mini";
const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// <explain:enrich-note-fn>
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const started = performance.now();

  let note: unknown, sessionSlug: unknown;
  try {
    ({ note, sessionSlug } = await req.json());
  } catch {
    return json(400, { error: "Expected JSON { note, sessionSlug }." });
  }
  if (typeof note !== "string" || note.length === 0 || note.length > 500) {
    return json(400, { error: "note must be a string of 1-500 characters." });
  }
  if (typeof sessionSlug !== "string" || !/^[a-z0-9]{8}$/.test(sessionSlug)) {
    return json(400, { error: "sessionSlug must be 8 lowercase alphanumerics." });
  }

  // The key lives in this function's env. It never reaches the browser.
  const apiKey = Deno.env.get(SECRET_NAME);
  if (!apiKey) return json(500, { error: `${SECRET_NAME} is not configured.` });

  const gatewayRes = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: MODEL, messages: buildMessages(note) }),
  }).catch((e) => ({ ok: false, statusText: String(e) }) as const);

  if (!("json" in gatewayRes) || !gatewayRes.ok) {
    const detail = "statusText" in gatewayRes ? gatewayRes.statusText : "unreachable";
    return json(502, { error: `model call failed: ${detail}` });
  }
  let completion: { choices?: { message?: { content?: string } }[] };
  try {
    completion = await gatewayRes.json();
  } catch {
    return json(502, { error: "model reply was not JSON" });
  }
  const raw = completion?.choices?.[0]?.message?.content ?? "";
  const enrichment = parseEnrichment(raw);
  if (!enrichment) {
    return json(502, { error: "model reply was not the expected JSON shape" });
  }

  const executionMs = Math.round(performance.now() - started);
  const region =
    Deno.env.get("SB_REGION") ?? Deno.env.get("DENO_REGION") ?? "unknown";

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { db: { schema: "tour" } }
  );
  const { data: row, error: insertError } = await admin
    .from("enrichments")
    .insert({
      session_slug: sessionSlug,
      note,
      ...enrichment,
      model: MODEL,
      region,
      execution_ms: executionMs,
    })
    .select("id")
    .single();
  if (insertError) {
    return json(500, { error: `insert failed: ${insertError.message}` });
  }

  return json(200, {
    enrichment,
    id: row.id,
    model: MODEL,
    region,
    executionMs,
    secretName: SECRET_NAME,
  });
});
// </explain:enrich-note-fn>
