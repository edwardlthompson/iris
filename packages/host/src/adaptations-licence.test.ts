import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const doc = readFileSync(join(root, "docs/features/adaptations.md"), "utf8");
const notice = readFileSync(join(root, "NOTICE"), "utf8");

describe("adaptation licence gate (S93-01 / brief S92-01)", () => {
  it("records a verdict for all 14 repos with zero blank cells and covers copy/adapt in NOTICE", () => {
    const rows = doc.split(/\r?\n/).filter((l) => l.startsWith("| `") && l.split("|").length >= 7);
    expect(rows).toHaveLength(14);
    for (const row of rows) {
      const cols = row
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      const repo = cols[0] ?? "";
      const verdict = cols[4] ?? "";
      expect(verdict.length, repo).toBeGreaterThan(0);
      if (verdict === "`copy`" || verdict === "`adapt`") {
        const bareRepo = repo.replaceAll("`", "");
        expect(notice, bareRepo).toContain(bareRepo);
      }
    }
    expect(doc).toContain("Apache-2.0");
    expect(doc).toContain("STOPPED — licence unreadable");
  });
});
