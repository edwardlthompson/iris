import { describe, expect, it } from "vitest";
import { chunkText, KB_CHUNK_MAX } from "./kb-chunk.js";

describe("chunkText", () => {
  it("returns nothing for empty text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\n  ")).toEqual([]);
  });

  it("keeps a heading with its section, and starts a new chunk rather than split a section that would overflow", () => {
    const a = `# Setup\n\n${"a".repeat(150)}`;
    const b = `## Usage\n\n${"b".repeat(150)}`;
    expect(chunkText(`${a}\n\n${b}`, 200)).toEqual([a, b]);
  });

  it("packs small sections into one chunk while they fit", () => {
    expect(chunkText("one\n\ntwo\n\nthree", 100)).toEqual(["one\n\ntwo\n\nthree"]);
    expect(chunkText("# A\n\nx\n\n## B\n\ny", 100)).toEqual(["# A\n\nx\n\n## B\n\ny"]);
  });

  it("never leaves a heading at the end of a chunk", () => {
    const a = `# Setup\n\n${"a".repeat(150)}`;
    const b = `## Usage\n\n${"b".repeat(150)}`;
    for (const c of chunkText(`${a}\n\n${b}`, 200)) {
      expect(/(^|\n\n)#{1,6} [^\n]*$/.test(c)).toBe(false);
    }
  });

  it("never makes a chunk longer than the limit, even for one long run of text", () => {
    const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkText(long, 200);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(200);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toContain("word399");
  });

  it("uses the knowledge base default limit when none is given", () => {
    const text = "x".repeat(KB_CHUNK_MAX * 2 + 5);
    for (const c of chunkText(text)) expect(c.length).toBeLessThanOrEqual(KB_CHUNK_MAX);
  });
});
