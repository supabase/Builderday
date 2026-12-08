const CHUNK_TARGET_CHARS = 1800;
const CHUNK_OVERLAP_CHARS = 200;

/**
 * Markdown-aware chunking: split on headings first, then pack paragraphs
 * into chunks near the target size with a small overlap between chunks so
 * retrieval doesn't lose context at boundaries. Continuation chunks of an
 * oversized section are prefixed with `[Heading]` so every chunk carries
 * its heading context, not just the first.
 */
export function chunkMarkdown(
  markdown: string,
  targetChars: number = CHUNK_TARGET_CHARS,
  overlapChars: number = CHUNK_OVERLAP_CHARS
): string[] {
  const sections = splitByHeadings(markdown);
  const chunks: string[] = [];

  for (const { heading, body } of sections) {
    if (body.length <= targetChars) {
      if (body.trim()) chunks.push(body.trim());
      continue;
    }
    const contextPrefix = heading ? `[${heading}]\n` : "";
    const paragraphs = body.split(/\n{2,}/);
    let current = "";
    let isFirst = true;
    for (const para of paragraphs) {
      if (current && current.length + para.length + 2 > targetChars) {
        chunks.push(current.trim());
        current =
          (isFirst ? "" : "") +
          contextPrefix +
          overlapTail(current, overlapChars) +
          "\n\n" +
          para;
        isFirst = false;
      } else {
        current = current ? current + "\n\n" + para : para;
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }

  return chunks.filter((c) => c.length > 40);
}

function splitByHeadings(
  markdown: string
): { heading: string; body: string }[] {
  const lines = markdown.split("\n");
  const sections: { heading: string; body: string }[] = [];
  let current: string[] = [];
  let heading = "";

  for (const line of lines) {
    const isHeading = /^#{1,3}\s/.test(line);
    if (isHeading && current.length > 0) {
      sections.push({ heading, body: current.join("\n") });
      current = [];
    }
    if (isHeading) heading = line.replace(/^#+\s*/, "");
    current.push(line);
  }
  if (current.length > 0) sections.push({ heading, body: current.join("\n") });
  return sections;
}

function overlapTail(text: string, overlapChars: number): string {
  if (text.length <= overlapChars) return text;
  const tail = text.slice(-overlapChars);
  const sentenceStart = tail.search(/[.!?]\s+[A-Z]/);
  return sentenceStart >= 0 ? tail.slice(sentenceStart + 2) : tail;
}
