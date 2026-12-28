import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ExploreDedupSession,
  createEmptyCodeGraph,
  impactRadius,
  loadCodeGraph,
  queryCallees,
  queryCallers,
  saveCodeGraph,
  syncCodeGraph,
  validateAnswerFreshness,
} from "./codegraph.js";

describe("CodeGraph local knowledge graph", () => {
  it("syncs incrementally, tracks callers/callees/impact, and persists JSON", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-cg-"));
    try {
      const files = new Map<string, string>([
        ["a.ts", `export function helper() { return 1; }`],
        [
          "b.ts",
          `import { helper } from "./a.js";\nexport function runTask() { return helper(); }`,
        ],
        ["c.ts", `import { runTask } from "./b.js";\nexport function main() { return runTask(); }`],
      ]);
      const first = syncCodeGraph(createEmptyCodeGraph(), files);
      expect(first.reparsed).toBe(3);
      expect(queryCallers(first.index, "helper")).toContain("runTask");
      expect(queryCallees(first.index, "main")).toContain("runTask");
      expect(impactRadius(first.index, "helper", 2)).toEqual(["main", "runTask"]);

      // Unchanged sync reparses 0 files
      const second = syncCodeGraph(first.index, files);
      expect(second.reparsed).toBe(0);

      // Deleting one file reports deleted count
      files.delete("c.ts");
      const third = syncCodeGraph(second.index, files);
      expect(third.deleted).toBe(1);

      const storePath = join(dir, ".iris-codegraph.json");
      saveCodeGraph(storePath, third.index);
      const reloaded = loadCodeGraph(storePath);
      expect(Object.keys(reloaded.files).sort()).toEqual(["a.ts", "b.ts"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("flags stale and out-of-root files during answer freshness validation", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-cg-fresh-"));
    try {
      const content = "export const v = 1;\n";
      writeFileSync(join(dir, "x.ts"), content, "utf8");
      const goodHash = createHash("sha256").update(content, "utf8").digest("hex");
      expect(validateAnswerFreshness(dir, [{ path: "x.ts", contentHash: goodHash }])).toEqual({
        stale: [],
        unchecked: [],
      });
      writeFileSync(join(dir, "x.ts"), "export const v = 2;\n", "utf8");
      const sib = `${dir}-evil`;
      try {
        mkdirSync(sib, { recursive: true });
        writeFileSync(join(sib, "leak.ts"), content, "utf8");
        expect(
          validateAnswerFreshness(dir, [
            { path: "x.ts", contentHash: goodHash },
            { path: "../outside.ts", contentHash: goodHash },
            { path: `../${basename(sib)}/leak.ts`, contentHash: goodHash },
          ]).stale,
        ).toEqual(["x.ts", "../outside.ts", `../${basename(sib)}/leak.ts`]);
      } finally {
        rmSync(sib, { recursive: true, force: true });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("emits a prove-it back-reference only for identical >=8-line files", () => {
    const dedup = new ExploreDedupSession();
    const big = Array.from({ length: 10 }, (_, i) => `export const x${i} = ${i};`).join("\n");
    expect(dedup.checkOrRecord("big.ts", big, ["x0"]).cached).toBe(false);
    const repeat = dedup.checkOrRecord("big.ts", big, ["x0"]);
    expect(repeat.cached).toBe(true);
    expect(repeat.pointer).toContain("Already delivered unchanged");

    // Modified file re-serves instead of deduping
    expect(dedup.checkOrRecord("big.ts", `${big}\n// edit`, ["x0"]).cached).toBe(false);
    // Short files (<8 lines) are always re-served
    const short = "export const a = 1;\n";
    expect(dedup.checkOrRecord("s.ts", short).cached).toBe(false);
    expect(dedup.checkOrRecord("s.ts", short).cached).toBe(false);
  });
});
