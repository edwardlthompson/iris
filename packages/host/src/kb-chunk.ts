/**
 * Parse-then-chunk for the knowledge base (STR-08). Blocks are separated by blank lines. A heading that stands alone is
 * kept with the block under it, so a chunk never ends on a heading. Whole sections are packed together while they fit.
 * Only a single block longer than the limit is cut by size, at a space where one exists. Every chunk is at most
 * `maxChars` long.
 */
export const KB_CHUNK_MAX = 1200;

function cutLong(block: string, maxChars: number): string[] {
  const out: string[] = [];
  let rest = block;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf(" ", maxChars);
    if (cut < Math.floor(maxChars / 2)) cut = maxChars;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

export function chunkText(text: string, maxChars: number = KB_CHUNK_MAX): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const clean = String(text || "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!clean) return [];
  // A heading alone on its lines waits for the block under it, so the two form one block.
  const blocks: string[] = [];
  let heading = "";
  for (const raw of clean
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)) {
    if (/^#{1,6}\s/.test(raw) && !raw.includes("\n")) {
      heading = heading ? `${heading}\n\n${raw}` : raw;
      continue;
    }
    blocks.push(heading ? `${heading}\n\n${raw}` : raw);
    heading = "";
  }
  if (heading) blocks.push(heading);
  const chunks: string[] = [];
  let current = "";
  for (const block of blocks) {
    const pieces = block.length > limit ? cutLong(block, limit) : [block];
    for (const piece of pieces) {
      if (!current) {
        current = piece;
      } else if (current.length + 2 + piece.length <= limit) {
        current = `${current}\n\n${piece}`;
      } else {
        chunks.push(current);
        current = piece;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
