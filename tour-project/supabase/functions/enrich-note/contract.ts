/**
 * The enrich-note extraction contract: prompt construction and response
 * validation. Pure TypeScript (no Deno/Node APIs) so the unit suite tests
 * exactly what the deployed function runs.
 */

/**
 * The label set the model must choose from. These are retail customer-service
 * outcomes, matching the notes in lib/tour/world.ts — a note about a dented
 * lid classified as "shipment_delay" would be technically a valid response
 * and visibly the wrong answer on screen, which is worse than an error.
 */
export const CATEGORIES = [
  "return_request",
  "product_question",
  "wholesale_lead",
  "other",
] as const;
export const PRIORITIES = ["high", "medium", "low"] as const;
export const SYNC_TARGETS = [
  "crm.case",
  "erp.rma",
  "crm.lead",
  "none",
] as const;

export interface Enrichment {
  category: (typeof CATEGORIES)[number];
  priority: (typeof PRIORITIES)[number];
  entities: string[];
  sync_to: (typeof SYNC_TARGETS)[number];
}

export function buildMessages(note: string) {
  return [
    {
      role: "system" as const,
      content:
        "You classify one customer-service note for a direct-to-consumer " +
        "outdoor gear retailer. Reply with " +
        "ONLY a JSON object, no prose, no code fence, with exactly these " +
        `keys: "category" (one of ${CATEGORIES.join(", ")}), "priority" ` +
        `(one of ${PRIORITIES.join(", ")}), "entities" (array of up to 6 ` +
        'short strings copied from the note), "sync_to" (one of ' +
        `${SYNC_TARGETS.join(", ")}).`,
    },
    { role: "user" as const, content: note },
  ];
}

export function parseEnrichment(raw: string): Enrichment | null {
  // Models occasionally fence the JSON despite instructions; strip one fence.
  const unfenced = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let value: unknown;
  try {
    value = JSON.parse(unfenced);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const o = value as Record<string, unknown>;
  if (!CATEGORIES.includes(o.category as Enrichment["category"])) return null;
  if (!PRIORITIES.includes(o.priority as Enrichment["priority"])) return null;
  if (!SYNC_TARGETS.includes(o.sync_to as Enrichment["sync_to"])) return null;
  if (
    !Array.isArray(o.entities) ||
    o.entities.some((e) => typeof e !== "string")
  ) {
    return null;
  }
  return {
    category: o.category as Enrichment["category"],
    priority: o.priority as Enrichment["priority"],
    entities: (o.entities as string[]).slice(0, 6),
    sync_to: o.sync_to as Enrichment["sync_to"],
  };
}
