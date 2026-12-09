import { embedMany, embed } from "ai";
import { EMBEDDING_MODEL } from "@/lib/tour/config";

/** Batch-embed chunk contents through the AI Gateway. */
export async function embedChunks(contents: string[]): Promise<number[][]> {
  const batchSize = 64;
  const out: number[][] = [];
  for (let i = 0; i < contents.length; i += batchSize) {
    const batch = contents.slice(i, i + batchSize);
    const { embeddings } = await embedMany({
      model: EMBEDDING_MODEL,
      values: batch,
    });
    out.push(...embeddings);
  }
  return out;
}

export async function embedQuery(text: string): Promise<number[]> {
  const { embedding } = await embed({ model: EMBEDDING_MODEL, value: text });
  return embedding;
}
